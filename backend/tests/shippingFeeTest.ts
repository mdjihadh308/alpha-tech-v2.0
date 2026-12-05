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

console.log('Running Alpha Tech Dynamic Delivery Area Shipping Fee Verification Suite...');

interface DbState {
  users: any[];
  categories: any[];
  products: any[];
  inventory: any[];
  delivery_areas: any[];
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
    users: [
      { id: 'usr_cust_1', name: 'Customer One', email: 'cust1@example.com', phone: '01711111111', status: 'active', role_names: 'customer' },
      { id: 'usr_admin_1', name: 'Admin User', email: 'admin@example.com', phone: '01722222222', status: 'active', role_names: 'admin' },
    ],
    categories: [{ id: 'cat-1', name: 'Laptops', name_bn: 'ল্যাপটপ', slug: 'laptops', enabled: 1 }],
    products: [
      {
        id: 'prod-router',
        name: 'ASUS AX3000 Router',
        name_bn: 'আসুস রাউটার',
        sku: 'ASUS-AX3000',
        slug: 'asus-ax3000',
        category_id: 'cat-1',
        price: 5000,
        discount_price: null,
        primary_image_url: 'https://example.com/router.jpg',
        status: 'Active',
        enabled: 1,
      },
      {
        id: 'prod-cable',
        name: 'Cat6 Patch Cable',
        name_bn: 'ক্যাবল',
        sku: 'CABLE-C6',
        slug: 'cat6-patch-cable',
        category_id: 'cat-1',
        price: 400,
        discount_price: 350,
        primary_image_url: 'https://example.com/cable.jpg',
        status: 'Active',
        enabled: 1,
      },
    ],
    inventory: [
      { id: 'inv-1', product_id: 'prod-router', stock_qty: 20, reserved_qty: 0 },
      { id: 'inv-2', product_id: 'prod-cable', stock_qty: 50, reserved_qty: 0 },
    ],
    delivery_areas: [
      {
        id: 'area-dhaka',
        name: 'Inside Dhaka',
        name_bn: 'ঢাকার ভিতরে',
        shipping_charge: 80,
        estimated_days: '1-2 Business Days',
        estimated_days_bn: '১-২ কার্যদিবস',
        active: 1,
      },
      {
        id: 'area-outside',
        name: 'Outside Dhaka',
        name_bn: 'ঢাকার বাইরে',
        shipping_charge: 150,
        estimated_days: '3-5 Business Days',
        estimated_days_bn: '৩-৫ কার্যদিবস',
        active: 1,
      },
      {
        id: 'area-disabled',
        name: 'Remote Island',
        name_bn: 'দূরবর্তী এলাকা',
        shipping_charge: 300,
        estimated_days: '7-10 Business Days',
        estimated_days_bn: '৭-১০ কার্যদিবস',
        active: 0,
      },
    ],
    // Free shipping disabled by default (0 = always use selected delivery area shipping fee)
    site_settings: { global: { siteName: 'Alpha Tech', free_delivery_min_amount: 0, topBar: { freeShippingLimit: 0 } } },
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

function createShippingMockPool(state: DbState): Pool {
  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('SELECT 1')) return [[{ ping: 1 }], []];

    if (sql.includes('FROM users u LEFT JOIN user_roles')) {
      const matched = state.users.filter((u) => u.id === params[0]);
      return [matched, []];
    }

    // Delivery areas queries
    if (sql.startsWith('SELECT * FROM delivery_areas') && !sql.includes('WHERE id = ?')) {
      const activeOnly = sql.includes('WHERE active = 1');
      const rows = state.delivery_areas
        .filter((d) => (!activeOnly ? true : Boolean(d.active)))
        .sort((a, b) => Number(a.shipping_charge) - Number(b.shipping_charge) || String(a.name).localeCompare(String(b.name)))
        .map((d) => ({ ...d }));
      return [rows, []];
    }

