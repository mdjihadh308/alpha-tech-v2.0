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

console.log('Running Alpha Tech Inventory Visibility & RBAC Security Suite...');

interface DbState {
  users: any[];
  categories: any[];
  products: any[];
  inventory: any[];
  delivery_areas: any[];
  site_settings: Record<string, any>;
  payment_methods: any[];
  carts: any[];
  cart_items: any[];
  wishlists: any[];
  wishlist_items: any[];
  orders: any[];
  order_items: any[];
  payments: any[];
  payment_transactions: any[];
  payment_audit_logs: any[];
}

function createInitialState(): DbState {
  return {
    users: [
      { id: 'usr_cust_1', name: 'Customer One', email: 'cust@example.com', phone: '01711111111', status: 'active', role_names: 'customer' },
      { id: 'usr_mgr_1', name: 'Manager One', email: 'mgr@example.com', phone: '01722222222', status: 'active', role_names: 'manager' },
      { id: 'usr_admin_1', name: 'Admin One', email: 'admin@example.com', phone: '01733333333', status: 'active', role_names: 'admin' },
    ],
    categories: [{ id: 'cat-1', name: 'GPUs', slug: 'gpus', enabled: 1 }],
    products: [
      {
        id: 'prod-in-stock',
        name: 'RTX 4070 Super',
        sku: 'RTX-4070S',
        slug: 'rtx-4070-super',
        category_id: 'cat-1',
        price: 85000,
        discount_price: null,
        primary_image_url: 'https://example.com/4070.jpg',
        status: 'Active',
        enabled: 1,
      },
      {
        id: 'prod-reserved-out',
        name: 'RTX 4090 OC',
        sku: 'RTX-4090',
        slug: 'rtx-4090-oc',
        category_id: 'cat-1',
        price: 250000,
        discount_price: null,
        primary_image_url: 'https://example.com/4090.jpg',
        status: 'Active',
        enabled: 1,
      },
      {
        id: 'prod-zero-stock',
        name: 'Mechanical Keycap Set',
        sku: 'KEYCAP-1',
        slug: 'mechanical-keycap-set',
        category_id: 'cat-1',
        price: 1500,
        discount_price: null,
        primary_image_url: 'https://example.com/keycap.jpg',
        status: 'Out of Stock',
        enabled: 1,
      },
    ],
    inventory: [
      { id: 'inv-1', product_id: 'prod-in-stock', stock_qty: 7, reserved_qty: 2, low_stock_threshold: 5 }, // avail = 5 (low stock)
      { id: 'inv-2', product_id: 'prod-reserved-out', stock_qty: 3, reserved_qty: 3, low_stock_threshold: 2 }, // avail = 0 (out of stock due to reservations)
      { id: 'inv-3', product_id: 'prod-zero-stock', stock_qty: 0, reserved_qty: 0, low_stock_threshold: 5 }, // avail = 0
    ],
    delivery_areas: [
      { id: 'area-dhaka', name: 'Inside Dhaka', shipping_charge: 80, active: 1 },
    ],
    site_settings: { global: { siteName: 'Alpha Tech', free_delivery_min_amount: 0 } },
    payment_methods: SEED_PAYMENT_METHODS.map((m) => ({
      code: m.code,
      name: m.name,
      enabled: m.enabled ? 1 : 0,
      mode: m.mode,
      account_details_json: JSON.stringify(m.accountDetails),
      display_order: m.displayOrder,
    })),
    carts: [{ id: 'cart-1', user_id: 'usr_cust_1' }],
    cart_items: [{ id: 'ci-1', cart_id: 'cart-1', product_id: 'prod-in-stock', quantity: 2 }],
    wishlists: [{ id: 'wish-1', user_id: 'usr_cust_1' }],
    wishlist_items: [{ id: 'wi-1', wishlist_id: 'wish-1', product_id: 'prod-in-stock' }],
    orders: [],
    order_items: [],
    payments: [],
    payment_transactions: [],
    payment_audit_logs: [],
  };
}

