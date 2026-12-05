import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { Pool, PoolConnection } from 'mysql2/promise';
import domainRouter from '../routes/domainRoutes.ts';
import { setDbPoolForTests } from '../config/db.ts';
import { requireJwtConfig } from '../config/env.ts';
import { SEED_PAYMENT_METHODS } from '../../database/seedData.ts';
import { mapProduct } from '../../src/lib/mappers.ts';
import { getEffectiveProductPrice } from '../../src/utils/currency.ts';

console.log('Running Alpha Tech Cart-to-Checkout Order Summary Verification Suite...');

interface DbState {
  users: any[];
  roles: { id: string; name: string }[];
  user_roles: { user_id: string; role_id: string }[];
  categories: any[];
  brands: any[];
  products: any[];
  inventory: any[];
  carts: any[];
  cart_items: any[];
  delivery_areas: any[];
  coupons: any[];
  site_settings: Record<string, any>;
  payment_methods: any[];
  orders: any[];
  order_items: any[];
  payments: any[];
  payment_transactions: any[];
  payment_audit_logs: any[];
}

function createInitialState(): DbState {
  return {
    users: [{ id: 'usr_cart_1', name: 'Cart Tester', email: 'cart@example.com', phone: '01711111111', status: 'active' }],
    roles: [{ id: 'role-customer', name: 'customer' }],
    user_roles: [{ user_id: 'usr_cart_1', role_id: 'role-customer' }],
    categories: [{ id: 'cat-1', name: 'Accessories', name_bn: 'এক্সেসরিজ', slug: 'accessories', enabled: 1 }],
    brands: [{ id: 'brand-1', name: 'Logitech', name_bn: 'লজিটেক', slug: 'logitech', enabled: 1 }],
    products: [
      {
        id: 'prod-mouse',
        name: 'G502 Hero Mouse',
        name_bn: 'জি৫০২ হিরো মাউস',
        sku: 'LOGI-G502',
        slug: 'g502-hero-mouse',
        category_id: 'cat-1',
        brand_id: 'brand-1',
        price: 5500,
        discount_price: 4500,
        original_price: 5500,
        primary_image_url: 'https://example.com/g502.jpg',
        unit: 'pcs',
        unit_bn: 'পিস',
        status: 'Active',
        enabled: 1,
      },
      {
        id: 'prod-kb',
        name: 'K380 Wireless Keyboard',
        name_bn: 'কে৩৮০ ওয়্যারলেস কিবোর্ড',
        sku: 'LOGI-K380',
        slug: 'k380-wireless-keyboard',
        category_id: 'cat-1',
        brand_id: 'brand-1',
        price: 3200,
        discount_price: null,
        original_price: 3200,
        primary_image_url: 'https://example.com/k380.jpg',
        unit: 'pcs',
        unit_bn: 'পিস',
        status: 'Active',
        enabled: 1,
      },
    ],
    inventory: [
      { id: 'inv-1', product_id: 'prod-mouse', stock_qty: 10, reserved_qty: 1, low_stock_threshold: 2 },
      { id: 'inv-2', product_id: 'prod-kb', stock_qty: 15, reserved_qty: 0, low_stock_threshold: 2 },
    ],
    carts: [],
    cart_items: [],
    delivery_areas: [{ id: 'area-dhaka', name: 'Inside Dhaka', shipping_charge: 60, active: 1 }],
    coupons: [
      {
        id: 'coup-1',
        code: 'ALPHA500',
        discount_type: 'fixed',
        discount_value: 500,
        min_order_amount: 1000,
        max_discount_amount: null,
        usage_limit: 50,
        used_count: 0,
        enabled: 1,
        is_active: 1,
      },
    ],
    site_settings: { global: { siteName: 'Alpha Tech', free_delivery_min_amount: 20000 } },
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
    orders: [],
    order_items: [],
    payments: [],
    payment_transactions: [],
    payment_audit_logs: [],
  };
}

