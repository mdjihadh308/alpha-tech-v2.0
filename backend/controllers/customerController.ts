import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { dbQuery, dbExecute, withTransaction } from '../config/db.ts';
import { addressSchema, reviewSchema, syncCartSchema, updateUserStatusSchema } from '../validators/domainValidators.ts';
import { isMockDataEnabled } from '../config/env.ts';
import { mockRepo } from '../services/mockRepository.ts';
import { isDbLive, sendDbUnavailable, handleControllerError } from '../utils/controllerError.ts';
import { serializePublicCartItem, serializePublicProduct } from '../utils/productSerializer.ts';

// =============================================================
// CUSTOMER ADDRESSES
// =============================================================

export async function getAddresses(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    }

    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT a.*, da.name AS delivery_area_name, da.shipping_charge
         FROM addresses a
         LEFT JOIN delivery_areas da ON a.delivery_area_id = da.id
         WHERE a.user_id = ?
         ORDER BY a.is_default DESC, a.created_at DESC`,
        [userId]
      );
      return res.json({ success: true, data: rows });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const list = mockRepo.addresses.filter((a) => a.user_id === userId);
    return res.json({ success: true, data: list });
  } catch (error: any) {
    return handleControllerError(res, error, 'ADDRESS_FETCH_ERROR', 'Customer:getAddresses');
  }
}

export async function createAddress(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    }

    const parsed = addressSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    const data = parsed.data;
    const id = `addr-${crypto.randomUUID().slice(0, 12)}`;

    if (await isDbLive()) {
      if (data.is_default) {
        await dbExecute(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`, [userId]);
      }

      await dbExecute(
        `INSERT INTO addresses (id, user_id, label, recipient_name, phone, street_address, city, postal_code, delivery_area_id, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, data.label, data.recipient_name, data.phone, data.street_address, data.city, data.postal_code, data.delivery_area_id || null, data.is_default ? 1 : 0]
      );
      return res.status(201).json({ success: true, data: { id, user_id: userId, ...data } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    if (data.is_default) {
      mockRepo.addresses.forEach((a) => {
        if (a.user_id === userId) a.is_default = false;
      });
    }

    const newAddr = { id, user_id: userId, ...data, created_at: new Date().toISOString() };
    mockRepo.addresses.push(newAddr);
    return res.status(201).json({ success: true, data: newAddr });
  } catch (error: any) {
    return handleControllerError(res, error, 'ADDRESS_CREATE_ERROR', 'Customer:createAddress');
  }
}

export async function deleteAddress(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    const { id } = req.params;

    if (await isDbLive()) {
      const result = (await dbExecute(`DELETE FROM addresses WHERE id = ? AND user_id = ?`, [id, userId])) as ResultSetHeader;
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, error: { code: 'ADDRESS_NOT_FOUND', message: 'Address not found' } });
      }
      return res.json({ success: true, data: { id, deleted: true } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const before = mockRepo.addresses.length;
    mockRepo.addresses = mockRepo.addresses.filter((a) => !(a.id === id && a.user_id === userId));
    if (mockRepo.addresses.length === before) {
      return res.status(404).json({ success: false, error: { code: 'ADDRESS_NOT_FOUND', message: 'Address not found' } });
    }
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'ADDRESS_DELETE_ERROR', 'Customer:deleteAddress');
  }
}

// =============================================================
// REVIEWS
// =============================================================

export async function getProductReviews(req: Request, res: Response) {
  try {
    const { productId } = req.params;
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT r.*, u.avatar_url FROM reviews r LEFT JOIN users u ON r.user_id = u.id WHERE r.product_id = ? AND r.status = 'published' ORDER BY r.created_at DESC`,
        [productId]
      );
      return res.json({ success: true, data: rows });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const list = mockRepo.reviews.filter((r) => r.product_id === productId && r.status === 'published');
    return res.json({ success: true, data: list });
  } catch (error: any) {
    return handleControllerError(res, error, 'REVIEWS_FETCH_ERROR', 'Customer:getProductReviews');
  }
}

