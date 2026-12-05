import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { dbQuery, dbExecute, withTransaction } from '../config/db.ts';
import {
  checkoutSchema,
  updateOrderStatusSchema,
  validateCouponSchema,
  verifyPaymentSchema,
  calculateShippingSchema,
} from '../validators/domainValidators.ts';
import { isMockDataEnabled } from '../config/env.ts';
import { mockRepo } from '../services/mockRepository.ts';
import { isDbLive, sendDbUnavailable, handleControllerError } from '../utils/controllerError.ts';
import { resolveProductUnitPrice } from '../utils/pricing.ts';

import {
  PaymentServiceError,
  createPaymentInTx,
  ensurePaymentMethodEnabledInTx,
  issueGuestProofUploadToken,
  verifyPaymentAction,
  recordAuditLogInTx,
} from '../payments/paymentService.ts';
import { PaymentActor } from '../payments/types.ts';

const ORDER_NUMBER_BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += ORDER_NUMBER_BASE32_ALPHABET[bytes[i] % ORDER_NUMBER_BASE32_ALPHABET.length];
  }
  return `AT-${yy}${mm}${dd}-${suffix}`;
}

class CheckoutError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function resolveFreeShippingThreshold(config: any): number | null {
  if (!config || typeof config !== 'object') return null;
  const raw = config.free_delivery_min_amount;
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function computeAuthoritativeShipping(area: any, subtotal: number | null, config: any) {
  const baseShippingCharge = roundCurrency(Number(area.shipping_charge ?? area.shippingCharge ?? 0));
  const freeThreshold = resolveFreeShippingThreshold(config);

  if (freeThreshold !== null && subtotal !== null && subtotal >= freeThreshold) {
    return {
      baseShippingCharge,
      shippingFee: 0,
      isFreeShipping: true,
      freeShippingReason: 'ADMIN_THRESHOLD' as const,
    };
  }

  if (baseShippingCharge === 0) {
    return {
      baseShippingCharge: 0,
      shippingFee: 0,
      isFreeShipping: true,
      freeShippingReason: 'AREA_FREE_SHIPPING' as const,
    };
  }

  return {
    baseShippingCharge,
    shippingFee: baseShippingCharge,
    isFreeShipping: false,
    freeShippingReason: null,
  };
}

function computeCouponDiscount(coup: any, subtotal: number): number {
  const isEnabled = coup.enabled === undefined ? true : Boolean(coup.enabled);
  const isActive = coup.is_active === undefined ? true : Boolean(coup.is_active);
  if (!isEnabled || !isActive) {
    throw new CheckoutError(400, 'COUPON_INVALID', 'Coupon is inactive or disabled.');
  }

  const now = Date.now();
  if (coup.valid_from) {
    const startTs = new Date(coup.valid_from).getTime();
    if (!Number.isNaN(startTs) && startTs > now) {
      throw new CheckoutError(400, 'COUPON_NOT_STARTED', 'Coupon is not active yet.');
    }
  }

  const expiryRaw = coup.valid_until ?? coup.expires_at ?? coup.expiry;
  if (expiryRaw) {
    const expTs = new Date(expiryRaw).getTime();
    if (!Number.isNaN(expTs) && expTs <= now) {
      throw new CheckoutError(400, 'COUPON_EXPIRED', 'Coupon has expired.');
    }
  }

  const usageLimit = Number(coup.usage_limit ?? coup.usageLimit ?? 0);
  const usedCount = Number(coup.used_count ?? coup.usedCount ?? 0);
  if (usageLimit > 0 && usedCount >= usageLimit) {
    throw new CheckoutError(400, 'COUPON_USAGE_LIMIT_REACHED', 'Coupon usage limit has been reached.');
  }

  const minOrderAmount = Number(coup.min_order_amount ?? coup.minAmount ?? 0);
  if (subtotal < minOrderAmount) {
    throw new CheckoutError(
      400,
      'MIN_ORDER_UNMET',
      `Minimum order amount of ৳${minOrderAmount} required.`
    );
  }

  const discountType = coup.discount_type || coup.discountType || 'fixed';
  const discountValue = Number(coup.discount_value ?? coup.discountValue ?? 0);
  if (discountValue <= 0) {
    throw new CheckoutError(400, 'COUPON_INVALID', 'Coupon discount value is invalid.');
  }

  let discount = discountType === 'percent' ? (subtotal * discountValue) / 100 : discountValue;
  const maxDiscount = coup.max_discount_amount ?? coup.maxDiscountAmount;
  if (maxDiscount !== undefined && maxDiscount !== null && Number(maxDiscount) > 0) {
    discount = Math.min(discount, Number(maxDiscount));
  }

  return Math.round(Math.min(subtotal, Math.max(0, discount)) * 100) / 100;
}

// =============================================================
// CHECKOUT & ORDERS CONTROLLER
// =============================================================

export async function createOrder(req: Request, res: Response) {
  try {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: details } });
    }

    const {
      items,
      delivery_area_id,
      shipping_name,
      shipping_email,
      shipping_phone,
      shipping_address,
      shipping_city,
      shipping_postal_code,
      payment_method,
      coupon_code,
      sender_number,
      bank_name,
      sender_account,
      trx_id,
      transaction_id,
      idempotency_key: bodyIdemKey,
      amount: requestedAmount,
      defer_cart_clear,
    } = parsed.data;
    const resolvedTrxId = (trx_id || transaction_id || '').trim() || null;
    const headerIdemKey = req.headers['idempotency-key'];
    const idempotencyKey =
      (bodyIdemKey && bodyIdemKey.trim()) ||
      (typeof headerIdemKey === 'string' && headerIdemKey.trim() ? headerIdemKey.trim() : null);

    // Authenticated user ID or null for guest checkout (with guest snapshot columns)
    const userId: string | null = req.user?.userId || null;
    const isGuest = !userId;
    const guestName = isGuest ? shipping_name : null;
    const guestEmail = isGuest ? (shipping_email || null) : null;
    const guestPhone = isGuest ? shipping_phone : null;
    const userEmail = req.user?.email || shipping_email || null;
    const actor: PaymentActor = {
      userId,
      email: userEmail,
      roles: req.user?.roles || [],
      ipAddress: req.ip || null,
    };

    // Aggregate quantities per product_id and sort deterministically to prevent deadlocks & duplicate-item overselling
    const aggregatedQuantities = new Map<string, number>();
    for (const item of items) {
      aggregatedQuantities.set(
        item.product_id,
        (aggregatedQuantities.get(item.product_id) || 0) + item.quantity
      );
    }
    const normalizedItems = Array.from(aggregatedQuantities.entries())
      .map(([product_id, quantity]) => ({ product_id, quantity }))
      .sort((a, b) => a.product_id.localeCompare(b.product_id));

    // 1. Live Database Mode with ACID Transactions
    if (await isDbLive()) {
      return await withTransaction(async (conn) => {
        // Check order idempotency key first before locking/mutating stock
        if (idempotencyKey) {
          const [existingOrderRows] = await conn.execute<RowDataPacket[]>(
            `SELECT * FROM orders WHERE idempotency_key = ? LIMIT 1`,
            [idempotencyKey]
          );
          if (existingOrderRows.length > 0) {
            const existingOrder = existingOrderRows[0];
            if (existingOrder.user_id && existingOrder.user_id !== userId) {
              throw new CheckoutError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency key belongs to another account.');
            }
            const [existingItems] = await conn.execute<RowDataPacket[]>(
              `SELECT * FROM order_items WHERE order_id = ?`,
              [existingOrder.id]
            );
            const [existingPayRows] = await conn.execute<RowDataPacket[]>(
              `SELECT id, order_id, method, status, amount, gateway_connected, trx_id, transaction_id, notes FROM payments WHERE order_id = ? LIMIT 1`,
              [existingOrder.id]
            );
            const existingPay = existingPayRows[0] || null;
            return res.status(200).json({
              success: true,
              data: {
                order: existingOrder,
                items: existingItems,
                payment: existingPay,
                proof_upload_token:
                  existingPay && existingPay.status === 'PENDING'
                    ? issueGuestProofUploadToken(String(existingPay.id), String(existingOrder.id))
                    : undefined,
                idempotentReplay: true,
              },
            });
          }
        }

        // Verify selected payment method is enabled by admin
        await ensurePaymentMethodEnabledInTx(conn, payment_method);

        let subtotal = 0;
        const verifiedItems: any[] = [];

        // Server-side product price & stock validation
        for (const item of normalizedItems) {
          const [prods] = await conn.execute<RowDataPacket[]>(
            `SELECT p.id, p.name, p.name_bn, p.sku, p.price, p.discount_price, p.primary_image_url, p.status, p.enabled,
                    COALESCE(i.stock_qty, 0) AS stock_qty, COALESCE(i.reserved_qty, 0) AS reserved_qty, c.name AS category_name
             FROM products p
             LEFT JOIN inventory i ON p.id = i.product_id
             LEFT JOIN categories c ON p.category_id = c.id
             WHERE p.id = ? FOR UPDATE`,
            [item.product_id]
          );

          if (prods.length === 0 || !prods[0].enabled || prods[0].status !== 'Active') {
            throw new CheckoutError(400, 'PRODUCT_UNAVAILABLE', `Product ${item.product_id} is no longer available.`);
          }

          const prod = prods[0];
          const availableQty = Math.max(0, Number(prod.stock_qty) - Number(prod.reserved_qty));
          if (availableQty < item.quantity) {
            throw new CheckoutError(
              400,
              'INSUFFICIENT_STOCK',
              `Insufficient stock available for "${prod.name}". Please reduce quantity or check back later.`
            );
          }

          // Secure canonical server price determination (0 < discount_price < price)
          const unitPrice = resolveProductUnitPrice(prod);
          const lineTotal = unitPrice * item.quantity;
          subtotal += lineTotal;

          verifiedItems.push({
            product_id: prod.id,
            product_name: prod.name,
            product_name_bn: prod.name_bn,
            product_sku: prod.sku,
            product_category: prod.category_name,
            product_image: prod.primary_image_url,
            unit_price: unitPrice,
            quantity: item.quantity,
            line_total: lineTotal,
          });
        }

        // Server-side delivery area existence & active validation
        const [areas] = await conn.execute<RowDataPacket[]>(
          `SELECT id, name, shipping_charge, active FROM delivery_areas WHERE id = ? LIMIT 1`,
          [delivery_area_id]
        );
        if (areas.length === 0 || !areas[0].active) {
          throw new CheckoutError(
            400,
            'INVALID_DELIVERY_AREA',
            'Selected delivery area is invalid or currently unavailable.'
          );
        }

        const areaName = String(areas[0].name);
        let globalConfig: any = null;
        const [settingsRows] = await conn.execute<RowDataPacket[]>(
          `SELECT config_json FROM site_settings WHERE setting_key = 'global' LIMIT 1`
        );
        if (settingsRows.length > 0 && settingsRows[0].config_json) {
          globalConfig =
            typeof settingsRows[0].config_json === 'string'
              ? JSON.parse(settingsRows[0].config_json)
              : settingsRows[0].config_json;
        }
        const { shippingFee: deliveryFee } = computeAuthoritativeShipping(areas[0], subtotal, globalConfig);

        // Server-side coupon verification & atomic usage count enforcement
        let discountAmount = 0;
        let appliedCouponId: string | null = null;
        let appliedCouponCode: string | null = null;
        const normalizedCouponCode = coupon_code ? coupon_code.trim().toUpperCase() : '';
        if (normalizedCouponCode) {
          const [coupons] = await conn.execute<RowDataPacket[]>(
            `SELECT * FROM coupons WHERE code = ? LIMIT 1 FOR UPDATE`,
            [normalizedCouponCode]
          );

          if (coupons.length === 0) {
            throw new CheckoutError(400, 'COUPON_INVALID', 'Coupon code is invalid or does not exist.');
          }

          const coup = coupons[0];
          discountAmount = computeCouponDiscount(coup, subtotal);
          appliedCouponId = String(coup.id);
          appliedCouponCode = String(coup.code).toUpperCase();

          const [couponUpdate] = await conn.execute<ResultSetHeader>(
            `UPDATE coupons SET used_count = used_count + 1 WHERE id = ? AND (usage_limit = 0 OR used_count < usage_limit)`,
            [coup.id]
          );
          if (couponUpdate.affectedRows === 0) {
            throw new CheckoutError(400, 'COUPON_USAGE_LIMIT_REACHED', 'Coupon usage limit has been reached.');
          }
        }

        const grandTotal = Math.max(0, subtotal - discountAmount + deliveryFee);
        if (
          requestedAmount !== undefined &&
          requestedAmount !== null &&
          Math.abs(Number(requestedAmount) - grandTotal) > 0.01
        ) {
          throw new CheckoutError(
            400,
            'INVALID_PAYMENT_AMOUNT',
            `Requested payment amount (${requestedAmount}) does not match server-calculated order total (${grandTotal}).`
          );
        }

        const orderId = `ord-${crypto.randomUUID().slice(0, 16)}`;
        let orderNumber = generateOrderNumber();

        // Insert Order Record with canonical PENDING status (retry up to 5 times on order_number collision)
        const maxOrderNumAttempts = 5;
        for (let attempt = 1; attempt <= maxOrderNumAttempts; attempt++) {
          try {
            await conn.execute(
              `INSERT INTO orders (
                id, order_number, idempotency_key, user_id, guest_name, guest_email, guest_phone,
                shipping_name, shipping_email, shipping_phone,
                shipping_address, shipping_city, shipping_postal_code, shipping_area, delivery_area_id,
                coupon_id, coupon_code, subtotal, discount_amount, delivery_fee, total,
                status, delivery_status, payment_method, payment_status
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Pending', ?, 'PENDING')`,
              [
                orderId,
                orderNumber,
                idempotencyKey,
                userId,
                guestName,
                guestEmail,
                guestPhone,
                shipping_name,
                userEmail,
                shipping_phone,
                shipping_address,
                shipping_city,
                shipping_postal_code,
                areaName,
                delivery_area_id,
                appliedCouponId,
                appliedCouponCode,
                subtotal,
                discountAmount,
                deliveryFee,
                grandTotal,
                payment_method,
              ]
            );
            break;
          } catch (insertErr: any) {
            const msg = String(insertErr?.message || '');
            const isOrderNumberDup =
              insertErr?.code === 'ER_DUP_ENTRY' &&
              !msg.includes('uq_orders_idempotency_key') &&
              !msg.includes('idempotency_key');
            if (isOrderNumberDup && attempt < maxOrderNumAttempts) {
              orderNumber = generateOrderNumber();
              continue;
            }
            throw insertErr;
          }
        }

        // Insert Order Items and atomically decrement inventory to prevent overselling
        for (const item of verifiedItems) {
          const itemId = `item-${crypto.randomUUID().slice(0, 16)}`;
          await conn.execute(
            `INSERT INTO order_items (
              id, order_id, product_id, product_name, product_name_bn, product_sku, product_category, product_image,
              unit_price, quantity, line_total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              itemId,
              orderId,
              item.product_id,
              item.product_name,
              item.product_name_bn || null,
              item.product_sku,
              item.product_category || null,
              item.product_image || null,
              item.unit_price,
              item.quantity,
              item.line_total,
            ]
          );

          // Atomic inventory decrement with guard against negative stock or reserved_qty constraint violation
          const [invUpdate] = await conn.execute<ResultSetHeader>(
            `UPDATE inventory SET stock_qty = stock_qty - ? WHERE product_id = ? AND stock_qty >= ? AND (stock_qty - reserved_qty) >= ?`,
            [item.quantity, item.product_id, item.quantity, item.quantity]
          );

          if (invUpdate.affectedRows === 0) {
            throw new CheckoutError(409, 'INSUFFICIENT_STOCK', `Stock for product "${item.product_name}" was depleted.`);
          }
        }

        // Create Payment record + transaction ledger + audit log via modular provider adapter (for ALL methods incl COD)
        const paymentResult = await createPaymentInTx(conn, {
          orderId,
          orderNumber,
          method: payment_method,
          authoritativeAmount: grandTotal,
          requestedAmount: requestedAmount ?? null,
          customerName: shipping_name,
          customerEmail: userEmail,
          customerPhone: shipping_phone,
          senderNumber: sender_number || null,
          bankName: bank_name || null,
          senderAccount: sender_account || null,
          trxId: resolvedTrxId,
          idempotencyKey: idempotencyKey ? `${idempotencyKey}:pay` : null,
          actor,
        });

        const proofUploadToken =
          payment_method !== 'COD'
            ? issueGuestProofUploadToken(paymentResult.payment.id, orderId)
            : undefined;

        // Clear active user cart immediately unless deferred until manual proof upload completes
        if (req.user?.userId && !defer_cart_clear) {
          await conn.execute(
            `DELETE ci FROM cart_items ci JOIN carts c ON ci.cart_id = c.id WHERE c.user_id = ?`,
            [req.user.userId]
          );
        }

        return res.status(201).json({
          success: true,
          data: {
            order: {
              id: orderId,
              order_number: orderNumber,
              user_id: userId,
              guest_name: guestName,
              guest_email: guestEmail,
              guest_phone: guestPhone,
              shipping_name,
              shipping_email: userEmail,
              shipping_phone,
              shipping_address,
              shipping_city,
              shipping_postal_code: shipping_postal_code,
              shipping_area: areaName,
              delivery_area_id: delivery_area_id,
              subtotal,
              discount_amount: discountAmount,
              delivery_fee: deliveryFee,
              total: grandTotal,
              status: 'Pending',
              delivery_status: 'Pending',
              payment_method,
              payment_status: paymentResult.payment.status,
              payment_id: paymentResult.payment.id,
              created_at: new Date().toISOString(),
            },
            items: verifiedItems,
            payment: paymentResult.payment,
            proof_upload_token: proofUploadToken,
          },
        });
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    // 2. Offline Dev Mode Fallback (Enforces identical server-side rules on mockRepo)
    let subtotal = 0;
    const verifiedItems: any[] = [];

    for (const item of normalizedItems) {
      const prod = mockRepo.products.find((p) => String(p.id) === String(item.product_id));
      if (!prod || prod.enabled === false || (prod.status && prod.status !== 'Active')) {
        return res.status(400).json({
          success: false,
          error: { code: 'PRODUCT_UNAVAILABLE', message: `Product ${item.product_id} is unavailable.` },
        });
      }

      const inv = mockRepo.inventory[prod.id] || { stock_qty: prod.stock ?? 10 };
      if (inv.stock_qty < item.quantity) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INSUFFICIENT_STOCK',
            message: `Insufficient stock available for "${prod.name}". Please reduce quantity or check back later.`,
          },
        });
      }

      const unitPrice = resolveProductUnitPrice(prod);
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;

      verifiedItems.push({
        product_id: prod.id,
        product_name: prod.name,
        product_sku: prod.sku,
        product_image: prod.primary_image_url || prod.image,
        unit_price: unitPrice,
        quantity: item.quantity,
        line_total: lineTotal,
      });
    }

    // Validate active delivery area in mock mode
    const area = mockRepo.deliveryAreas.find((d) => String(d.id) === String(delivery_area_id) && d.active !== false);
    if (!area) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_DELIVERY_AREA', message: 'Selected delivery area is invalid or currently unavailable.' },
      });
    }
    const globalSettings = mockRepo.siteSettings.global || {};
    const { shippingFee: deliveryFee } = computeAuthoritativeShipping(area, subtotal, globalSettings);

    // Validate coupon & increment usage limit
    let discountAmount = 0;
    let appliedCouponCode: string | null = null;
    const normalizedCouponCode = coupon_code ? coupon_code.trim().toUpperCase() : '';
    if (normalizedCouponCode) {
      const coup = mockRepo.coupons.find((c) => String(c.code).toUpperCase() === normalizedCouponCode);
      if (!coup) {
        return res.status(400).json({
          success: false,
          error: { code: 'COUPON_INVALID', message: 'Coupon code is invalid or does not exist.' },
        });
      }
      discountAmount = computeCouponDiscount(coup, subtotal);
      appliedCouponCode = String(coup.code).toUpperCase();
      coup.usedCount = Number(coup.usedCount ?? coup.used_count ?? 0) + 1;
      coup.used_count = coup.usedCount;
    }

    const grandTotal = Math.max(0, roundCurrency(subtotal - discountAmount + deliveryFee));
    if (
      requestedAmount !== undefined &&
      requestedAmount !== null &&
      Math.abs(Number(requestedAmount) - grandTotal) > 0.01
    ) {
      throw new CheckoutError(
        400,
        'INVALID_PAYMENT_AMOUNT',
        `Requested payment amount (${requestedAmount}) does not match server-calculated order total (${grandTotal}).`
      );
    }

    const orderId = `ord-${crypto.randomUUID().slice(0, 16)}`;
    let orderNumber = generateOrderNumber();
    for (let attempt = 1; attempt <= 5; attempt++) {
      if (!mockRepo.orders.some((o) => o.order_number === orderNumber)) break;
      if (attempt === 5) {
        throw new CheckoutError(500, 'ORDER_NUMBER_COLLISION', 'Failed to allocate unique order number.');
      }
      orderNumber = generateOrderNumber();
    }

    // Decrement mock inventory
    for (const item of verifiedItems) {
      if (mockRepo.inventory[item.product_id]) {
        mockRepo.inventory[item.product_id].stock_qty -= item.quantity;
      }
    }

    const orderObj = {
      id: orderId,
      order_number: orderNumber,
      idempotency_key: idempotencyKey,
      user_id: userId,
      guest_name: guestName,
      guest_email: guestEmail,
      guest_phone: guestPhone,
      customer: {
        firstName: shipping_name.split(' ')[0],
        lastName: shipping_name.split(' ').slice(1).join(' ') || '',
        email: userEmail || '',
        phone: shipping_phone,
        address: shipping_address,
        city: shipping_city,
        postalCode: shipping_postal_code,
      },
      items: verifiedItems,
      shipping_name,
      shipping_email: userEmail,
      shipping_phone,
      shipping_address,
      shipping_area: area.name,
      delivery_area_id: area.id,
      coupon_code: appliedCouponCode,
      subtotal,
      discount_amount: discountAmount,
      delivery_fee: deliveryFee,
      total: grandTotal,
      status: 'Pending',
      delivery_status: 'Pending',
      payment_method,
      payment_status: 'PENDING',
      payment_details: payment_method !== 'COD' ? { sender_number, bank_name, sender_account, trx_id: resolvedTrxId, transaction_id: resolvedTrxId } : null,
      created_at: new Date().toISOString(),
    };

    mockRepo.orders.unshift(orderObj);
    return res.status(201).json({ success: true, data: orderObj });
  } catch (error: any) {
    if (error instanceof CheckoutError || error instanceof PaymentServiceError) {
      if (error instanceof PaymentServiceError && error.status === 503) {
        return sendDbUnavailable(res);
      }
      return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message } });
    }
    return handleControllerError(res, error, 'ORDER_CREATE_ERROR', 'Checkout:createOrder');
  }
}

export async function getOrders(req: Request, res: Response) {
  try {
    const isUserAdmin = req.user?.roles?.some((r) => r === 'manager' || r === 'admin' || r === 'super_admin');
    const userId = req.user?.userId;
    const pageNum = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    if (await isDbLive()) {
      const whereClause = !isUserAdmin ? 'WHERE o.user_id = ?' : '';
      const whereParams: any[] = !isUserAdmin ? [userId] : [];

      const countRows = await dbQuery<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM orders o ${whereClause}`,
        whereParams
      );
      const total = Number(countRows[0]?.total || 0);

      const sql = `
        SELECT o.*, COUNT(oi.id) AS total_items,
               MAX(p.id) AS payment_id,
               MAX(p.sender_number) AS sender_number,
               MAX(p.bank_name) AS bank_name,
               MAX(p.sender_account) AS sender_account,
               MAX(COALESCE(p.trx_id, p.transaction_id)) AS transaction_id,
               MAX(p.status) AS payment_record_status,
               MAX(p.refunded_amount) AS refunded_amount,
               MAX(CASE WHEN p.proof_mime IS NOT NULL AND p.proof_size > 0 THEN 1 ELSE 0 END) AS has_proof,
               MAX(p.verified_at) AS verified_at
        FROM orders o
        LEFT JOIN order_items oi ON o.id = oi.order_id
        LEFT JOIN payments p ON o.id = p.order_id
        ${whereClause}
        GROUP BY o.id
        ORDER BY o.created_at DESC
        LIMIT ? OFFSET ?`;

      const rows = await dbQuery<RowDataPacket[]>(sql, [...whereParams, limitNum, offset]);
      if (rows.length > 0) {
        const orderIds = rows.map((r) => String(r.id));
        const placeholders = orderIds.map(() => '?').join(',');
        const itemRows = await dbQuery<RowDataPacket[]>(
          `SELECT * FROM order_items WHERE order_id IN (${placeholders})`,
          orderIds
        );
        const itemsByOrder = new Map<string, RowDataPacket[]>();
        for (const item of itemRows) {
          const oid = String(item.order_id);
          const list = itemsByOrder.get(oid) || [];
          list.push(item);
          itemsByOrder.set(oid, list);
        }
        for (const row of rows) {
          row.items = itemsByOrder.get(String(row.id)) || [];
        }
      }
      return res.json({
        success: true,
        data: rows,
        meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    let orders = [...mockRepo.orders];
    if (!isUserAdmin) {
      orders = userId ? orders.filter((o) => o.user_id === userId) : [];
    }
    const total = orders.length;
    const paginated = orders.slice(offset, offset + limitNum);
    return res.json({
      success: true,
      data: paginated,
      meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'ORDERS_FETCH_ERROR', 'Checkout:getOrders');
  }
}

export async function getOrderById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const isUserAdmin = req.user?.roles?.some((r) => r === 'manager' || r === 'admin' || r === 'super_admin');
    const userId = req.user?.userId;

    if (await isDbLive()) {
      const orderRows = await dbQuery<RowDataPacket[]>(
        `SELECT o.*, p.id AS payment_id, p.sender_number, p.bank_name, p.sender_account, COALESCE(p.trx_id, p.transaction_id) AS transaction_id,
                p.status AS payment_record_status, p.refunded_amount,
                (CASE WHEN p.proof_mime IS NOT NULL AND p.proof_size > 0 THEN 1 ELSE 0 END) AS has_proof,
                p.verified_at
         FROM orders o
         LEFT JOIN payments p ON o.id = p.order_id
         WHERE o.id = ? OR o.order_number = ? LIMIT 1`,
        [id, id]
      );
      const order = orderRows[0];
      if (!order) {
        return res.status(404).json({ success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
      }

      if (!isUserAdmin && order.user_id !== userId) {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Unauthorized to view this order.' } });
      }

      const items = await dbQuery<RowDataPacket[]>(`SELECT * FROM order_items WHERE order_id = ?`, [order.id]);
      return res.json({ success: true, data: { ...order, items } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const order = mockRepo.orders.find((o) => String(o.id) === String(id) || o.order_number === id);
    if (!order) {
      return res.status(404).json({ success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
    }

    if (!isUserAdmin && order.user_id !== userId) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Unauthorized to view this order.' } });
    }

    return res.json({ success: true, data: order });
  } catch (error: any) {
    return handleControllerError(res, error, 'ORDER_FETCH_ERROR', 'Checkout:getOrderById');
  }
}

const ALLOWED_ORDER_TRANSITIONS: Record<string, string[]> = {
  Pending: ['Confirmed', 'Processing', 'Cancelled'],
  Confirmed: ['Processing', 'Cancelled'],
  Processing: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

export async function updateOrderStatus(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateOrderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;

    if (await isDbLive()) {
      return await withTransaction(async (conn) => {
        const [orderRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, status, delivery_status, coupon_id FROM orders WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (orderRows.length === 0) {
          throw new CheckoutError(404, 'ORDER_NOT_FOUND', 'Order not found');
        }

        const currentStatus = String(orderRows[0].status);
        const orderCouponId = orderRows[0].coupon_id;

        if (data.status !== undefined && data.status !== currentStatus) {
          const allowedNext = ALLOWED_ORDER_TRANSITIONS[currentStatus] || [];
          if (!allowedNext.includes(data.status)) {
            throw new CheckoutError(
              400,
              'INVALID_STATUS_TRANSITION',
              `Cannot transition order from "${currentStatus}" to "${data.status}".`
            );
          }
        } else if (
          (currentStatus === 'Cancelled' || currentStatus === 'Delivered') &&
          data.delivery_status !== undefined &&
          data.delivery_status !== currentStatus
        ) {
          throw new CheckoutError(
            400,
            'INVALID_STATUS_TRANSITION',
            `Cannot modify terminal order in "${currentStatus}" status.`
          );
        }

        const effectiveUpdates: Record<string, any> = {};
        if (data.status !== undefined) effectiveUpdates.status = data.status;
        if (data.delivery_status !== undefined) effectiveUpdates.delivery_status = data.delivery_status;
        if (data.estimated_delivery_date !== undefined) {
          effectiveUpdates.estimated_delivery_date = data.estimated_delivery_date;
        }

        // Restore stock, coupon, and payment side effects inside the same transaction when transitioning to Cancelled
        if (data.status === 'Cancelled' && currentStatus !== 'Cancelled') {
          const [orderItems] = await conn.execute<RowDataPacket[]>(
            `SELECT product_id, quantity FROM order_items WHERE order_id = ?`,
            [id]
          );
          const sortedItems = [...orderItems].sort((a, b) =>
            String(a.product_id).localeCompare(String(b.product_id))
          );
          for (const item of sortedItems) {
            await conn.execute(
              `UPDATE inventory SET stock_qty = stock_qty + ? WHERE product_id = ?`,
              [Number(item.quantity), String(item.product_id)]
            );
          }
          if (effectiveUpdates.delivery_status === undefined) {
            effectiveUpdates.delivery_status = 'Cancelled';
          }

          // (a) Decrement coupons.used_count if the order has coupon_id (not below 0)
          if (orderCouponId) {
            await conn.execute(
              `UPDATE coupons SET used_count = GREATEST(0, used_count - 1) WHERE id = ?`,
              [orderCouponId]
            );
          }

          // (b) Payment side effects
          const [payRows] = await conn.execute<RowDataPacket[]>(
            `SELECT id, status, notes FROM payments WHERE order_id = ? LIMIT 1 FOR UPDATE`,
            [id]
          );
          if (payRows.length > 0) {
            const pay = payRows[0];
            const payStatus = String(pay.status);
            const actor: PaymentActor = {
              userId: req.user?.userId || null,
              email: req.user?.email || null,
              roles: req.user?.roles || [],
              ipAddress: req.ip || null,
            };

            if (payStatus === 'PAID' || payStatus === 'PARTIALLY_REFUNDED') {
              const refundNote = '[Order Cancelled: Flagged for refund]';
              const updatedNote = pay.notes ? `${pay.notes} | ${refundNote}` : refundNote;
              await conn.execute(
                `UPDATE payments SET notes = ? WHERE id = ?`,
                [updatedNote, pay.id]
              );
              await recordAuditLogInTx(conn, {
                paymentId: String(pay.id),
                orderId: id,
                actor,
                action: 'FLAG_FOR_REFUND',
                previousStatus: payStatus,
                newStatus: payStatus,
                reason: 'Order cancelled; payment flagged for refund',
                metadata: { orderId: id, previousPaymentStatus: payStatus, flaggedForRefund: true },
              });
            } else if (payStatus === 'PENDING') {
              const cancelNote = '[Order Cancelled]';
              const updatedNote = pay.notes ? `${pay.notes} | ${cancelNote}` : cancelNote;
              await conn.execute(
                `UPDATE payments SET status = 'CANCELLED', notes = ? WHERE id = ?`,
                [updatedNote, pay.id]
              );
              await recordAuditLogInTx(conn, {
                paymentId: String(pay.id),
                orderId: id,
                actor,
                action: 'CANCEL_PAYMENT',
                previousStatus: 'PENDING',
                newStatus: 'CANCELLED',
                reason: 'Order cancelled by admin',
                metadata: { orderId: id },
              });
              effectiveUpdates.payment_status = 'CANCELLED';
            }
          }
        }

        const updates: string[] = [];
        const params: any[] = [];
        Object.entries(effectiveUpdates).forEach(([key, val]) => {
          updates.push(`${key} = ?`);
          params.push(val);
        });

        if (updates.length > 0) {
          params.push(id);
          await conn.execute(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`, params);
        }

        return res.json({ success: true, data: { id, ...effectiveUpdates } });
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const idx = mockRepo.orders.findIndex((o) => String(o.id) === String(id));
    if (idx === -1) {
      return res.status(404).json({ success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
    }
    const existing = mockRepo.orders[idx];
    const currentStatus = String(existing.status);
    if (data.status !== undefined && data.status !== currentStatus) {
      const allowedNext = ALLOWED_ORDER_TRANSITIONS[currentStatus] || [];
      if (!allowedNext.includes(data.status)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_STATUS_TRANSITION',
            message: `Cannot transition order from "${currentStatus}" to "${data.status}".`,
          },
        });
      }
    } else if (
      (currentStatus === 'Cancelled' || currentStatus === 'Delivered') &&
      data.delivery_status !== undefined &&
      data.delivery_status !== currentStatus
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_STATUS_TRANSITION',
          message: `Cannot modify terminal order in "${currentStatus}" status.`,
        },
      });
    }
    if (data.status === 'Cancelled' && currentStatus !== 'Cancelled') {
      const items = existing.items || mockRepo.orderItems.filter((oi) => oi.order_id === id);
      for (const item of items) {
        if (mockRepo.inventory[item.product_id]) {
          mockRepo.inventory[item.product_id].stock_qty += Number(item.quantity) || 0;
        }
      }
      const coupId = existing.coupon_id || existing.couponId;
      if (coupId) {
        const c = mockRepo.coupons.find((cp) => cp.id === coupId || cp.code === existing.coupon_code);
        if (c) {
          c.used_count = Math.max(0, (c.used_count || 1) - 1);
        }
      }
      const pay = mockRepo.payments.find((p) => p.order_id === id);
      if (pay) {
        const payStatus = String(pay.status);
        if (payStatus === 'PAID' || payStatus === 'PARTIALLY_REFUNDED') {
          const refundNote = '[Order Cancelled: Flagged for refund]';
          pay.notes = pay.notes ? `${pay.notes} | ${refundNote}` : refundNote;
          mockRepo.paymentAuditLogs.unshift({
            id: `pal-${crypto.randomUUID().slice(0, 16)}`,
            payment_id: pay.id,
            order_id: id,
            action: 'FLAG_FOR_REFUND',
            previous_status: payStatus,
            new_status: payStatus,
            reason: 'Order cancelled; payment flagged for refund',
            created_at: new Date().toISOString(),
          });
        } else if (payStatus === 'PENDING') {
          pay.status = 'CANCELLED';
          const cancelNote = '[Order Cancelled]';
          pay.notes = pay.notes ? `${pay.notes} | ${cancelNote}` : cancelNote;
          mockRepo.paymentAuditLogs.unshift({
            id: `pal-${crypto.randomUUID().slice(0, 16)}`,
            payment_id: pay.id,
            order_id: id,
            action: 'CANCEL_PAYMENT',
            previous_status: 'PENDING',
            new_status: 'CANCELLED',
            reason: 'Order cancelled by admin',
            created_at: new Date().toISOString(),
          });
          existing.payment_status = 'CANCELLED';
        }
      }
    }
    mockRepo.orders[idx] = {
      ...existing,
      ...data,
      ...(data.status === 'Cancelled' && !data.delivery_status ? { delivery_status: 'Cancelled' } : {}),
      updated_at: new Date().toISOString(),
    };
    return res.json({ success: true, data: mockRepo.orders[idx] });
  } catch (error: any) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message } });
    }
    return handleControllerError(res, error, 'ORDER_UPDATE_ERROR', 'Checkout:updateOrderStatus');
  }
}

export async function verifyPayment(req: Request, res: Response) {
  try {
    const parsed = verifyPaymentSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    const isUserAdmin = Boolean(req.user?.roles?.some((r) => r === 'admin' || r === 'super_admin'));
    if (!isUserAdmin) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only administrators may verify or settle payments.' },
      });
    }

    const lookupId = req.params.id || parsed.data.order_id;
    if (!lookupId) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Payment or order ID is required.' },
      });
    }

    const { trx_id, transaction_id, notes, verification_mode, manual_confirmed } = parsed.data;
    const verified = await verifyPaymentAction({
      lookupId,
      trxId: trx_id?.trim() || transaction_id?.trim() || null,
      notes: notes || null,
      verificationMode: verification_mode,
      manualConfirmed: manual_confirmed,
      actor: {
        userId: req.user?.userId || null,
        email: req.user?.email || null,
        roles: req.user?.roles || [],
        ipAddress: req.ip || null,
      },
    });

    return res.json({
      success: true,
      data: {
        ...(verified || {}),
        payment_status: verified?.status || 'PAID',
      },
    });
  } catch (error: any) {
    if (error instanceof CheckoutError || error instanceof PaymentServiceError) {
      if (error instanceof PaymentServiceError && error.status === 503) {
        return sendDbUnavailable(res);
      }
      return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message } });
    }
    return handleControllerError(res, error, 'PAYMENT_VERIFY_ERROR', 'Checkout:verifyPayment');
  }
}

export async function validateCoupon(req: Request, res: Response) {
  try {
    const parsed = validateCouponSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    const { code, subtotal } = parsed.data;
    const normalizedCode = code.trim().toUpperCase();

    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM coupons WHERE code = ? LIMIT 1`,
        [normalizedCode]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'COUPON_INVALID', message: 'Coupon code is invalid or does not exist.' } });
      }

      const coup = rows[0];
      const discount = computeCouponDiscount(coup, subtotal);

      return res.json({
        success: true,
        data: {
          code: String(coup.code).toUpperCase(),
          discount_amount: discount,
          type: coup.discount_type,
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const coup = mockRepo.coupons.find((c) => String(c.code).toUpperCase() === normalizedCode);
    if (!coup) {
      return res.status(404).json({ success: false, error: { code: 'COUPON_INVALID', message: 'Coupon code is invalid or does not exist.' } });
    }

    const discount = computeCouponDiscount(coup, subtotal);

    return res.json({
      success: true,
      data: {
        code: String(coup.code).toUpperCase(),
        discount_amount: discount,
        type: coup.discount_type || coup.discountType,
      },
    });
  } catch (error: any) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message } });
    }
    return handleControllerError(res, error, 'COUPON_VALIDATION_ERROR', 'Checkout:validateCoupon');
  }
}

export async function calculateShippingFee(req: Request, res: Response) {
  try {
    const parsed = calculateShippingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid shipping calculation request.',
        },
      });
    }

    const { delivery_area_id, items, subtotal } = parsed.data;

    if (await isDbLive()) {
      const areaRows = await dbQuery<RowDataPacket[]>(
        `SELECT id, name, name_bn, shipping_charge, estimated_days, estimated_days_bn, active FROM delivery_areas WHERE id = ? LIMIT 1`,
        [delivery_area_id]
      );
      if (areaRows.length === 0 || !areaRows[0].active) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_DELIVERY_AREA',
            message: 'Selected delivery area is invalid or currently unavailable.',
          },
        });
      }

      const area = areaRows[0];
      let effectiveSubtotal: number | null = subtotal !== undefined ? roundCurrency(subtotal) : null;

      if (Array.isArray(items) && items.length > 0) {
        const aggregated = new Map<string, number>();
        for (const item of items) {
          aggregated.set(item.product_id, (aggregated.get(item.product_id) || 0) + item.quantity);
        }
        let computed = 0;
        for (const [productId, quantity] of aggregated.entries()) {
          const prods = await dbQuery<RowDataPacket[]>(
            `SELECT id, price, discount_price, status, enabled FROM products WHERE id = ? LIMIT 1`,
            [productId]
          );
          if (prods.length > 0 && prods[0].enabled && prods[0].status === 'Active') {
            computed += resolveProductUnitPrice(prods[0]) * quantity;
          }
        }
        effectiveSubtotal = roundCurrency(computed);
      }

      const settingsRows = await dbQuery<RowDataPacket[]>(
        `SELECT config_json FROM site_settings WHERE setting_key = 'global' LIMIT 1`
      );
      let globalConfig: any = null;
      if (settingsRows.length > 0 && settingsRows[0].config_json) {
        globalConfig =
          typeof settingsRows[0].config_json === 'string'
            ? JSON.parse(settingsRows[0].config_json)
            : settingsRows[0].config_json;
      }

      const calc = computeAuthoritativeShipping(area, effectiveSubtotal, globalConfig);
      return res.json({
        success: true,
        data: {
          delivery_area_id: String(area.id),
          name: String(area.name),
          name_bn: area.name_bn || null,
          base_shipping_charge: calc.baseShippingCharge,
          shipping_fee: calc.shippingFee,
          is_free_shipping: calc.isFreeShipping,
          free_shipping_reason: calc.freeShippingReason,
          estimated_days: area.estimated_days || null,
          estimated_days_bn: area.estimated_days_bn || null,
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const area = mockRepo.deliveryAreas.find(
      (d) => String(d.id) === String(delivery_area_id) && d.active !== false && Number(d.active ?? 1) !== 0
    );
    if (!area) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DELIVERY_AREA',
          message: 'Selected delivery area is invalid or currently unavailable.',
        },
      });
    }

    let effectiveSubtotal: number | null = subtotal !== undefined ? roundCurrency(subtotal) : null;
    if (Array.isArray(items) && items.length > 0) {
      let computed = 0;
      for (const item of items) {
        const prod = mockRepo.products.find((p) => String(p.id) === String(item.product_id));
        if (prod && prod.enabled !== false && (!prod.status || prod.status === 'Active')) {
          computed += resolveProductUnitPrice(prod) * item.quantity;
        }
      }
      effectiveSubtotal = roundCurrency(computed);
    }

    const calc = computeAuthoritativeShipping(area, effectiveSubtotal, mockRepo.siteSettings.global || {});
    return res.json({
      success: true,
      data: {
        delivery_area_id: String(area.id),
        name: String(area.name),
        name_bn: area.name_bn || null,
        base_shipping_charge: calc.baseShippingCharge,
        shipping_fee: calc.shippingFee,
        is_free_shipping: calc.isFreeShipping,
        free_shipping_reason: calc.freeShippingReason,
        estimated_days: area.estimated_days ?? area.estimatedDays ?? null,
        estimated_days_bn: area.estimated_days_bn ?? area.estimatedDays_bn ?? null,
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'SHIPPING_CALCULATION_ERROR', 'Checkout:calculateShippingFee');
  }
}