function createMockPool(state: DbState): Pool {
  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('SELECT 1')) return [[{ ping: 1 }], []];

    if (sql.includes('FROM users u LEFT JOIN user_roles')) {
      const matched = state.users.filter((u) => u.id === params[0]);
      return [matched, []];
    }

    if (sql.startsWith('SELECT COUNT(id) AS total_orders FROM orders')) {
      return [[{ total_orders: state.orders.length }], []];
    }
    if (sql.startsWith('SELECT COALESCE(SUM(total), 0) AS total_sales')) {
      return [[{ total_sales: 0, total_orders: state.orders.length }], []];
    }
    if (sql.startsWith('SELECT COUNT(id) AS total_products FROM products')) {
      return [[{ total_products: state.products.length }], []];
    }
    if (sql.startsWith('SELECT COUNT(id) AS total_customers FROM users')) {
      return [[{ total_customers: state.users.length }], []];
    }
    if (sql.startsWith('SELECT DATE(created_at) AS order_date')) {
      return [[], []];
    }
    if (sql.includes('FROM inventory i JOIN products p ON i.product_id = p.id WHERE GREATEST')) {
      const rows = state.inventory
        .map((inv) => {
          const p = state.products.find((pr) => pr.id === inv.product_id);
          const avail = Math.max(0, inv.stock_qty - inv.reserved_qty);
          return p && avail <= inv.low_stock_threshold
            ? {
                id: p.id,
                name: p.name,
                sku: p.sku,
                price: p.price,
                primary_image_url: p.primary_image_url,
                stock_qty: inv.stock_qty,
                reserved_qty: inv.reserved_qty,
                available_qty: avail,
                low_stock_threshold: inv.low_stock_threshold,
              }
            : null;
        })
        .filter(Boolean);
      return [rows, []];
    }

    if (sql.includes('FROM products p LEFT JOIN categories c') && !sql.includes('WHERE p.id = ?')) {
      if (sql.startsWith('SELECT COUNT(*) AS total')) {
        return [[{ total: state.products.length }], []];
      }
      const rows = state.products.map((p) => {
        const inv = state.inventory.find((i) => i.product_id === p.id);
        const cat = state.categories.find((c) => c.id === p.category_id);
        return {
          ...p,
          category_name: cat?.name || null,
          subcategory_name: null,
          brand_name: 'Alpha',
          stock_qty: inv?.stock_qty ?? 0,
          reserved_qty: inv?.reserved_qty ?? 0,
          low_stock_threshold: inv?.low_stock_threshold ?? 5,
        };
      });
      return [rows, []];
    }

    if (sql.includes('FROM products p LEFT JOIN categories c') && sql.includes('WHERE p.id = ? OR p.slug = ?')) {
      const idOrSlug = params[0];
      const p = state.products.find((pr) => pr.id === idOrSlug || pr.slug === idOrSlug);
      if (!p) return [[], []];
      const inv = state.inventory.find((i) => i.product_id === p.id);
      const cat = state.categories.find((c) => c.id === p.category_id);
      return [[{
        ...p,
        category_name: cat?.name || null,
        subcategory_name: null,
        brand_name: 'Alpha',
        stock_qty: inv?.stock_qty ?? 0,
        reserved_qty: inv?.reserved_qty ?? 0,
        low_stock_threshold: inv?.low_stock_threshold ?? 5,
      }], []];
    }

    if (sql.includes('FROM product_images')) {
      return [[], []];
    }

    if (sql.includes('FROM inventory i JOIN products p ON i.product_id = p.id') && !sql.includes('LIMIT 5')) {
      const rows = state.inventory.map((inv) => {
        const p = state.products.find((pr) => pr.id === inv.product_id) || {};
        const avail = Math.max(0, inv.stock_qty - inv.reserved_qty);
        return {
          ...inv,
          available_qty: avail,
          is_low_stock: avail <= inv.low_stock_threshold ? 1 : 0,
          product_name: p.name,
          product_sku: p.sku,
          price: p.price,
          product_status: p.status,
          primary_image_url: p.primary_image_url,
        };
      });
      return [rows, []];
    }

    if (sql.startsWith('SELECT id FROM products WHERE id = ? LIMIT 1')) {
      const p = state.products.find((pr) => pr.id === params[0]);
      return [p ? [{ id: p.id }] : [], []];
    }

    if (sql.startsWith('INSERT INTO inventory')) {
      const [, productId, stockQty, fourth, fifth] = params;
      const existing = state.inventory.find((i) => i.product_id === productId);
      const hasReserved = sql.includes('reserved_qty');
      const reservedQty = hasReserved ? Number(fourth) : (existing?.reserved_qty ?? 0);
      const threshold = hasReserved ? Number(fifth) : Number(fourth);
      if (existing) {
        existing.stock_qty = Number(stockQty);
        existing.reserved_qty = reservedQty;
        existing.low_stock_threshold = threshold;
      } else {
        state.inventory.push({
          id: params[0],
          product_id: productId,
          stock_qty: Number(stockQty),
          reserved_qty: reservedQty,
          low_stock_threshold: threshold,
        });
      }
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('SELECT product_id, stock_qty')) {
      const inv = state.inventory.find((i) => i.product_id === params[0]);
      if (!inv) return [[], []];
      return [[{
        product_id: inv.product_id,
        stock_qty: inv.stock_qty,
        reserved_qty: inv.reserved_qty,
        available_qty: Math.max(0, inv.stock_qty - inv.reserved_qty),
        low_stock_threshold: inv.low_stock_threshold,
      }], []];
    }

    if (sql.includes('FROM cart_items ci JOIN carts c')) {
      const cart = state.carts.find((c) => c.user_id === params[0]);
      if (!cart) return [[], []];
      const rows = state.cart_items
        .filter((ci) => ci.cart_id === cart.id)
        .map((ci) => {
          const p = state.products.find((pr) => pr.id === ci.product_id);
          if (!p || !p.enabled) return null;
          const inv = state.inventory.find((i) => i.product_id === p.id);
          return {
            product_id: ci.product_id,
            quantity: ci.quantity,
            name: p.name,
            sku: p.sku,
            slug: p.slug,
            price: p.price,
            discount_price: p.discount_price,
            primary_image_url: p.primary_image_url,
            status: p.status,
            enabled: p.enabled,
            available_qty: Math.max(0, (inv?.stock_qty ?? 0) - (inv?.reserved_qty ?? 0)),
          };
        })
        .filter(Boolean);
      return [rows, []];
    }

    if (sql.includes('FROM wishlist_items wi JOIN wishlists w')) {
      const wish = state.wishlists.find((w) => w.user_id === params[0]);
      if (!wish) return [[], []];
      const rows = state.wishlist_items
        .filter((wi) => wi.wishlist_id === wish.id)
        .map((wi) => {
          const p = state.products.find((pr) => pr.id === wi.product_id);
          if (!p) return null;
          const inv = state.inventory.find((i) => i.product_id === p.id);
          return {
            product_id: wi.product_id,
            ...p,
            stock_qty: inv?.stock_qty ?? 0,
            reserved_qty: inv?.reserved_qty ?? 0,
          };
        })
        .filter(Boolean);
      return [rows, []];
    }

    if (sql.includes('FROM payment_methods WHERE code = ?')) {
      const m = state.payment_methods.find((pm) => pm.code === params[0]);
      return [m ? [m] : [], []];
    }

    if (sql.includes('FROM products p LEFT JOIN inventory i ON p.id = i.product_id LEFT JOIN categories c')) {
      const p = state.products.find((pr) => pr.id === params[0]);
      if (!p) return [[], []];
      const inv = state.inventory.find((i) => i.product_id === p.id);
      return [[{
        ...p,
        stock_qty: inv?.stock_qty ?? 0,
        reserved_qty: inv?.reserved_qty ?? 0,
        category_name: 'GPUs',
      }], []];
    }

    if (sql.startsWith('SELECT id, name, shipping_charge, active FROM delivery_areas WHERE id = ?')) {
      const a = state.delivery_areas.find((d) => d.id === params[0]);
      return [a ? [a] : [], []];
    }

    if (sql.startsWith("SELECT config_json FROM site_settings WHERE setting_key = 'global'")) {
      return [[{ config_json: JSON.stringify(state.site_settings.global) }], []];
    }

    if (sql.startsWith('INSERT INTO orders')) {
      state.orders.push({ id: params[0], order_number: params[1] });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO order_items')) {
      state.order_items.push({ id: params[0], order_id: params[1], product_id: params[2], quantity: params[9] });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE inventory SET stock_qty = stock_qty - ?')) {
      const qty = Number(params[0]);
      const inv = state.inventory.find((i) => i.product_id === params[1]);
      if (!inv || inv.stock_qty < qty || inv.stock_qty - inv.reserved_qty < qty) {
        return [{ affectedRows: 0 }, []];
      }
      inv.stock_qty -= qty;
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
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO payments')) {
      state.payments.push({ id: params[0], order_id: params[1] });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO payment_transactions') || sql.startsWith('INSERT INTO payment_audit_logs')) {
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE ci FROM cart_items ci')) {
      return [{ affectedRows: 1 }, []];
    }

    throw new Error(`Unhandled SQL in inventoryVisibilityTest: ${sql}`);
  }

  const fakeConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    execute: (async (sql: string, params?: any[]) => runSql(sql, params || [])) as any,
    query: (async (sql: string, params?: any[]) => runSql(sql, params || [])) as any,
  } as unknown as PoolConnection;

  return {
    execute: async (sql: string, params?: any[]) => runSql(sql, params || []) as any,
    query: async (sql: string, params?: any[]) => runSql(sql, params || []) as any,
    getConnection: async () => fakeConn as PoolConnection,
  } as unknown as Pool;
}