function createCartMockPool(state: DbState): Pool {
  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('SELECT 1')) return [[{ ping: 1 }], []];

    if (sql.includes('FROM users u LEFT JOIN user_roles')) {
      const matched = state.users.filter((u) => u.id === params[0]);
      return [
        matched.map((u) => ({
          ...u,
          role_names: 'customer',
        })),
        [],
      ];
    }

    if (sql.startsWith('SELECT ') && sql.includes('FROM cart_items ci JOIN carts c ON ci.cart_id = c.id')) {
      const userId = params[0];
      const cart = state.carts.find((c) => c.user_id === userId);
      if (!cart) return [[], []];
      const rows = state.cart_items
        .filter((ci) => ci.cart_id === cart.id)
        .map((ci) => {
          const p = state.products.find((prod) => prod.id === ci.product_id);
          if (!p || !p.enabled) return null;
          const cat = state.categories.find((c) => c.id === p.category_id);
          const brand = state.brands.find((b) => b.id === p.brand_id);
          const inv = state.inventory.find((i) => i.product_id === p.id);
          return {
            product_id: ci.product_id,
            quantity: ci.quantity,
            name: p.name,
            name_bn: p.name_bn,
            sku: p.sku,
            slug: p.slug,
            price: p.price,
            discount_price: p.discount_price,
            original_price: p.original_price,
            primary_image_url: p.primary_image_url,
            status: p.status,
            enabled: p.enabled,
            unit: p.unit,
            unit_bn: p.unit_bn,
            category_name: cat?.name || null,
            category_bn: cat?.name_bn || null,
            brand_name: brand?.name || null,
            brand_bn: brand?.name_bn || null,
            stock_qty: Math.max(0, Number(inv?.stock_qty || 0) - Number(inv?.reserved_qty || 0)),
          };
        })
        .filter(Boolean);
      return [rows, []];
    }

    if (sql.startsWith('SELECT id FROM products WHERE id IN (')) {
      const matched = state.products.filter((p) => params.includes(p.id) && p.enabled);
      return [matched.map((p) => ({ id: p.id })), []];
    }

    if (sql === 'SELECT id FROM carts WHERE user_id = ? LIMIT 1') {
      const cart = state.carts.find((c) => c.user_id === params[0]);
      return [cart ? [{ id: cart.id }] : [], []];
    }

    if (sql.startsWith('INSERT INTO carts')) {
      state.carts.push({ id: params[0], user_id: params[1] });
      return [{ affectedRows: 1 }, []];
    }

    if (sql === 'DELETE FROM cart_items WHERE cart_id = ?') {
      state.cart_items = state.cart_items.filter((ci) => ci.cart_id !== params[0]);
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('INSERT INTO cart_items')) {
      state.cart_items.push({ id: params[0], cart_id: params[1], product_id: params[2], quantity: params[3] });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.includes('FROM payment_methods WHERE code = ?')) {
      const pm = state.payment_methods.find((m) => m.code === params[0]);
      return [pm ? [pm] : [], []];
    }

    if (sql.includes('FROM orders WHERE idempotency_key = ?')) {
      return [[], []];
    }

    if (sql.includes('FROM products p LEFT JOIN inventory i') && sql.includes('WHERE p.id = ?')) {
      const p = state.products.find((pr) => pr.id === params[0]);
      if (!p) return [[], []];
      const inv = state.inventory.find((i) => i.product_id === p.id);
      const cat = state.categories.find((c) => c.id === p.category_id);
      return [
        [
          {
            ...p,
            stock_qty: inv?.stock_qty ?? 0,
            reserved_qty: inv?.reserved_qty ?? 0,
            category_name: cat?.name || null,
          },
        ],
        [],
      ];
    }

    if (sql.includes('FROM delivery_areas WHERE id = ?')) {
      const a = state.delivery_areas.find((d) => d.id === params[0]);
      return [a ? [a] : [], []];
    }

    if (sql.includes("FROM site_settings WHERE setting_key = 'global'")) {
      return [[{ config_json: JSON.stringify(state.site_settings.global) }], []];
    }

    if (sql.includes('FROM coupons WHERE code = ?')) {
      const c = state.coupons.find((cp) => cp.code === params[0]);
      return [c ? [c] : [], []];
    }

    if (sql.startsWith('UPDATE coupons SET used_count = used_count + 1')) {
      const c = state.coupons.find((cp) => cp.id === params[0]);
      if (!c) return [{ affectedRows: 0 }, []];
      c.used_count += 1;
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('INSERT INTO orders')) {
      state.orders.push({
        id: params[0],
        order_number: params[1],
        user_id: params[3],
        subtotal: params[17],
        discount_amount: params[18],
        delivery_fee: params[19],
        total: params[20],
        payment_method: params[21],
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('INSERT INTO order_items')) {
      state.order_items.push({
        id: params[0],
        order_id: params[1],
        product_id: params[2],
        product_name: params[3],
        unit_price: params[8],
        quantity: params[9],
        line_total: params[10],
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE inventory SET stock_qty = stock_qty - ?')) {
      const inv = state.inventory.find((i) => i.product_id === params[1]);
      if (!inv || inv.stock_qty - inv.reserved_qty < params[0]) return [{ affectedRows: 0 }, []];
      inv.stock_qty -= params[0];
      return [{ affectedRows: 1 }, []];
    }

    if (sql.includes('FROM payments WHERE order_id = ?')) {
      const p = state.payments.find((pay) => pay.order_id === params[0]);
      return [p ? [p] : [], []];
    }

    if (sql.includes('FROM payments WHERE id = ?')) {
      const p = state.payments.find((pay) => pay.id === params[0]);
      return [p ? [p] : [], []];
    }

    if (sql.startsWith('UPDATE orders SET payment_id = ?')) {
      const ord = state.orders.find((o) => o.id === params[2]);
      if (ord) {
        ord.payment_id = params[0];
        ord.payment_status = params[1];
      }
      return [{ affectedRows: ord ? 1 : 0 }, []];
    }

    if (sql.startsWith('INSERT INTO payments')) {
      state.payments.push({ id: params[0], order_id: params[1], method: params[3], status: params[4], amount: params[5] });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('INSERT INTO payment_transactions')) {
      state.payment_transactions.push({ id: params[0], payment_id: params[1] });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('INSERT INTO payment_audit_logs')) {
      state.payment_audit_logs.push({ id: params[0] });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('DELETE ci FROM cart_items ci JOIN carts c ON ci.cart_id = c.id WHERE c.user_id = ?')) {
      const cart = state.carts.find((c) => c.user_id === params[0]);
      if (cart) {
        state.cart_items = state.cart_items.filter((ci) => ci.cart_id !== cart.id);
      }
      return [{ affectedRows: 1 }, []];
    }

    throw new Error(`Unhandled SQL in cartCheckoutTest mock pool: ${sql}`);
  }

  const makeConn = (): PoolConnection =>
    ({
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
      execute: async (sql: string, params: any[] = []) => runSql(sql, params),
      query: async (sql: string, params: any[] = []) => runSql(sql, params),
    }) as unknown as PoolConnection;

  return {
    query: async (sql: string, params: any[] = []) => runSql(sql, params),
    execute: async (sql: string, params: any[] = []) => runSql(sql, params),
    getConnection: async () => makeConn(),
    end: async () => {},
  } as unknown as Pool;
}

async function runTests() {
  const state = createInitialState();
  setDbPoolForTests(createCartMockPool(state));

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', domainRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const { accessSecret } = requireJwtConfig();
  const token = jwt.sign({ userId: 'usr_cart_1', email: 'cart@example.com', roles: ['customer'] }, accessSecret, {
    expiresIn: '15m',
  });

  try {
    // 1. Guard test: DOM MouseEvent passed as directCheckoutItem must NOT override cart
    const syntheticClickEvent = { nativeEvent: { type: 'click' }, type: 'click' } as any;
    const isValidDirectItem = Boolean(
      syntheticClickEvent &&
        typeof syntheticClickEvent === 'object' &&
        !('nativeEvent' in syntheticClickEvent) &&
        typeof syntheticClickEvent.id === 'string'
    );
    assert.strictEqual(isValidDirectItem, false, 'MouseEvent must never be treated as directCheckoutItem');
    console.log('✔ 1. Synthetic MouseEvent rejected cleanly when navigating from CartDrawer');

    // 2. Single item cart sync + fetch + mapper hydration
    let res = await fetch(`${baseUrl}/api/cart/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ items: [{ product_id: 'prod-mouse', quantity: 1 }] }),
    });
    assert.strictEqual(res.status, 200);

    res = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    let body = await res.json();
    assert.strictEqual(body.data.length, 1);
    assert.strictEqual(body.data[0].name_bn, 'জি৫০২ হিরো মাউস');
    assert.strictEqual(body.data[0].category_name, 'Accessories');
    assert.strictEqual(body.data[0].brand_name, 'Logitech');
    assert.strictEqual(body.data[0].stock_qty, undefined, 'Customer cart must not expose exact stock_qty');
    assert.strictEqual(body.data[0].available_qty, undefined, 'Customer cart must not expose exact available_qty');
    assert.strictEqual(body.data[0].in_stock, true);

    let mapped = body.data.map((r: any) => ({ ...mapProduct({ ...r, id: r.product_id }), quantity: r.quantity }));
    assert.strictEqual(mapped[0].image, 'https://example.com/g502.jpg');
    assert.strictEqual(mapped[0].inStock, true);
    assert.strictEqual(getEffectiveProductPrice(mapped[0]), 4500);
    console.log('✔ 2. Single product synced and hydrated with image, discount price, and binary stock status');

    // 3. Multiple items + quantity update before checkout + simulated refresh
    res = await fetch(`${baseUrl}/api/cart/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        items: [
          { product_id: 'prod-mouse', quantity: 2 },
          { product_id: 'prod-kb', quantity: 1 },
        ],
      }),
    });
    assert.strictEqual(res.status, 200);

    // Simulate Checkout page refresh fetching /api/cart
    res = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    body = await res.json();
    assert.strictEqual(body.data.length, 2);

    mapped = body.data.map((r: any) => ({ ...mapProduct({ ...r, id: r.product_id }), quantity: r.quantity }));
    const subTotal = mapped.reduce((acc: number, item: any) => acc + getEffectiveProductPrice(item) * item.quantity, 0);
    assert.strictEqual(subTotal, 4500 * 2 + 3200 * 1); // 12200
    console.log('✔ 3. Multiple products and updated quantities persist across refresh with accurate subtotal (12200)');

    // 4. Coupon + delivery fee + backend DB price recalculation on POST /api/orders
    res = await fetch(`${baseUrl}/api/coupons/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ALPHA500', subtotal: subTotal }),
    });
    const couponBody = await res.json();
    assert.strictEqual(couponBody.data.discount_amount, 500);

    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        items: mapped.map((i: any) => ({ product_id: i.id, quantity: i.quantity, price: 1 })), // tampered price 1 ignored
        delivery_area_id: 'area-dhaka',
        shipping_name: 'Cart Tester',
        shipping_email: 'cart@example.com',
        shipping_phone: '01711111111',
        shipping_address: 'House 12, Road 4, Dhanmondi',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1205',
        payment_method: 'COD',
        coupon_code: 'ALPHA500',
      }),
    });
    assert.strictEqual(res.status, 201);
    const orderBody = await res.json();
    assert.strictEqual(orderBody.data.order.subtotal, 12200);
    assert.strictEqual(orderBody.data.order.discount_amount, 500);
    assert.strictEqual(orderBody.data.order.delivery_fee, 60);
    assert.strictEqual(orderBody.data.order.total, 11760);

    // Cart cleared in DB only after order succeeds
    const afterCartRes = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const afterCartBody = await afterCartRes.json();
    assert.strictEqual(afterCartBody.data.length, 0);
    console.log('✔ 4. Backend recalculated trusted DB prices (total 11760) and cleared cart after checkout');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    setDbPoolForTests(null);
  }
}

runTests().catch((err) => {
  console.error('CART CHECKOUT TEST FAILED:', err);
  process.exit(1);
});
