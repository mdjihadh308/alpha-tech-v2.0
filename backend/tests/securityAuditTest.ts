import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { Pool, PoolConnection } from 'mysql2/promise';
import authRouter from '../routes/authRoutes.ts';
import domainRouter from '../routes/domainRoutes.ts';
import { setDbPoolForTests } from '../config/db.ts';
import { requireJwtConfig } from '../config/env.ts';

import { SEED_PAYMENT_METHODS } from '../../database/seedData.ts';

console.log('Running Alpha Tech Security & Integrity Audit Suite...');

interface DbState {
  users: any[];
  user_roles: { user_id: string; role_id: string }[];
  roles: { id: string; name: string }[];
  refresh_tokens: any[];
  password_resets: any[];
  categories: any[];
  products: any[];
  product_images: any[];
  inventory: any[];
  delivery_areas: any[];
  coupons: any[];
  orders: any[];
  order_items: any[];
  payment_methods: any[];
  payments: any[];
  payment_transactions: any[];
  payment_refunds: any[];
  payment_webhooks: any[];
  payment_audit_logs: any[];
  site_settings: Record<string, any>;
}

function createInitialState(): DbState {
  return {
    users: [
      {
        id: 'usr_customer_1',
        name: 'Customer One',
        email: 'customer1@example.com',
        phone: '01711111111',
        password_hash: 'unused',
        status: 'active',
        total_orders: 0,
        total_spent: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_blocked_1',
        name: 'Blocked User',
        email: 'blocked1@example.com',
        phone: '01733333333',
        password_hash: 'unused',
        status: 'blocked',
        total_orders: 0,
        total_spent: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_admin_1',
        name: 'Admin One',
        email: 'admin1@example.com',
        phone: '01722222222',
        password_hash: 'unused',
        status: 'active',
        total_orders: 0,
        total_spent: 0,
        created_at: new Date().toISOString(),
      },
    ],
    roles: [
      { id: 'role-customer', name: 'customer' },
      { id: 'role-admin', name: 'admin' },
      { id: 'role-super-admin', name: 'super_admin' },
    ],
    user_roles: [
      { user_id: 'usr_customer_1', role_id: 'role-customer' },
      { user_id: 'usr_blocked_1', role_id: 'role-customer' },
      { user_id: 'usr_admin_1', role_id: 'role-admin' },
    ],
    refresh_tokens: [],
    password_resets: [],
    categories: [{ id: 'cat-gpu', name: 'Graphics Cards', slug: 'gpu', enabled: 1 }],
    products: [
      {
        id: 'prod-last-one',
        name: 'RTX 4070 Super Limited',
        name_bn: null,
        sku: 'GPU-4070S-1',
        slug: 'rtx-4070-super-limited',
        category_id: 'cat-gpu',
        price: 80000,
        discount_price: 75000,
        original_price: null,
        primary_image_url: 'https://example.com/gpu.jpg',
        status: 'Active',
        enabled: 1,
      },
      {
        id: 'prod-multi',
        name: 'Mechanical Keyboard Pro',
        name_bn: null,
        sku: 'KB-PRO-1',
        slug: 'mechanical-keyboard-pro',
        category_id: 'cat-gpu',
        price: 5000,
        discount_price: null,
        original_price: null,
        primary_image_url: 'https://example.com/kb.jpg',
        status: 'Active',
        enabled: 1,
      },
      {
        // Legacy inverted discount row: discount_price > price; canonical pricing must fall back to regular price (4000)
        id: 'prod-inverted-legacy',
        name: 'Legacy Inverted Pricing SSD',
        name_bn: null,
        sku: 'SSD-INV-1',
        slug: 'legacy-inverted-ssd',
        category_id: 'cat-gpu',
        price: 4000,
        discount_price: 6500,
        original_price: null,
        primary_image_url: 'https://example.com/ssd.jpg',
        status: 'Active',
        enabled: 1,
      },
    ],
    product_images: [],
    inventory: [
      { id: 'inv-1', product_id: 'prod-last-one', stock_qty: 1, reserved_qty: 0, low_stock_threshold: 5 },
      { id: 'inv-2', product_id: 'prod-multi', stock_qty: 50, reserved_qty: 0, low_stock_threshold: 5 },
      { id: 'inv-3', product_id: 'prod-inverted-legacy', stock_qty: 20, reserved_qty: 0, low_stock_threshold: 5 },
    ],
    delivery_areas: [
      { id: 'area-dhaka', name: 'Dhaka City', shipping_charge: 60, active: 1 },
      { id: 'area-inactive', name: 'Closed Zone', shipping_charge: 120, active: 0 },
    ],
    coupons: [
      {
        id: 'coup-1',
        code: 'SINGLEUSE',
        discount_type: 'fixed',
        discount_value: 500,
        min_order_amount: 1000,
        max_discount_amount: null,
        usage_limit: 1,
        used_count: 0,
        enabled: 1,
        is_active: 1,
        valid_from: null,
        valid_until: null,
        expires_at: null,
      },
      {
        id: 'coup-future',
        code: 'FUTURE20',
        discount_type: 'percent',
        discount_value: 20,
        min_order_amount: 0,
        max_discount_amount: null,
        usage_limit: 10,
        used_count: 0,
        enabled: 1,
        is_active: 1,
        valid_from: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        valid_until: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
        expires_at: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 'coup-expired',
        code: 'EXPIRED20',
        discount_type: 'percent',
        discount_value: 20,
        min_order_amount: 0,
        max_discount_amount: null,
        usage_limit: 10,
        used_count: 0,
        enabled: 1,
        is_active: 1,
        valid_from: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
        valid_until: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        expires_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 'coup-capped',
        code: 'CAP300',
        discount_type: 'percent',
        discount_value: 50,
        min_order_amount: 0,
        max_discount_amount: 300,
        usage_limit: 0,
        used_count: 0,
        enabled: 1,
        is_active: 1,
        valid_from: null,
        valid_until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
    orders: [],
    order_items: [],
    payment_methods: SEED_PAYMENT_METHODS.map((m) => ({
      code: m.code,
      name: m.name,
      name_bn: m.name_bn,
      description: m.description,
      enabled: m.enabled ? 1 : 0,
      mode: m.mode,
      instructions: m.instructions,
      account_details_json: JSON.stringify(m.accountDetails),
      display_order: m.displayOrder,
    })),
    payments: [],
    payment_transactions: [],
    payment_refunds: [],
    payment_webhooks: [],
    payment_audit_logs: [],
    site_settings: {
      global: {
        siteName: 'Alpha Tech',
        free_delivery_min_amount: 0,
        topBar: {
          phone: '01724715713',
          whatsapp: '+8801724715713',
          freeShippingLimit: 0,
          bkashNumber: '01724715713',
          nagadNumber: '01911332944',
        },
        paymentSettings: {
          codEnabled: true,
          bkashEnabled: true,
          nagadEnabled: true,
          bkashNumber: '01724715713',
          nagadNumber: '01911332944',
          bkashApiKey: 'SUPER_SECRET_BKASH_API_KEY',
          bkashAppSecret: 'SUPER_SECRET_BKASH_APP_SECRET',
          nagadMerchantPrivateKey: 'SUPER_SECRET_NAGAD_PRIVATE_KEY',
          webhookSecret: 'SUPER_SECRET_WEBHOOK',
        },
      },
    },
  };
}

function createTransactionalMockPool(
  stateRef: { current: DbState },
  faultRef: { throwOnProductList?: Error | null }
): Pool {
  let txChain: Promise<void> = Promise.resolve();

  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    const state = stateRef.current;

    if (sql.startsWith('SELECT 1')) {
      return [[{ ping: 1 }], []];
    }

    if (faultRef.throwOnProductList && sql.includes('FROM products p') && sql.includes('ORDER BY p.created_at DESC')) {
      throw faultRef.throwOnProductList;
    }

    // Users & Auth
    if (sql.includes('FROM users WHERE email = ? LIMIT 1')) {
      const matches = state.users.filter((u) => u.email === params[0]).slice(0, 1);
      return [matches, []];
    }
    if (sql.includes('FROM users WHERE phone = ? LIMIT 1')) {
      const matches = state.users.filter((u) => u.phone === params[0]).slice(0, 1);
      return [matches, []];
    }
    if (sql.includes('FROM users WHERE id = ? LIMIT 1')) {
      const matches = state.users.filter((u) => u.id === params[0]).slice(0, 1);
      return [matches, []];
    }
    if (sql.startsWith('INSERT INTO users ')) {
      state.users.push({
        id: params[0],
        name: params[1],
        email: params[2],
        phone: params[3],
        password_hash: params[4],
        status: 'active',
        total_orders: 0,
        total_spent: 0,
        created_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO user_roles ')) {
      state.user_roles.push({ user_id: params[0], role_id: 'role-customer' });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO refresh_tokens ')) {
      state.refresh_tokens.push({ id: params[0], user_id: params[1], token_hash: params[2] });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE password_resets SET used_at = NOW() WHERE user_id = ?')) {
      for (const row of state.password_resets) {
        if (row.user_id === params[0] && !row.used_at) {
          row.used_at = new Date().toISOString();
        }
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO password_resets ')) {
      state.password_resets.push({
        id: params[0],
        user_id: params[1],
        token_hash: params[2],
        expires_at: params[3],
        used_at: null,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT COUNT(*) AS total FROM users')) {
      return [[{ total: state.users.length }], []];
    }
    if (sql.includes('FROM users u LEFT JOIN user_roles')) {
      let matchedUsers = state.users;
      if (sql.includes('WHERE u.id = ?')) {
        matchedUsers = state.users.filter((u) => u.id === params[0]);
      }
      const rows = matchedUsers.map((u) => {
        const rNames = state.user_roles
          .filter((ur) => ur.user_id === u.id)
          .map((ur) => state.roles.find((r) => r.id === ur.role_id)?.name)
          .filter(Boolean);
        return { ...u, role_names: rNames.join(',') };
      });
      return [rows, []];
    }

    // Products & Inventory
    if (sql.startsWith('SELECT COUNT(*) AS total FROM products p')) {
      const enabledOnly = sql.includes('p.enabled = 1');
      const total = state.products.filter((p) => (!enabledOnly ? true : Boolean(p.enabled))).length;
      return [[{ total }], []];
    }
    if (sql.includes('FROM products p') && sql.includes('ORDER BY p.created_at DESC')) {
      const enabledOnly = sql.includes('p.enabled = 1');
      const rows = state.products
        .filter((p) => (!enabledOnly ? true : Boolean(p.enabled)))
        .map((p) => {
          const inv = state.inventory.find((i) => i.product_id === p.id);
          const cat = state.categories.find((c) => c.id === p.category_id);
          return {
            ...p,
            category_name: cat ? cat.name : null,
            subcategory_name: null,
            brand_name: null,
            stock_qty: inv ? inv.stock_qty : 0,
          };
        });
      return [rows, []];
    }
    if (sql.includes('FROM product_images WHERE product_id IN')) {
      const rows = state.product_images.filter((img) => params.includes(img.product_id));
      return [rows, []];
    }
    if (sql.includes('FROM products p') && sql.includes('WHERE p.id = ? FOR UPDATE')) {
      const prod = state.products.find((p) => p.id === params[0]);
      if (!prod) return [[], []];
      const inv = state.inventory.find((i) => i.product_id === prod.id);
      const cat = state.categories.find((c) => c.id === prod.category_id);
      return [
        [
          {
            ...prod,
            stock_qty: inv ? inv.stock_qty : 0,
            reserved_qty: inv ? inv.reserved_qty : 0,
            category_name: cat ? cat.name : null,
          },
        ],
        [],
      ];
    }
    if (
      sql.startsWith('SELECT id, price, discount_price, primary_image_url, primary_cloudinary_id FROM products WHERE id = ? LIMIT 1 FOR UPDATE') ||
      sql.startsWith('SELECT id, price, discount_price FROM products WHERE id = ? LIMIT 1 FOR UPDATE')
    ) {
      const prod = state.products.find((p) => p.id === params[0]);
      return [
        prod
          ? [
              {
                id: prod.id,
                price: prod.price,
                discount_price: prod.discount_price,
                primary_image_url: prod.primary_image_url ?? null,
                primary_cloudinary_id: prod.primary_cloudinary_id ?? null,
              },
            ]
          : [],
        [],
      ];
    }
    if (sql.startsWith('INSERT INTO products ')) {
      state.products.push({
        id: params[0],
        sku: params[1],
        barcode: params[2],
        slug: params[3],
        name: params[4],
        name_bn: params[5],
        category_id: params[6],
        subcategory_id: params[7],
        brand_id: params[8],
        price: params[17],
        discount_price: params[18],
        original_price: params[19],
        primary_image_url: params[22],
        status: params[24],
        enabled: params[25],
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE products SET ')) {
      const match = sql.match(/^UPDATE products SET (.+) WHERE id = \?$/);
      if (match) {
        const prodId = params[params.length - 1];
        const prod = state.products.find((p) => p.id === prodId);
        if (!prod) return [{ affectedRows: 0 }, []];
        const assignments = match[1].split(',').map((s) => s.trim());
        assignments.forEach((assign, i) => {
          const col = assign.split('=')[0].trim();
          prod[col] = params[i];
        });
        return [{ affectedRows: 1 }, []];
      }
    }
    if (sql.startsWith('INSERT INTO inventory ')) {
      state.inventory.push({
        id: params[0],
        product_id: params[1],
        stock_qty: params[2],
        reserved_qty: 0,
        low_stock_threshold: params[3] ?? 5,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO product_images ')) {
      state.product_images.push({
        id: params[0],
        product_id: params[1],
        image_url: params[2],
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE FROM product_images WHERE product_id = ?')) {
      state.product_images = state.product_images.filter((i) => i.product_id !== params[0]);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE inventory SET stock_qty = stock_qty - ?')) {
      const [qty, prodId] = params;
      const inv = state.inventory.find((i) => i.product_id === prodId);
      if (!inv || inv.stock_qty < qty || inv.stock_qty - inv.reserved_qty < qty) {
        return [{ affectedRows: 0 }, []];
      }
      inv.stock_qty -= qty;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE inventory SET stock_qty = stock_qty + ?')) {
      const [qty, prodId] = params;
      const inv = state.inventory.find((i) => i.product_id === prodId);
      if (!inv) return [{ affectedRows: 0 }, []];
      inv.stock_qty += Number(qty);
      return [{ affectedRows: 1 }, []];
    }

    // Delivery areas
    if (sql.includes('FROM delivery_areas WHERE id = ? LIMIT 1')) {
      const area = state.delivery_areas.find((d) => d.id === params[0]);
      return [area ? [area] : [], []];
    }

    // Site settings
    if (sql.includes('SELECT config_json FROM site_settings WHERE setting_key = ? LIMIT 1')) {
      const key = params[0];
      const cfg = state.site_settings[key];
      return [cfg ? [{ config_json: JSON.stringify(cfg) }] : [], []];
    }
    if (sql.includes("SELECT config_json FROM site_settings WHERE setting_key = 'global' LIMIT 1")) {
      const cfg = state.site_settings.global;
      return [cfg ? [{ config_json: JSON.stringify(cfg) }] : [], []];
    }
    if (sql.includes('SELECT setting_key, config_json, updated_at FROM site_settings')) {
      const rows = Object.entries(state.site_settings).map(([setting_key, cfg]) => ({
        setting_key,
        config_json: JSON.stringify(cfg),
        updated_at: new Date().toISOString(),
      }));
      return [rows, []];
    }
    if (sql.startsWith('INSERT INTO site_settings (setting_key, config_json, updated_by)')) {
      const [key, configJson] = params;
      state.site_settings[key] = JSON.parse(configJson);
      return [{ affectedRows: 1 }, []];
    }

    // Coupons
    if (sql.includes('FROM coupons WHERE code = ? LIMIT 1')) {
      const coup = state.coupons.find((c) => c.code === params[0]);
      return [coup ? [coup] : [], []];
    }
    if (sql.startsWith('INSERT INTO coupons ')) {
      state.coupons.push({
        id: params[0],
        code: params[1],
        description: params[2],
        discount_type: params[3],
        discount_value: params[4],
        min_order_amount: params[5],
        max_discount_amount: params[6],
        usage_limit: params[7],
        valid_from: params[8],
        valid_until: params[9],
        expires_at: params[10],
        enabled: params[11],
        is_active: 1,
        used_count: 0,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE coupons SET used_count = used_count + 1')) {
      const coup = state.coupons.find((c) => c.id === params[0]);
      if (!coup || (coup.usage_limit > 0 && coup.used_count >= coup.usage_limit)) {
        return [{ affectedRows: 0 }, []];
      }
      coup.used_count += 1;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE coupons SET used_count = GREATEST(0, used_count - 1)')) {
      const coup = state.coupons.find((c) => c.id === params[0]);
      if (!coup) return [{ affectedRows: 0 }, []];
      coup.used_count = Math.max(0, Number(coup.used_count || 0) - 1);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE coupons SET ')) {
      const match = sql.match(/^UPDATE coupons SET (.+) WHERE id = \?$/);
      if (match) {
        const coupId = params[params.length - 1];
        const coup = state.coupons.find((c) => c.id === coupId);
        if (!coup) return [{ affectedRows: 0 }, []];
        const assignments = match[1].split(',').map((s) => s.trim());
        assignments.forEach((assign, i) => {
          const col = assign.split('=')[0].trim();
          coup[col] = params[i];
        });
        return [{ affectedRows: 1 }, []];
      }
    }

    // Payment Methods
    if (sql.includes('FROM payment_methods WHERE code = ? LIMIT 1')) {
      const m = state.payment_methods.find((row) => row.code === params[0]);
      return [m ? [m] : [], []];
    }
    if (sql.includes('FROM payment_methods')) {
      return [state.payment_methods, []];
    }

    // Orders & Order Items
    if (sql.startsWith('INSERT INTO orders ')) {
      state.orders.push({
        id: params[0],
        order_number: params[1],
        idempotency_key: params[2],
        user_id: params[3],
        guest_name: params[4],
        guest_email: params[5],
        guest_phone: params[6],
        shipping_name: params[7],
        shipping_email: params[8],
        shipping_phone: params[9],
        shipping_address: params[10],
        shipping_city: params[11],
        shipping_postal_code: params[12],
        shipping_area: params[13],
        delivery_area_id: params[14],
        coupon_id: params[15],
        coupon_code: params[16],
        subtotal: params[17],
        discount_amount: params[18],
        delivery_fee: params[19],
        total: params[20],
        status: 'Pending',
        delivery_status: 'Pending',
        payment_method: params[21],
        payment_status: 'PENDING',
        created_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('FROM orders WHERE idempotency_key = ? LIMIT 1')) {
      const ord = state.orders.find((o) => o.idempotency_key === params[0]);
      return [ord ? [ord] : [], []];
    }
    if (sql.startsWith('INSERT INTO order_items ')) {
      state.order_items.push({
        id: params[0],
        order_id: params[1],
        product_id: params[2],
        product_name: params[3],
        product_name_bn: params[4],
        product_sku: params[5],
        product_category: params[6],
        product_image: params[7],
        unit_price: params[8],
        quantity: params[9],
        line_total: params[10],
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('SELECT id, status, delivery_status, coupon_id FROM orders WHERE id = ? LIMIT 1 FOR UPDATE')) {
      const ord = state.orders.find((o) => o.id === params[0]);
      return [ord ? [ord] : [], []];
    }
    if (sql.includes('SELECT id, order_number, payment_method, payment_status, status, total FROM orders WHERE id = ? OR order_number = ? LIMIT 1 FOR UPDATE')) {
      const ord = state.orders.find((o) => o.id === params[0] || o.order_number === params[1]);
      return [ord ? [ord] : [], []];
    }
    if (sql.includes('SELECT product_id, quantity FROM order_items WHERE order_id = ?')) {
      return [state.order_items.filter((oi) => oi.order_id === params[0]), []];
    }
    if (sql.startsWith("UPDATE orders SET payment_status = 'PAID' WHERE id = ?")) {
      const ord = state.orders.find((o) => o.id === params[0]);
      if (!ord) return [{ affectedRows: 0 }, []];
      ord.payment_status = 'PAID';
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE orders SET payment_status = ? WHERE id = ?')) {
      const ord = state.orders.find((o) => o.id === params[1]);
      if (!ord) return [{ affectedRows: 0 }, []];
      ord.payment_status = params[0];
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE orders SET ')) {
      const match = sql.match(/^UPDATE orders SET (.+) WHERE id = \?$/);
      if (match) {
        const ordId = params[params.length - 1];
        const ord = state.orders.find((o) => o.id === ordId);
        if (!ord) return [{ affectedRows: 0 }, []];
        const assignments = match[1].split(',').map((s) => s.trim());
        assignments.forEach((assign, i) => {
          const col = assign.split('=')[0].trim();
          ord[col] = params[i];
        });
        return [{ affectedRows: 1 }, []];
      }
    }

    // Payments & Ledger & Audit Logs
    if (sql.includes('FROM payments WHERE idempotency_key = ? LIMIT 1')) {
      const p = state.payments.find((row) => row.idempotency_key === params[0]);
      return [p ? [p] : [], []];
    }
    if (sql.includes('FROM payments WHERE order_id = ? LIMIT 1')) {
      const p = state.payments.find((row) => row.order_id === params[0]);
      return [p ? [p] : [], []];
    }
    if (sql.includes('FROM payments WHERE id = ? OR order_id = ? LIMIT 1')) {
      const p = state.payments.find((row) => row.id === params[0] || row.order_id === params[1]);
      return [p ? [p] : [], []];
    }
    if (sql.includes('FROM payments WHERE id = ? LIMIT 1')) {
      const p = state.payments.find((row) => row.id === params[0]);
      return [p ? [p] : [], []];
    }
    if (sql.startsWith('INSERT INTO payments ')) {
      if (sql.includes('bank_name')) {
        state.payments.push({
          id: params[0],
          order_id: params[1],
          method: params[2],
          status: params[3],
          amount: params[4],
          refunded_amount: 0,
          currency: params[5],
          provider: params[6],
          gateway_connected: params[7],
          sender_number: params[8],
          bank_name: params[9],
          sender_account: params[10],
          trx_id: params[11],
          transaction_id: params[12],
          idempotency_key: params[13],
          raw_response: params[14],
          notes: params[15],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      } else {
        state.payments.push({
          id: params[0],
          order_id: params[1],
          method: params[2],
          status: 'PAID',
          amount: params[3],
          refunded_amount: 0,
          currency: 'BDT',
          provider: params[4],
          gateway_connected: params[5],
          trx_id: params[6],
          transaction_id: params[7],
          raw_response: params[8],
          verified_by: params[9],
          verified_at: new Date().toISOString(),
          notes: params[10],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith("UPDATE payments SET status = 'PAID'")) {
      const payId = params[params.length - 1];
      const p = state.payments.find((row) => row.id === payId);
      if (!p) return [{ affectedRows: 0 }, []];
      p.status = 'PAID';
      p.trx_id = params[0] ?? p.trx_id;
      p.transaction_id = params[1] ?? p.transaction_id;
      p.raw_response = params[2];
      p.verified_by = params[3];
      p.verified_at = new Date().toISOString();
      if (params[4] !== null && params[4] !== undefined) p.notes = params[4];
      p.updated_at = new Date().toISOString();
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith("UPDATE payments SET status = 'CANCELLED', notes = ? WHERE id = ?")) {
      const p = state.payments.find((row) => row.id === params[1]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.status = 'CANCELLED';
      p.notes = params[0];
      p.updated_at = new Date().toISOString();
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE payments SET notes = ? WHERE id = ?')) {
      const p = state.payments.find((row) => row.id === params[1]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.notes = params[0];
      p.updated_at = new Date().toISOString();
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO payment_transactions ')) {
      state.payment_transactions.push({
        id: params[0],
        payment_id: params[1],
        order_id: params[2],
        provider: params[3],
        type: params[4],
        status: params[5],
        amount: params[6],
        currency: params[7],
        external_trx_id: params[8],
        idempotency_key: params[9],
        raw_payload: params[10],
        notes: params[11],
        created_by: params[12],
        created_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO payment_audit_logs ')) {
      state.payment_audit_logs.push({
        id: params[0],
        payment_id: params[1],
        order_id: params[2],
        actor_id: params[3],
        actor_role: params[4],
        action: params[5],
        previous_status: params[6],
        new_status: params[7],
        reason: params[8],
        metadata_json: params[9],
        ip_address: params[10],
        created_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }

    // Cart cleanup
    if (sql.startsWith('DELETE ci FROM cart_items')) {
      return [{ affectedRows: 0 }, []];
    }

    throw new Error(`Unhandled SQL in mock pool: ${sql}`);
  }

  return {
    async query(sql: string, params: any[] = []) {
      return runSql(sql, params) as any;
    },
    async execute(sql: string, params: any[] = []) {
      return runSql(sql, params) as any;
    },
    async getConnection() {
      let releaseMutex: (() => void) | null = null;
      let snapshot: DbState | null = null;

      const acquireLock = () =>
        new Promise<void>((resolve) => {
          const prev = txChain;
          let unlocked = false;
          txChain = prev.then(
            () =>
              new Promise<void>((next) => {
                releaseMutex = () => {
                  if (!unlocked) {
                    unlocked = true;
                    next();
                  }
                };
                resolve();
              })
          );
        });

      const conn = {
        async beginTransaction() {
          await acquireLock();
          snapshot = JSON.parse(JSON.stringify(stateRef.current));
        },
        async commit() {
          snapshot = null;
          releaseMutex?.();
        },
        async rollback() {
          if (snapshot) {
            stateRef.current = snapshot;
            snapshot = null;
          }
          releaseMutex?.();
        },
        release() {
          releaseMutex?.();
        },
        execute: ((sql: any, params: any[] = []) =>
          Promise.resolve(runSql(typeof sql === 'string' ? sql : sql.sql, params))) as PoolConnection['execute'],
        query: ((sql: any, params: any[] = []) =>
          Promise.resolve(runSql(typeof sql === 'string' ? sql : sql.sql, params))) as PoolConnection['query'],
      };

      return conn as unknown as PoolConnection;
    },
    async end() {
      return;
    },
  } as unknown as Pool;
}

async function runTests() {
  const stateRef = { current: createInitialState() };
  const faultRef: { throwOnProductList?: Error | null } = {};
  const mockPool = createTransactionalMockPool(stateRef, faultRef);
  setDbPoolForTests(mockPool);

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRouter);
  app.use('/api', domainRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const { accessSecret } = requireJwtConfig();
  const customerToken = jwt.sign(
    { userId: 'usr_customer_1', email: 'customer1@example.com', roles: ['customer'] },
    accessSecret,
    { expiresIn: '15m' }
  );
  const adminToken = jwt.sign(
    { userId: 'usr_admin_1', email: 'admin1@example.com', roles: ['admin'] },
    accessSecret,
    { expiresIn: '15m' }
  );

  async function api(path: string, init: RequestInit = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body, headers: res.headers };
  }

  const originalNodeEnv = process.env.NODE_ENV;

  try {
    // TEST 1: Price/Total Tampering Ignored & Online Payment Remains Unpaid
    {
      const res = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: [{ product_id: 'prod-multi', quantity: 2, unit_price: 1, price: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Tamper Tester',
          shipping_phone: '01712345678',
          shipping_address: 'House 10, Road 2, Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1205',
          payment_method: 'bKash',
          sender_number: '01712345678',
          trx_id: 'BKASH-TRX-9001',
          subtotal: 2,
          delivery_fee: 0,
          discount_amount: 999999,
          total: 1,
          payment_status: 'paid',
        }),
      });
      assert.strictEqual(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(res.body)}`);
      const order = res.body.data.order;
      assert.strictEqual(order.subtotal, 10000, 'Server must compute authoritative subtotal (2 * 5000)');
      assert.strictEqual(order.delivery_fee, 60, 'Server must compute authoritative delivery_fee');
      assert.strictEqual(order.discount_amount, 0, 'Server must ignore client discount_amount');
      assert.strictEqual(order.total, 10060, 'Server must compute authoritative total');
      assert.strictEqual(order.payment_status, 'PENDING', 'Online payment order must start as PENDING');
      console.log('✔ 1. Tampered client prices/totals/fees & payment_status ignored');
    }

    // TEST 2: Concurrent Orders on Last Unit of Stock
    {
      const payload = {
        items: [{ product_id: 'prod-last-one', quantity: 1 }],
        delivery_area_id: 'area-dhaka',
        shipping_name: 'Race Buyer',
        shipping_phone: '01712345679',
        shipping_address: 'House 22, Road 3, Dhaka',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1205',
        payment_method: 'COD',
      };
      const [r1, r2] = await Promise.all([
        api('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
        api('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
      ]);
      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepStrictEqual(statuses, [201, 400], `Expected one 201 and one 400, got ${JSON.stringify([r1, r2])}`);
      const failed = r1.status === 400 ? r1 : r2;
      assert.strictEqual(failed.body.error?.code, 'INSUFFICIENT_STOCK');
      const invRow = stateRef.current.inventory.find((i) => i.product_id === 'prod-last-one');
      assert.strictEqual(invRow.stock_qty, 0, 'Final stock must be 0 and never negative');
      console.log('✔ 2. Concurrent orders on last unit of stock: 1 succeeds, 1 fails');
    }

    // TEST 3: Coupon usage_limit & /api/checkout alias Enforcement
    {
      const makeCouponOrder = () =>
        api('/api/checkout', {
          method: 'POST',
          body: JSON.stringify({
            items: [{ product_id: 'prod-multi', quantity: 1 }],
            delivery_area_id: 'area-dhaka',
            shipping_name: 'Coupon Buyer',
            shipping_phone: '01712345680',
            shipping_address: 'House 30, Road 4, Dhaka',
            shipping_city: 'Dhaka',
            shipping_postal_code: '1205',
            payment_method: 'COD',
            coupon_code: 'SINGLEUSE',
          }),
        });

      const first = await makeCouponOrder();
      assert.strictEqual(first.status, 201, `First coupon use via /api/checkout should succeed: ${JSON.stringify(first.body)}`);
      assert.strictEqual(first.body.data.order.discount_amount, 500);

      const second = await makeCouponOrder();
      assert.strictEqual(second.status, 400, `Second coupon use over limit=1 must fail: ${JSON.stringify(second.body)}`);
      assert.strictEqual(second.body.error?.code, 'COUPON_USAGE_LIMIT_REACHED');
      console.log('✔ 3. Coupon usage_limit enforced atomically (and /api/checkout alias verified)');
    }

    // TEST 4: Role Escalation Rejection on Register
    {
      const escalated = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Attacker User',
          email: 'attacker@example.com',
          password: 'StrongPassword123!',
          role: 'admin',
        }),
      });
      assert.strictEqual(escalated.status, 400, `Expected 400 when extra role field supplied, got ${escalated.status}`);

      const legitimate = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Normal Customer',
          email: 'normal.customer@example.com',
          password: 'StrongPassword123!',
        }),
      });
      assert.strictEqual(legitimate.status, 201, `Expected 201 for valid register, got ${legitimate.status}`);
      assert.deepStrictEqual(legitimate.body.data.user.roles, ['customer']);
      console.log('✔ 4. Role escalation rejected on register and only customer role assigned');
    }

    // TEST 5: Customer Token Gets 403 on Admin Routes
    {
      const adminRoutes: Array<{ method: string; path: string; body?: any }> = [
        { method: 'GET', path: '/api/admin/settings' },
        { method: 'GET', path: '/api/admin/payments' },
        { method: 'GET', path: '/api/admin/payment-methods' },
        { method: 'GET', path: '/api/users' },
        { method: 'PATCH', path: `/api/orders/${stateRef.current.orders[0].id}/status`, body: { status: 'Confirmed' } },
        {
          method: 'POST',
          path: '/api/payments/verify',
          body: { order_id: stateRef.current.orders[0].id, verification_mode: 'manual', manual_confirmed: true },
        },
        {
          method: 'POST',
          path: '/api/products',
          body: {
            name: 'Forbidden',
            sku: 'X1',
            slug: 'x1',
            category_id: 'cat-gpu',
            description: '123456',
            price: 100,
            primary_image_url: 'https://example.com/1.jpg',
          },
        },
      ];
      for (const route of adminRoutes) {
        const res = await api(route.path, {
          method: route.method,
          headers: { Authorization: `Bearer ${customerToken}` },
          body: route.body ? JSON.stringify(route.body) : undefined,
        });
        assert.strictEqual(res.status, 403, `Expected 403 for customer on ${route.method} ${route.path}, got ${res.status}`);
      }
      console.log('✔ 5. Customer JWT receives 403 Forbidden across all admin routes');
    }

    // TEST 6: Public Settings Strip All Secrets (Admin Route Keeps Full Config)
    {
      const pubRes = await api('/api/settings/global');
      assert.strictEqual(pubRes.status, 200);
      const serialized = JSON.stringify(pubRes.body);
      for (const secretVal of [
        'SUPER_SECRET_BKASH_API_KEY',
        'SUPER_SECRET_BKASH_APP_SECRET',
        'SUPER_SECRET_NAGAD_PRIVATE_KEY',
        'SUPER_SECRET_WEBHOOK',
      ]) {
        assert.ok(!serialized.includes(secretVal), `Public /api/settings leaked secret: ${secretVal}`);
      }

      const adminRes = await api('/api/admin/settings/global', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(adminRes.status, 200);
      assert.strictEqual(adminRes.body.data.paymentSettings.bkashApiKey, 'SUPER_SECRET_BKASH_API_KEY');
      console.log('✔ 6. GET /api/settings exposes only safe allowlisted keys and leaks zero secrets');
    }

    // TEST 7: Honest Gateway / Explicit Admin Manual Payment Verification + Stock Restore
    {
      const bkashOrder = stateRef.current.orders.find((o) => o.payment_method === 'bKash');
      assert.ok(bkashOrder, 'Expected bKash order from Test 1');

      // Ensure updateOrderStatus rejects illegal Pending -> Delivered jump
      const badTransition = await api(`/api/orders/${bkashOrder.id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'Delivered' }),
      });
      assert.strictEqual(badTransition.status, 400, 'Direct Pending -> Delivered jump must be rejected');

      // Default gateway verification without gateway API credentials must fail honestly & leave order PENDING
      const noGatewayRes = await api('/api/payments/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ order_id: bkashOrder.id, status: 'failed_should_be_ignored' }),
      });
      assert.strictEqual(
        noGatewayRes.status,
        400,
        `Unconfigured online gateway verify must return 400, got ${noGatewayRes.status}: ${JSON.stringify(noGatewayRes.body)}`
      );
      assert.strictEqual(noGatewayRes.body.error?.code, 'GATEWAY_NOT_CONNECTED');
      assert.strictEqual(bkashOrder.payment_status, 'PENDING', 'Order payment_status must stay PENDING');

      // Explicit admin manual confirmation succeeds and never writes simulated status flags
      const manualVerifyRes = await api('/api/payments/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          order_id: bkashOrder.id,
          verification_mode: 'manual',
          manual_confirmed: true,
          notes: 'Verified in merchant portal',
        }),
      });
      assert.strictEqual(manualVerifyRes.status, 200, `Manual admin verify failed: ${JSON.stringify(manualVerifyRes.body)}`);
      assert.strictEqual(manualVerifyRes.body.data.payment_status, 'PAID');
      assert.strictEqual(manualVerifyRes.body.data.raw_response?.verificationMode, 'admin_manual_verification');
      assert.strictEqual(manualVerifyRes.body.data.raw_response?.gatewayConnected, false);
      const rawSerialized = JSON.stringify(manualVerifyRes.body.data.raw_response);
      assert.ok(!rawSerialized.includes('SIMULATED_VERIFIED'));
      assert.ok(!rawSerialized.includes('server_stub_pending_gateway_api'));

      // Cancel race winner and verify stock restored back to 1
      const lastOneOrderItem = stateRef.current.order_items.find((oi) => oi.product_id === 'prod-last-one');
      assert.ok(lastOneOrderItem);
      const invBeforeCancel = stateRef.current.inventory.find((i) => i.product_id === 'prod-last-one').stock_qty;
      assert.strictEqual(invBeforeCancel, 0);

      const cancelRes = await api(`/api/orders/${lastOneOrderItem.order_id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'Cancelled' }),
      });
      assert.strictEqual(cancelRes.status, 200);
      const invAfterCancel = stateRef.current.inventory.find((i) => i.product_id === 'prod-last-one').stock_qty;
      assert.strictEqual(invAfterCancel, 1, 'Cancelling order must restore stock inside transaction');

      // Terminal order transition must be rejected
      const postCancelTransition = await api(`/api/orders/${lastOneOrderItem.order_id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'Processing' }),
      });
      assert.strictEqual(postCancelTransition.status, 400);
      console.log('✔ 7. Honest payment verification (no silent paid simulation) & stock restore passed');
    }

    // TEST 8: Canonical Product Pricing Semantics (price vs discount_price)
    {
      // Valid promo pricing: discount_price (75000) < price (80000) AND legacy inverted row: discount_price (6500) > price (4000) -> 4000
      // Restock prod-last-one to 2 via previous cancel (stock is now 1) and order both in one order
      const mixedOrder = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: [
            { product_id: 'prod-last-one', quantity: 1 }, // selling price = 75000
            { product_id: 'prod-inverted-legacy', quantity: 2 }, // canonical fallback = 4000 * 2 = 8000
          ],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Pricing Tester',
          shipping_phone: '01712345681',
          shipping_address: 'House 44, Road 7, Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1205',
          payment_method: 'COD',
        }),
      });
      assert.strictEqual(mixedOrder.status, 201, `Mixed pricing order failed: ${JSON.stringify(mixedOrder.body)}`);
      assert.strictEqual(mixedOrder.body.data.order.subtotal, 83000, 'Expected 75000 + 8000 = 83000');

      // Admin create & update product must reject discount_price >= price
      const badCreate = await api('/api/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Invalid Promo GPU',
          sku: 'BAD-PROMO-1',
          slug: 'invalid-promo-gpu',
          category_id: 'cat-gpu',
          description: 'Invalid discount price should fail validation',
          price: 1000,
          discount_price: 1200,
          primary_image_url: 'https://example.com/bad.jpg',
        }),
      });
      assert.strictEqual(badCreate.status, 400, 'POST /api/products must reject discount_price >= price');

      const badUpdate = await api('/api/products/prod-multi', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          discount_price: 5000,
        }),
      });
      assert.strictEqual(badUpdate.status, 400, 'PUT /api/products/:id must reject discount_price >= existing price');
      console.log('✔ 8. Canonical product price vs discount_price semantics enforced across checkout & catalog');
    }

    // TEST 9: Coupons Schema, Date Window & Max Discount Cap
    {
      const badDatesCoupon = await api('/api/coupons', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          code: 'BADDATES',
          discount_type: 'percent',
          discount_value: 15,
          valid_from: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
          valid_until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        }),
      });
      assert.strictEqual(badDatesCoupon.status, 400, 'Coupon with valid_from >= valid_until must be rejected');

      const futureVal = await api('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: 'FUTURE20', subtotal: 5000 }),
      });
      assert.strictEqual(futureVal.status, 400);
      assert.strictEqual(futureVal.body.error?.code, 'COUPON_NOT_STARTED');

      const expiredVal = await api('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: 'EXPIRED20', subtotal: 5000 }),
      });
      assert.strictEqual(expiredVal.status, 400);
      assert.strictEqual(expiredVal.body.error?.code, 'COUPON_EXPIRED');

      const cappedVal = await api('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAP300', subtotal: 5000 }),
      });
      assert.strictEqual(cappedVal.status, 200);
      assert.strictEqual(cappedVal.body.data.discount_amount, 300, 'Percent discount must obey max_discount_amount cap');
      console.log('✔ 9. Coupons valid_from/valid_until & max_discount_amount enforced');
    }

    // TEST 10: Phase 5 Per-Key Settings Validation
    {
      const validGlobal = await api('/api/settings/global', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          siteName: 'Alpha Tech BD',
          free_delivery_min_amount: 5000,
          paymentSettings: {
            codEnabled: true,
            bkashEnabled: true,
            nagadEnabled: true,
            bkashNumber: '01724715713',
            nagadNumber: '01911332944',
          },
        }),
      });
      assert.strictEqual(validGlobal.status, 200, `Expected 200 for valid global settings: ${JSON.stringify(validGlobal.body)}`);

      const validLogo = await api('/api/settings/logo_settings', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          site_name: 'Alpha Tech',
          logo_url: 'https://cdn.example.com/logo.png',
          logo_status: 'enabled',
        }),
      });
      assert.strictEqual(validLogo.status, 200, `Expected 200 for valid logo_settings: ${JSON.stringify(validLogo.body)}`);

      const validWhatsapp = await api('/api/settings/whatsapp_settings', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          whatsapp_number: '+8801724715713',
          button_status: true,
          button_position: 'bottom-right',
        }),
      });
      assert.strictEqual(validWhatsapp.status, 200, `Expected 200 for valid whatsapp_settings: ${JSON.stringify(validWhatsapp.body)}`);

      const validRepair = await api('/api/settings/repair_services', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          enabled: true,
          lab_title: 'Alpha Tech Repair Lab',
          items: [
            {
              id: 'rep-1',
              name: 'GPU Reballing',
              description: 'Diagnostic & chip-level repair',
              startingPrice: 1500,
            },
          ],
        }),
      });
      assert.strictEqual(validRepair.status, 200, `Expected 200 for valid repair_services: ${JSON.stringify(validRepair.body)}`);

      const unknownKey = await api('/api/settings/evil_key', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ foo: 'bar' }),
      });
      assert.strictEqual(unknownKey.status, 400);
      assert.strictEqual(unknownKey.body.error?.code, 'INVALID_SETTING_KEY');

      const protectedField = await api('/api/settings/global', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          siteName: 'Alpha Tech',
          paymentSettings: {
            bkashApiKey: 'EXPOSED_KEY',
          },
        }),
      });
      assert.strictEqual(protectedField.status, 400, 'Protected payment API key fields must be rejected');

      const inlineDataUri = await api('/api/settings/logo_settings', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          site_name: 'Alpha Tech',
          logo_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
        }),
      });
      assert.strictEqual(inlineDataUri.status, 400, 'Inline data: URLs must be rejected in settings');
      console.log('✔ 10. Phase 5 strict per-key settings allowlist & protected-field rejection passed');
    }

    // TEST 11: Forgot-Password Anti-Enumeration & Zero Token Leakage
    {
      process.env.NODE_ENV = 'test';

      const beforeUnknown = stateRef.current.password_resets.length;
      const unknownRes = await api('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: 'doesnotexist@example.com' }),
      });
      assert.strictEqual(unknownRes.status, 200);
      assert.strictEqual(unknownRes.body.data?.devResetToken, undefined);
      assert.strictEqual(stateRef.current.password_resets.length, beforeUnknown, 'Unknown email must create 0 password_resets rows');

      const blockedRes = await api('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: 'blocked1@example.com' }),
      });
      assert.strictEqual(blockedRes.status, 200);
      assert.strictEqual(blockedRes.body.data?.devResetToken, undefined);
      assert.strictEqual(stateRef.current.password_resets.length, beforeUnknown, 'Blocked user must create 0 password_resets rows');

      const activeRes = await api('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: 'customer1@example.com' }),
      });
      assert.strictEqual(activeRes.status, 200);
      assert.strictEqual(activeRes.body.data?.devResetToken, undefined, 'HTTP response must NEVER include devResetToken');
      assert.strictEqual(stateRef.current.password_resets.length, beforeUnknown + 1, 'Active user creates hashed reset row');
      console.log('✔ 11. Forgot-password prevents unknown/blocked token generation and never exposes reset tokens');
    }

    // TEST 12: Phase 4 DB Unavailable (503) & Production Error Sanitization (500)
    {
      process.env.NODE_ENV = 'production';
      faultRef.throwOnProductList = new Error('ER_PARSE_ERROR: SQL syntax error near secret_password=supersecret');

      const prod500 = await api('/api/products');
      assert.strictEqual(prod500.status, 500);
      const serialized500 = JSON.stringify(prod500.body);
      assert.ok(!serialized500.includes('supersecret'), 'Production 500 error must sanitize internal details');
      assert.ok(!serialized500.includes('ER_PARSE_ERROR'), 'Production 500 error must sanitize raw SQL errors');
      faultRef.throwOnProductList = null;

      // Simulate MySQL outage across auth + domain endpoints
      setDbPoolForTests(null);
      try {
        const dbDownChecks = await Promise.all([
          api('/api/auth/me', { headers: { Authorization: `Bearer ${customerToken}` } }),
          api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'customer1@example.com', password: 'SomePassword123!' }),
          }),
          api('/api/products'),
          api('/api/settings/global'),
        ]);
        for (const r of dbDownChecks) {
          assert.strictEqual(r.status, 503, `Expected 503 when DB down, got ${r.status}: ${JSON.stringify(r.body)}`);
          assert.strictEqual(r.body.error?.code, 'DATABASE_UNAVAILABLE');
        }
      } finally {
        setDbPoolForTests(mockPool);
        process.env.NODE_ENV = originalNodeEnv;
      }
      console.log('✔ 12. Phase 4 DB-unavailable (503) & production error sanitization (500) passed');
    }

    // TEST 13: Phase 6 API Rate Limiting (Run LAST to avoid exhausting counters for earlier tests)
    {
      // Check headers & trigger 429 on POST /api/coupons/validate (limit = 60)
      let hit429Coupon = false;
      for (let i = 0; i < 65; i++) {
        const r = await api('/api/coupons/validate', {
          method: 'POST',
          body: JSON.stringify({ code: 'CAP300', subtotal: 5000 }),
        });
        assert.ok(r.headers.get('x-ratelimit-limit'), 'Missing X-RateLimit-Limit header on /api/coupons/validate');
        assert.ok(r.headers.get('x-ratelimit-remaining') !== null, 'Missing X-RateLimit-Remaining header');
        assert.ok(r.headers.get('x-ratelimit-reset'), 'Missing X-RateLimit-Reset header');
        if (r.status === 429) {
          assert.ok(r.headers.get('retry-after'), '429 response must include Retry-After header');
          assert.strictEqual(r.body.error?.code, 'RATE_LIMIT_EXCEEDED');
          hit429Coupon = true;
          break;
        }
      }
      assert.strictEqual(hit429Coupon, true, 'POST /api/coupons/validate must enforce rate limit 429');

      // Check headers & trigger 429 on POST /api/orders & POST /api/checkout (shared orderRateLimiter limit = 30)
      let hit429Order = false;
      for (let i = 0; i < 35; i++) {
        const target = i % 2 === 0 ? '/api/orders' : '/api/checkout';
        const r = await api(target, {
          method: 'POST',
          body: JSON.stringify({ items: [] }), // hits orderRateLimiter before payload validation
        });
        assert.ok(r.headers.get('x-ratelimit-limit'), `Missing X-RateLimit-Limit header on ${target}`);
        if (r.status === 429) {
          assert.ok(r.headers.get('retry-after'), '429 response must include Retry-After header');
          assert.strictEqual(r.body.error?.code, 'RATE_LIMIT_EXCEEDED');
          hit429Order = true;
          break;
        }
      }
      assert.strictEqual(hit429Order, true, 'POST /api/orders & /api/checkout must enforce rate limit 429');
      console.log('✔ 13. Phase 6 API rate limiting headers & 429 enforcement verified');
    }

    console.log('\nALL ALPHA TECH SECURITY & INTEGRITY AUDIT TESTS PASSED SUCCESSFULLY.');
  } finally {
    process.env.NODE_ENV = originalNodeEnv;
    setDbPoolForTests(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('SECURITY AUDIT TEST FAILED:', err);
  process.exit(1);
});