    if (sql.startsWith('SELECT ') && sql.includes('FROM delivery_areas WHERE id = ?')) {
      const id = params[0];
      const activeOnly = sql.includes('AND active = 1');
      const area = state.delivery_areas.find((d) => d.id === id && (!activeOnly || Boolean(d.active)));
      return [area ? [{ ...area }] : [], []];
    }

    if (sql.startsWith('INSERT INTO delivery_areas')) {
      const [id, name, name_bn, shipping_charge, estimated_days, estimated_days_bn, active] = params;
      if (state.delivery_areas.some((d) => String(d.name).toLowerCase() === String(name).toLowerCase())) {
        const err: any = new Error('Duplicate entry for key uq_delivery_areas_name');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      state.delivery_areas.push({
        id,
        name,
        name_bn,
        shipping_charge: Number(shipping_charge),
        estimated_days,
        estimated_days_bn,
        active: Number(active),
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE delivery_areas SET ')) {
      const match = sql.match(/^UPDATE delivery_areas SET (.+) WHERE id = \?$/);
      if (!match) return [{ affectedRows: 0 }, []];
      const setParts = match[1].split(',').map((s) => s.trim());
      const id = params[params.length - 1];
      const area = state.delivery_areas.find((d) => d.id === id);
      if (!area) return [{ affectedRows: 0 }, []];
      setParts.forEach((part, idx) => {
        const col = part.split('=')[0].trim();
        if (col === 'name') {
          const dup = state.delivery_areas.some(
            (d) => d.id !== id && String(d.name).toLowerCase() === String(params[idx]).toLowerCase()
          );
          if (dup) {
            const err: any = new Error('Duplicate entry for key uq_delivery_areas_name');
            err.code = 'ER_DUP_ENTRY';
            throw err;
          }
        }
        area[col] = col === 'shipping_charge' ? Number(params[idx]) : params[idx];
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql === 'DELETE FROM delivery_areas WHERE id = ?') {
      const id = params[0];
      const before = state.delivery_areas.length;
      state.delivery_areas = state.delivery_areas.filter((d) => d.id !== id);
      if (state.delivery_areas.length === before) return [{ affectedRows: 0 }, []];
      // Simulate ON DELETE SET NULL foreign key on orders.delivery_area_id while preserving orders.shipping_area & orders.delivery_fee
      for (const ord of state.orders) {
        if (ord.delivery_area_id === id) {
          ord.delivery_area_id = null;
        }
      }
      return [{ affectedRows: 1 }, []];
    }

    // Site settings
    if (sql.includes("FROM site_settings WHERE setting_key = 'global'")) {
      return [[{ config_json: JSON.stringify(state.site_settings.global) }], []];
    }
    if (sql.startsWith('INSERT INTO site_settings') || sql.startsWith('UPDATE site_settings')) {
      return [{ affectedRows: 1 }, []];
    }

    // Payment methods & idempotency
    if (sql.includes('FROM payment_methods WHERE code = ?')) {
      const pm = state.payment_methods.find((m) => m.code === params[0]);
      return [pm ? [pm] : [], []];
    }
    if (sql.includes('FROM orders WHERE idempotency_key = ?')) {
      return [[], []];
    }

    // Products
    if (sql.includes('FROM products WHERE id = ? LIMIT 1')) {
      const p = state.products.find((pr) => pr.id === params[0]);
      return [p ? [{ ...p }] : [], []];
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

    // Orders & Order Items
    if (sql.startsWith('INSERT INTO orders')) {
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

    if (sql.includes('FROM orders o LEFT JOIN payments p ON o.id = p.order_id WHERE o.id = ? OR o.order_number = ? LIMIT 1')) {
      const ord = state.orders.find((o) => o.id === params[0] || o.order_number === params[1]);
      if (!ord) return [[], []];
      const pay = state.payments.find((p) => p.order_id === ord.id);
      return [
        [
          {
            ...ord,
            payment_id: pay?.id || ord.payment_id || null,
            payment_record_status: pay?.status || 'PENDING',
            has_proof: 0,
          },
        ],
        [],
      ];
    }

    if (sql.startsWith('SELECT * FROM order_items WHERE order_id = ?')) {
      return [state.order_items.filter((i) => i.order_id === params[0]), []];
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
      return [{ affectedRows: 0 }, []];
    }

    throw new Error(`Unhandled SQL in shippingFeeTest mock pool: ${sql}`);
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
  setDbPoolForTests(createShippingMockPool(state));

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', domainRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const { accessSecret } = requireJwtConfig();
  const customerToken = jwt.sign(
    { userId: 'usr_cust_1', email: 'cust1@example.com', roles: ['customer'] },
    accessSecret,
    { expiresIn: '15m' }
  );
  const adminToken = jwt.sign(
    { userId: 'usr_admin_1', email: 'admin@example.com', roles: ['admin'] },
    accessSecret,
    { expiresIn: '15m' }
  );

  try {
    // ---------------------------------------------------------
    // 1. Public list returns ONLY active areas (no hardcoded fee; Remote Island hidden)
    // ---------------------------------------------------------
    let res = await fetch(`${baseUrl}/api/delivery-areas`);
    assert.strictEqual(res.status, 200);
    let body = await res.json();
    assert.strictEqual(body.data.length, 2, 'Public list must exclude inactive delivery areas');
    assert.deepStrictEqual(
      body.data.map((a: any) => ({ id: a.id, shipping_charge: a.shipping_charge })),
      [
        { id: 'area-dhaka', shipping_charge: 80 },
        { id: 'area-outside', shipping_charge: 150 },
      ]
    );

    // Admin with includeDisabled=1 sees all 3 areas
    res = await fetch(`${baseUrl}/api/delivery-areas?includeDisabled=1`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.length, 3);
    console.log('✔ 1. Public API returns only active delivery areas; Admin sees active + disabled areas');

    // ---------------------------------------------------------
    // 2. Dhaka area fee (৳80) even when subtotal >= 2000 (no default Free Shipping!)
    // ---------------------------------------------------------
    res = await fetch(`${baseUrl}/api/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delivery_area_id: 'area-dhaka',
        items: [{ product_id: 'prod-router', quantity: 1 }], // ৳5000 >= legacy 2000 threshold
      }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.shipping_fee, 80, 'Dhaka fee must be 80, NOT free by default even at ৳5000');
    assert.strictEqual(body.data.is_free_shipping, false);
    assert.strictEqual(body.data.free_shipping_reason, null);

    // Place order for Dhaka
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-router', quantity: 1 }],
        delivery_area_id: 'area-dhaka',
        shipping_name: 'Customer One',
        shipping_email: 'cust1@example.com',
        shipping_phone: '01711111111',
        shipping_address: 'House 10, Road 5, Dhanmondi',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1205',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 201);
    const dhakaOrderBody = await res.json();
    const dhakaOrderId = dhakaOrderBody.data.order.id;
    assert.strictEqual(dhakaOrderBody.data.order.subtotal, 5000);
    assert.strictEqual(dhakaOrderBody.data.order.delivery_fee, 80);
    assert.strictEqual(dhakaOrderBody.data.order.shipping_area, 'Inside Dhaka');
    assert.strictEqual(dhakaOrderBody.data.order.delivery_area_id, 'area-dhaka');
    assert.strictEqual(dhakaOrderBody.data.order.total, 5080);
    console.log('✔ 2. Dhaka area applies exact ৳80 fee and grand total ৳5,080 (no default Free Shipping)');

    // ---------------------------------------------------------
    // 3. Outside Dhaka area fee (৳150) & switching areas updates fee immediately
    // ---------------------------------------------------------
    res = await fetch(`${baseUrl}/api/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delivery_area_id: 'area-outside',
        items: [{ product_id: 'prod-cable', quantity: 2 }],
      }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.shipping_fee, 150);
    assert.strictEqual(body.data.is_free_shipping, false);

    // Switch back to Dhaka for the same items -> ৳80 immediately
    res = await fetch(`${baseUrl}/api/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delivery_area_id: 'area-dhaka',
        items: [{ product_id: 'prod-cable', quantity: 2 }],
      }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.shipping_fee, 80);

    // Order with Outside Dhaka pays ৳150
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-cable', quantity: 2 }], // discount price 350 * 2 = 700
        delivery_area_id: 'area-outside',
        shipping_name: 'Customer One',
        shipping_phone: '01711111111',
        shipping_address: 'Station Road, Bogura',
        shipping_city: 'Bogura',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 201);
    const outsideOrderBody = await res.json();
    assert.strictEqual(outsideOrderBody.data.order.subtotal, 700);
    assert.strictEqual(outsideOrderBody.data.order.delivery_fee, 150);
    assert.strictEqual(outsideOrderBody.data.order.total, 850);
    console.log('✔ 3. Switching areas immediately updates shipping fee & Outside Dhaka order pays exact ৳150');

    // ---------------------------------------------------------
    // 4. Admin updates Dhaka shipping fee (80 -> 110); new checkout uses 110, existing order retains 80
    // ---------------------------------------------------------
    res = await fetch(`${baseUrl}/api/delivery-areas/area-dhaka`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ shipping_charge: 110 }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.shipping_charge, 110);

    // Quote reflects 110
    res = await fetch(`${baseUrl}/api/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delivery_area_id: 'area-dhaka', subtotal: 700 }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.shipping_fee, 110);

    // New Dhaka order pays 110
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-cable', quantity: 1 }], // 350
        delivery_area_id: 'area-dhaka',
        shipping_name: 'Customer One',
        shipping_phone: '01711111111',
        shipping_address: 'Mirpur 10',
        shipping_city: 'Dhaka',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 201);
    const newDhakaOrder = await res.json();
    assert.strictEqual(newDhakaOrder.data.order.delivery_fee, 110);
    assert.strictEqual(newDhakaOrder.data.order.total, 460);

    // Existing Dhaka order STILL retains original ৳80 shipping fee
    res = await fetch(`${baseUrl}/api/orders/${dhakaOrderId}`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.strictEqual(res.status, 200);
    const persistedOldOrder = await res.json();
    assert.strictEqual(persistedOldOrder.data.delivery_fee, 80, 'Existing order must retain original ৳80 fee');
    assert.strictEqual(persistedOldOrder.data.total, 5080, 'Existing order must retain original ৳5080 total');
    console.log('✔ 4. Admin update applies to new orders (৳110) while existing orders preserve original fee (৳80)');

    // ---------------------------------------------------------
    // 5. Frontend manipulated shipping_fee / delivery_fee / grand_total / amount
    // ---------------------------------------------------------
    // 5a. Manipulated shipping_fee/delivery_fee/grand_total ignored; server calculates 110 + 350 = 460
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-cable', quantity: 1 }],
        delivery_area_id: 'area-dhaka',
        shipping_fee: 0,
        delivery_fee: 0,
        grand_total: 10,
        total: 10,
        shipping_name: 'Customer One',
        shipping_phone: '01711111111',
        shipping_address: 'Mirpur 10',
        shipping_city: 'Dhaka',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 201);
    const spoofedBody = await res.json();
    assert.strictEqual(spoofedBody.data.order.delivery_fee, 110);
    assert.strictEqual(spoofedBody.data.order.total, 460);

    // 5b. Manipulated amount rejected with 400 INVALID_PAYMENT_AMOUNT
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-cable', quantity: 1 }],
        delivery_area_id: 'area-dhaka',
        amount: 350, // customer tried paying without shipping fee
        shipping_name: 'Customer One',
        shipping_phone: '01711111111',
        shipping_address: 'Mirpur 10',
        shipping_city: 'Dhaka',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 400);
    body = await res.json();
    assert.strictEqual(body.error.code, 'INVALID_PAYMENT_AMOUNT');
    console.log('✔ 5. Server rejects manipulated payment amounts and overrides spoofed shipping_fee/total');

    // ---------------------------------------------------------
    // 6. Disabled / inactive & deleted delivery areas rejected
    // ---------------------------------------------------------
    // Disable Outside Dhaka via PATCH
    res = await fetch(`${baseUrl}/api/delivery-areas/area-outside`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ active: false }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.active, false);

    // Public GET by ID returns 404 when inactive
    res = await fetch(`${baseUrl}/api/delivery-areas/area-outside`);
    assert.strictEqual(res.status, 404);

    // Shipping quote rejects inactive area
    res = await fetch(`${baseUrl}/api/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delivery_area_id: 'area-outside', subtotal: 500 }),
    });
    assert.strictEqual(res.status, 400);
    body = await res.json();
    assert.strictEqual(body.error.code, 'INVALID_DELIVERY_AREA');

    // Order creation rejects inactive area
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-cable', quantity: 1 }],
        delivery_area_id: 'area-outside',
        shipping_name: 'Customer One',
        shipping_phone: '01711111111',
        shipping_address: 'Station Road',
        shipping_city: 'Bogura',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 400);
    body = await res.json();
    assert.strictEqual(body.error.code, 'INVALID_DELIVERY_AREA');
    console.log('✔ 6. Inactive delivery areas are hidden publicly and rejected by shipping calculator & checkout');

    // ---------------------------------------------------------
    // 7. Explicit Free Shipping (0) & Deleting Area Preserves Historical Order Fee
    // ---------------------------------------------------------
    // Admin creates an explicit ৳0 Free Shipping zone
    res = await fetch(`${baseUrl}/api/delivery-areas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Store Pickup Zone',
        shipping_charge: 0,
        estimated_days: 'Same Day',
        active: true,
      }),
    });
    assert.strictEqual(res.status, 201);
    const createdPickup = await res.json();
    const pickupId = createdPickup.data.id;
    assert.strictEqual(createdPickup.data.shipping_charge, 0);