const FORBIDDEN_PUBLIC_STOCK_KEYS = [
  'stock',
  'stock_qty',
  'reserved_qty',
  'available_qty',
  'low_stock_threshold',
  'is_low_stock',
];

function assertNoStockCountFields(obj: Record<string, any>, contextLabel: string) {
  for (const key of FORBIDDEN_PUBLIC_STOCK_KEYS) {
    assert.strictEqual(
      key in obj && obj[key] !== undefined,
      false,
      `${contextLabel} exposed forbidden inventory field "${key}": ${JSON.stringify(obj)}`
    );
  }
}

async function runTests() {
  const state = createInitialState();
  setDbPoolForTests(createMockPool(state));

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', domainRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const { accessSecret } = requireJwtConfig();
  const sign = (userId: string, email: string, roles: string[]) =>
    jwt.sign({ userId, email, roles }, accessSecret, { expiresIn: '15m' });

  const customerToken = sign('usr_cust_1', 'cust@example.com', ['customer']);
  const managerToken = sign('usr_mgr_1', 'mgr@example.com', ['manager']);
  const adminToken = sign('usr_admin_1', 'admin@example.com', ['admin']);

  try {
    // 1. Guest / Unauthenticated public product list & detail strip all exact numbers
    let res = await fetch(`${baseUrl}/api/products`);
    assert.strictEqual(res.status, 200);
    let body = await res.json();
    assert.strictEqual(body.data.length, 3);
    for (const p of body.data) {
      assertNoStockCountFields(p, 'Guest GET /api/products');
      assert.strictEqual(typeof p.in_stock, 'boolean');
    }
    const pubInStock = body.data.find((p: any) => p.id === 'prod-in-stock');
    const pubReservedOut = body.data.find((p: any) => p.id === 'prod-reserved-out');
    const pubZero = body.data.find((p: any) => p.id === 'prod-zero-stock');
    assert.strictEqual(pubInStock.in_stock, true);
    assert.strictEqual(pubInStock.status, 'Active');
    assert.strictEqual(pubReservedOut.in_stock, false, 'Reserved === stock_qty must appear Out of Stock publicly');
    assert.strictEqual(pubReservedOut.status, 'Out of Stock');
    assert.strictEqual(pubZero.in_stock, false);

    res = await fetch(`${baseUrl}/api/products/prod-in-stock`);
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assertNoStockCountFields(body.data, 'Guest GET /api/products/:id');
    assert.strictEqual(body.data.in_stock, true);

    // Verify frontend mapper handles public DTO cleanly (never defaults omitted stock to 0)
    const mappedPublicInStock = mapProduct(body.data);
    assert.strictEqual(mappedPublicInStock.stock, undefined);
    assert.strictEqual(mappedPublicInStock.inStock, true);
    assert.strictEqual(mappedPublicInStock.status, 'Active');

    const mappedPublicOut = mapProduct(pubReservedOut);
    assert.strictEqual(mappedPublicOut.stock, undefined);
    assert.strictEqual(mappedPublicOut.inStock, false);
    console.log('✔ 1. Guest product endpoints & frontend mapper expose only binary In Stock / Out of Stock');

    // 2. Customer role receives public DTO on products, product detail, cart, wishlist
    for (const endpoint of ['/api/products', '/api/products/prod-in-stock', '/api/cart', '/api/wishlist']) {
      res = await fetch(`${baseUrl}${endpoint}`, {
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      assert.strictEqual(res.status, 200);
      body = await res.json();
      const items = Array.isArray(body.data) ? body.data : [body.data];
      assert.ok(items.length > 0);
      for (const item of items) {
        assertNoStockCountFields(item, `Customer GET ${endpoint}`);
        assert.strictEqual(typeof item.in_stock, 'boolean');
      }
    }
    console.log('✔ 2. Customer JWT receives zero numeric inventory counts across products, cart, and wishlist');

    // 3. RBAC enforcement on admin/staff inventory endpoints
    res = await fetch(`${baseUrl}/api/inventory`);
    assert.strictEqual(res.status, 401, 'Guest must get 401 on GET /api/inventory');

    res = await fetch(`${baseUrl}/api/inventory`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.strictEqual(res.status, 403, 'Customer must get 403 on GET /api/inventory');

    res = await fetch(`${baseUrl}/api/inventory/prod-in-stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ stock_qty: 99 }),
    });
    assert.strictEqual(res.status, 403, 'Customer must get 403 on PATCH /api/inventory/:productId');

    res = await fetch(`${baseUrl}/api/dashboard/stats`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.strictEqual(res.status, 403, 'Customer must get 403 on GET /api/dashboard/stats');
    console.log('✔ 3. RBAC blocks guests (401) and customers (403) from inventory & dashboard endpoints');

    // 4. Manager & Admin receive full exact inventory DTOs across products, inventory & dashboard
    for (const [label, tok] of [['Manager', managerToken], ['Admin', adminToken]] as const) {
      res = await fetch(`${baseUrl}/api/products/prod-in-stock`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      assert.strictEqual(res.status, 200);
      body = await res.json();
      assert.strictEqual(body.data.stock_qty, 7, `${label} should see stock_qty`);
      assert.strictEqual(body.data.reserved_qty, 2, `${label} should see reserved_qty`);
      assert.strictEqual(body.data.available_qty, 5, `${label} should see available_qty`);
      assert.strictEqual(body.data.low_stock_threshold, 5, `${label} should see low_stock_threshold`);
      assert.strictEqual(body.data.is_low_stock, true);

      res = await fetch(`${baseUrl}/api/inventory`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      assert.strictEqual(res.status, 200);
      body = await res.json();
      const invRow = body.data.find((i: any) => i.product_id === 'prod-in-stock');
      assert.strictEqual(invRow.stock_qty, 7);
      assert.strictEqual(invRow.reserved_qty, 2);
      assert.strictEqual(invRow.available_qty, 5);
    }
    console.log('✔ 4. Manager and Admin roles receive exact stock_qty, reserved_qty, available_qty & low-stock indicators');

    // 5. Admin inventory update modifies stock & flips public in_stock status dynamically
    res = await fetch(`${baseUrl}/api/inventory/prod-in-stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ stock_qty: 6, reserved_qty: 2, low_stock_threshold: 3 }),
    });
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assert.strictEqual(body.data.stock_qty, 6);
    assert.strictEqual(body.data.reserved_qty, 2);
    assert.strictEqual(body.data.available_qty, 4);

    // 6. Checkout validation rejects excessive qty WITHOUT leaking exact stock numbers
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-in-stock', quantity: 5 }], // available = 4
        delivery_area_id: 'area-dhaka',
        shipping_name: 'Test Buyer',
        shipping_phone: '01712345678',
        shipping_address: 'House 10, Road 5',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1212',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 400);
    body = await res.json();
    assert.strictEqual(body.error?.code, 'INSUFFICIENT_STOCK');
    assert.ok(
      !/Available:\s*\d+/i.test(body.error?.message || ''),
      `Checkout error message leaked exact stock count: ${body.error?.message}`
    );

    // Valid checkout for remaining 4 units succeeds and turns public visibility to Out of Stock
    res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        items: [{ product_id: 'prod-in-stock', quantity: 4 }],
        delivery_area_id: 'area-dhaka',
        shipping_name: 'Test Buyer',
        shipping_phone: '01712345678',
        shipping_address: 'House 10, Road 5',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1212',
        payment_method: 'COD',
      }),
    });
    assert.strictEqual(res.status, 201);

    // Public caller now sees in_stock: false (stock=2, reserved=2 -> avail=0), still zero stock counts
    res = await fetch(`${baseUrl}/api/products/prod-in-stock`);
    assert.strictEqual(res.status, 200);
    body = await res.json();
    assertNoStockCountFields(body.data, 'Post-checkout guest GET /api/products/:id');
    assert.strictEqual(body.data.in_stock, false);
    assert.strictEqual(body.data.status, 'Out of Stock');
    console.log('✔ 5. Stock updates, checkout validation (no count leak), atomic deduction, and live status flip passed');

    console.log('\nALL INVENTORY VISIBILITY & RBAC SECURITY TESTS PASSED');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