export async function createReview(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    }

    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    const data = parsed.data;
    const id = `rev-${crypto.randomUUID().slice(0, 12)}`;

    if (await isDbLive()) {
      const userRows = await dbQuery<RowDataPacket[]>(`SELECT name, avatar_url FROM users WHERE id = ? LIMIT 1`, [userId]);
      const authorName = userRows[0]?.name || req.user?.email.split('@')[0] || 'Customer';
      const avatarUrl = userRows[0]?.avatar_url || null;

      const purchaseRows = await dbQuery<RowDataPacket[]>(
        `SELECT 1 FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         WHERE o.user_id = ? AND oi.product_id = ? AND o.status <> 'Cancelled'
         LIMIT 1`,
        [userId, data.product_id]
      );
      const verifiedPurchase = purchaseRows.length > 0 ? 1 : 0;

      await dbExecute(
        `INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, comment, verified_purchase, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published')`,
        [id, data.product_id, userId, authorName, data.rating, data.title || null, data.comment, verifiedPurchase]
      );

      const aggRows = await dbQuery<RowDataPacket[]>(
        `SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 5) AS avg_rating
         FROM reviews WHERE product_id = ? AND status = 'published'`,
        [data.product_id]
      );
      const reviewsCount = Number(aggRows[0]?.cnt || 1);
      const avgRating = Number(Number(aggRows[0]?.avg_rating || data.rating).toFixed(2));
      await dbExecute(`UPDATE products SET reviews_count = ?, rating = ? WHERE id = ?`, [
        reviewsCount,
        avgRating,
        data.product_id,
      ]);

      return res.status(201).json({
        success: true,
        data: {
          id,
          ...data,
          user_id: userId,
          author_name: authorName,
          avatar_url: avatarUrl,
          verified_purchase: Boolean(verifiedPurchase),
          status: 'published',
          created_at: new Date().toISOString(),
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const authorName = req.user?.email.split('@')[0] || 'Customer';
    const reviewObj = {
      id,
      ...data,
      user_id: userId,
      author_name: authorName,
      verified_purchase: true,
      status: 'published',
      created_at: new Date().toISOString(),
    };
    mockRepo.reviews.unshift(reviewObj);
    return res.status(201).json({ success: true, data: reviewObj });
  } catch (error: any) {
    return handleControllerError(res, error, 'REVIEW_CREATE_ERROR', 'Customer:createReview');
  }
}

// =============================================================
// CART & WISHLIST SYNCHRONIZATION
// =============================================================

export async function getCart(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.json({ success: true, data: [] });
    }

    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT ci.product_id, ci.quantity, p.name, p.name_bn, p.sku, p.slug,
                p.price, p.discount_price, p.original_price, p.primary_image_url,
                p.status, p.enabled, p.unit, p.unit_bn,
                cat.name AS category_name, cat.name_bn AS category_bn,
                b.name AS brand_name, b.name_bn AS brand_bn,
                GREATEST(0, COALESCE(i.stock_qty, 0) - COALESCE(i.reserved_qty, 0)) AS available_qty
         FROM cart_items ci
         JOIN carts c ON ci.cart_id = c.id
         JOIN products p ON ci.product_id = p.id
         LEFT JOIN categories cat ON p.category_id = cat.id
         LEFT JOIN brands b ON p.brand_id = b.id
         LEFT JOIN inventory i ON p.id = i.product_id
         WHERE c.user_id = ? AND p.enabled = 1`,
        [userId]
      );
      return res.json({ success: true, data: rows.map((row) => serializePublicCartItem(row)) });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const userCart = (mockRepo.carts[userId] || [])
      .map((entry: any) => {
        const pid = String(entry.product_id || entry.id || '');
        const prod = mockRepo.products.find((p) => String(p.id) === pid);
        if (!prod || prod.enabled === false) return null;
        const inv = mockRepo.inventory[pid];
        const availableQty = inv
          ? Math.max(0, Number(inv.stock_qty || 0) - Number((inv as any).reserved_qty || 0))
          : prod.stock;
        return serializePublicCartItem({
          ...prod,
          product_id: pid,
          quantity: Math.max(1, Number(entry.quantity || 1)),
          available_qty: availableQty,
        });
      })
      .filter(Boolean);
    return res.json({ success: true, data: userCart });
  } catch (error: any) {
    return handleControllerError(res, error, 'CART_FETCH_ERROR', 'Customer:getCart');
  }
}

export async function syncCart(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    }

    const parsed = syncCartSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    // Deduplicate & aggregate quantities per product_id
    const qtyByProduct = new Map<string, number>();
    for (const item of parsed.data.items) {
      qtyByProduct.set(item.product_id, (qtyByProduct.get(item.product_id) || 0) + item.quantity);
    }
    const normalizedItems = Array.from(qtyByProduct.entries()).map(([product_id, quantity]) => ({
      product_id,
      quantity,
    }));

    if (await isDbLive()) {
      const invalidProduct = await withTransaction(async (conn) => {
        if (normalizedItems.length > 0) {
          const ids = normalizedItems.map((i) => i.product_id);
          const placeholders = ids.map(() => '?').join(',');
          const [validRows] = await conn.execute<RowDataPacket[]>(
            `SELECT id FROM products WHERE id IN (${placeholders}) AND enabled = 1`,
            ids
          );
          const validSet = new Set(validRows.map((r) => String(r.id)));
          const missing = ids.find((pid) => !validSet.has(pid));
          if (missing) {
            return missing;
          }
        }

        const [cartRows] = await conn.execute<RowDataPacket[]>(`SELECT id FROM carts WHERE user_id = ? LIMIT 1`, [userId]);
        let cartId = cartRows[0]?.id;
        if (!cartId) {
          cartId = `cart-${crypto.randomUUID().slice(0, 12)}`;
          await conn.execute(`INSERT INTO carts (id, user_id) VALUES (?, ?)`, [cartId, userId]);
        }

        await conn.execute(`DELETE FROM cart_items WHERE cart_id = ?`, [cartId]);

        for (const item of normalizedItems) {
          await conn.execute(
            `INSERT INTO cart_items (id, cart_id, product_id, quantity) VALUES (?, ?, ?, ?)`,
            [`ci-${crypto.randomUUID().slice(0, 12)}`, cartId, item.product_id, item.quantity]
          );
        }

        return null;
      });

      if (invalidProduct) {
        return res.status(400).json({
          success: false,
          error: { code: 'PRODUCT_UNAVAILABLE', message: `Product ${invalidProduct} is unavailable or does not exist.` },
        });
      }

      return res.json({ success: true, data: { synced: true, count: normalizedItems.length } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    for (const item of normalizedItems) {
      const prod = mockRepo.products.find((p) => String(p.id) === String(item.product_id));
      if (!prod || prod.enabled === false) {
        return res.status(400).json({
          success: false,
          error: { code: 'PRODUCT_UNAVAILABLE', message: `Product ${item.product_id} is unavailable.` },
        });
      }
    }
    mockRepo.carts[userId] = normalizedItems;
    return res.json({ success: true, data: { synced: true, count: normalizedItems.length } });
  } catch (error: any) {
    return handleControllerError(res, error, 'CART_SYNC_ERROR', 'Customer:syncCart');
  }
}

export async function getWishlist(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.json({ success: true, data: [] });
    }

    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT wi.product_id, p.*,
                COALESCE(i.stock_qty, 0) AS stock_qty,
                COALESCE(i.reserved_qty, 0) AS reserved_qty
         FROM wishlist_items wi
         JOIN wishlists w ON wi.wishlist_id = w.id
         JOIN products p ON wi.product_id = p.id
         LEFT JOIN inventory i ON p.id = i.product_id
         WHERE w.user_id = ?`,
        [userId]
      );
      return res.json({
        success: true,
        data: rows.map((row) => ({ ...serializePublicProduct(row), product_id: row.product_id })),
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const productIds = mockRepo.wishlists[userId] || [];
    const products = mockRepo.products
      .filter((p) => productIds.includes(p.id))
      .map((prod) => {
        const inv = mockRepo.inventory[prod.id];
        return serializePublicProduct({
          ...prod,
          stock_qty: inv ? inv.stock_qty : prod.stock,
          reserved_qty: inv ? Number((inv as any).reserved_qty || 0) : 0,
        });
      });
    return res.json({ success: true, data: products });
  } catch (error: any) {
    return handleControllerError(res, error, 'WISHLIST_FETCH_ERROR', 'Customer:getWishlist');
  }
}

export async function toggleWishlist(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    const { productId } = req.params;
    if (!userId) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    }

    if (await isDbLive()) {
      const listRows = await dbQuery<RowDataPacket[]>(`SELECT id FROM wishlists WHERE user_id = ? LIMIT 1`, [userId]);
      let listId = listRows[0]?.id;
      if (!listId) {
        listId = `wish-${crypto.randomUUID().slice(0, 12)}`;
        await dbExecute(`INSERT INTO wishlists (id, user_id) VALUES (?, ?)`, [listId, userId]);
      }

      const existingRows = await dbQuery<RowDataPacket[]>(
        `SELECT id FROM wishlist_items WHERE wishlist_id = ? AND product_id = ? LIMIT 1`,
        [listId, productId]
      );
      const existing = existingRows[0];

      if (existing) {
        await dbExecute(`DELETE FROM wishlist_items WHERE wishlist_id = ? AND product_id = ?`, [listId, productId]);
        return res.json({ success: true, data: { productId, in_wishlist: false } });
      } else {
        await dbExecute(
          `INSERT INTO wishlist_items (id, wishlist_id, product_id) VALUES (?, ?, ?)`,
          [`wi-${crypto.randomUUID().slice(0, 12)}`, listId, productId]
        );
        return res.json({ success: true, data: { productId, in_wishlist: true } });
      }
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    if (!mockRepo.wishlists[userId]) mockRepo.wishlists[userId] = [];
    const idx = mockRepo.wishlists[userId].indexOf(productId);
    let inWishlist = false;
    if (idx >= 0) {
      mockRepo.wishlists[userId].splice(idx, 1);
    } else {
      mockRepo.wishlists[userId].push(productId);
      inWishlist = true;
    }

    return res.json({ success: true, data: { productId, in_wishlist: inWishlist } });
  } catch (error: any) {
    return handleControllerError(res, error, 'WISHLIST_TOGGLE_ERROR', 'Customer:toggleWishlist');
  }
}