    // Duplicate name rejected with 409
    res = await fetch(`${baseUrl}/api/delivery-areas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Store Pickup Zone',
        shipping_charge: 20,
        active: true,
      }),
    });
    assert.strictEqual(res.status, 409);

    // Explicit 0 zone returns is_free_shipping: true with reason AREA_FREE_SHIPPING
    res = await fetch(`${baseUrl}/api/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delivery_area_id: pickupId, subtotal: 500 }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.shipping_fee, 0);
    assert.strictEqual(body.data.is_free_shipping, true);
    assert.strictEqual(body.data.free_shipping_reason, 'AREA_FREE_SHIPPING');

    // Admin deletes Inside Dhaka; earlier Dhaka order STILL preserves shipping_area & delivery_fee: 80
    res = await fetch(`${baseUrl}/api/delivery-areas/area-dhaka`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(res.status, 200);

    res = await fetch(`${baseUrl}/api/orders/${dhakaOrderId}`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.strictEqual(res.status, 200);
    const afterDeleteOrder = await res.json();
    assert.strictEqual(afterDeleteOrder.data.delivery_fee, 80);
    assert.strictEqual(afterDeleteOrder.data.shipping_area, 'Inside Dhaka');
    assert.strictEqual(afterDeleteOrder.data.delivery_area_id, null);
    console.log('✔ 7. Explicit ৳0 shipping works when Admin sets 0, and deleting an area preserves order history');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    setDbPoolForTests(null);
  }
}

runTests().catch((err) => {
  console.error('SHIPPING FEE TEST FAILED:', err);
  process.exit(1);
});