// Customers listing for Admin
export async function getUsers(req: Request, res: Response) {
  try {
    const pageNum = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (pageNum - 1) * limitNum;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (await isDbLive()) {
      const whereClause = search ? `WHERE (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)` : '';
      const searchParams = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];

      const countRows = await dbQuery<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM users u ${whereClause}`,
        searchParams
      );
      const total = Number(countRows[0]?.total || 0);

      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.status, u.total_orders, u.total_spent, u.created_at, GROUP_CONCAT(r.name) AS role_names
         FROM users u
         LEFT JOIN user_roles ur ON u.id = ur.user_id
         LEFT JOIN roles r ON ur.role_id = r.id
         ${whereClause}
         GROUP BY u.id
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`,
        [...searchParams, limitNum, offset]
      );
      const formatted = rows.map((row) => ({
        ...row,
        roles: row.role_names ? String(row.role_names).split(',').filter(Boolean) : ['customer'],
      }));
      return res.json({
        success: true,
        data: formatted,
        meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    let mockUsers = mockRepo.orders.length > 0 ? [
      {
        id: 'usr_demo_customer',
        name: 'Tanvir Hossain',
        email: 'tanvir@alphatech.com.bd',
        phone: '01712345678',
        roles: ['customer'],
        status: 'active',
        total_orders: mockRepo.orders.length,
        total_spent: mockRepo.orders.reduce((acc, o) => acc + (Number(o.total) || 0), 0),
        created_at: new Date().toISOString(),
      }
    ] : [];
    if (search) {
      const q = search.toLowerCase();
      mockUsers = mockUsers.filter((u) =>
        `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(q)
      );
    }
    const total = mockUsers.length;
    const paginated = mockUsers.slice(offset, offset + limitNum);
    return res.json({
      success: true,
      data: paginated,
      meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'USERS_FETCH_ERROR', 'Customer:getUsers');
  }
}

export async function getUserById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.status, u.email_verified, u.total_orders, u.total_spent, u.created_at, u.updated_at, GROUP_CONCAT(r.name) AS role_names
         FROM users u
         LEFT JOIN user_roles ur ON u.id = ur.user_id
         LEFT JOIN roles r ON ur.role_id = r.id
         WHERE u.id = ?
         GROUP BY u.id
         LIMIT 1`,
        [id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found' } });
      }
      const roles = rows[0].role_names ? String(rows[0].role_names).split(',').filter(Boolean) : ['customer'];
      const callerIsSuper = Boolean(req.user?.roles?.includes('super_admin'));
      if (roles.includes('super_admin') && !callerIsSuper) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Admins cannot view Super Admin accounts.' },
        });
      }
      const user = {
        ...rows[0],
        roles,
      };
      delete (user as any).password_hash;
      delete (user as any).role_names;
      return res.json({ success: true, data: user });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const mockUser = {
      id,
      name: 'Tanvir Hossain',
      email: 'tanvir@alphatech.com.bd',
      phone: '01712345678',
      roles: ['customer'],
      status: 'active',
      total_orders: 1,
      total_spent: 1500,
      created_at: new Date().toISOString(),
    };
    return res.json({ success: true, data: mockUser });
  } catch (error: any) {
    return handleControllerError(res, error, 'USER_FETCH_ERROR', 'Customer:getUserById');
  }
}

export async function updateUserStatus(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateUserStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    const { status } = parsed.data;
    if (id === req.user?.userId && status !== 'active') {
      return res.status(400).json({
        success: false,
        error: { code: 'SELF_STATUS_CHANGE_DENIED', message: 'Administrators cannot deactivate or block their own account.' },
      });
    }

    if (await isDbLive()) {
      const targetRoles = await dbQuery<RowDataPacket[]>(
        `SELECT r.name AS role_name
         FROM user_roles ur
         JOIN roles r ON ur.role_id = r.id
         WHERE ur.user_id = ?`,
        [id]
      );
      if (targetRoles.some((r) => ['manager', 'admin', 'super_admin'].includes(String(r.role_name)))) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'USE_STAFF_MANAGEMENT',
            message: 'Staff accounts must be managed through Staff Management.',
          },
        });
      }

      const result = await dbExecute(`UPDATE users SET status = ? WHERE id = ?`, [status, id]) as ResultSetHeader;
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found' } });
      }
      if (status !== 'active') {
        await dbExecute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`, [id]);
      }
      return res.json({ success: true, data: { id, status } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: { id, status } });
  } catch (error: any) {
    return handleControllerError(res, error, 'USER_STATUS_UPDATE_ERROR', 'Customer:updateUserStatus');
  }
}
