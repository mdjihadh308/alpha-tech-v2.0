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

console.log('Running Alpha Tech Payment Management System Automated Test Suite...');

interface DbState {
  users: any[];
  roles: { id: string; name: string }[];
  user_roles: { user_id: string; role_id: string }[];
  categories: any[];
  products: any[];
  inventory: any[];
  delivery_areas: any[];
  coupons: any[];
  site_settings: Record<string, any>;
  payment_methods: any[];
  orders: any[];
  order_items: any[];
  payments: any[];
  payment_transactions: any[];
  payment_refunds: any[];
  payment_webhooks: any[];
  payment_audit_logs: any[];
  cart_items: { user_id: string; product_id: string; quantity: number }[];
}

function createInitialState(): DbState {
  return {
    users: [
      { id: 'usr_cust_a', name: 'Customer A', email: 'cust.a@example.com', phone: '01710000001', status: 'active' },
      { id: 'usr_cust_b', name: 'Customer B', email: 'cust.b@example.com', phone: '01710000002', status: 'active' },
      { id: 'usr_admin_1', name: 'Admin User', email: 'admin@example.com', phone: '01710000099', status: 'active' },
    ],
    roles: [
      { id: 'role-customer', name: 'customer' },
      { id: 'role-admin', name: 'admin' },
    ],
    user_roles: [
      { user_id: 'usr_cust_a', role_id: 'role-customer' },
      { user_id: 'usr_cust_b', role_id: 'role-customer' },
      { user_id: 'usr_admin_1', role_id: 'role-admin' },
    ],
    categories: [{ id: 'cat-gpu', name: 'Graphics Cards', slug: 'gpu', enabled: 1 }],
    products: [
      {
        id: 'prod-1',
        name: 'Alpha Gaming Mouse',
        name_bn: null,
        sku: 'MOUSE-01',
        category_id: 'cat-gpu',
        price: 2500,
        discount_price: 2000,
        primary_image_url: 'https://example.com/mouse.jpg',
        status: 'Active',
        enabled: 1,
      },
    ],
    inventory: [{ id: 'inv-1', product_id: 'prod-1', stock_qty: 20, reserved_qty: 0, low_stock_threshold: 5 }],
    delivery_areas: [{ id: 'area-dhaka', name: 'Dhaka Metro', shipping_charge: 60, active: 1 }],
    coupons: [],
    site_settings: { global: { siteName: 'Alpha Tech', free_delivery_min_amount: 0 } },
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
      updated_by: null,
      updated_at: new Date().toISOString(),
    })),
    orders: [],
    order_items: [],
    payments: [],
    payment_transactions: [],
    payment_refunds: [],
    payment_webhooks: [],
    payment_audit_logs: [],
    cart_items: [{ user_id: 'usr_cust_a', product_id: 'prod-1', quantity: 1 }],
  };
}

function createPaymentMockPool(
  stateRef: { current: DbState },
  faultRef: { throwOnTxInsert?: boolean }
): Pool {
  let txChain: Promise<void> = Promise.resolve();

  function joinPaymentRow(p: any) {
    const state = stateRef.current;
    const ord = state.orders.find((o) => o.id === p.order_id) || {};
    return {
      ...p,
      order_number: ord.order_number,
      order_status: ord.status,
      order_total: ord.total,
      order_user_id: ord.user_id ?? null,
      shipping_name: ord.shipping_name,
      shipping_email: ord.shipping_email,
      shipping_phone: ord.shipping_phone,
      guest_name: ord.guest_name,
      guest_email: ord.guest_email,
      guest_phone: ord.guest_phone,
    };
  }

  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    const state = stateRef.current;

    if (sql.startsWith('SELECT 1')) return [[{ ping: 1 }], []];

    // Users & Roles
    if (sql.includes('FROM users u LEFT JOIN user_roles')) {
      const matched = sql.includes('WHERE u.id = ?') ? state.users.filter((u) => u.id === params[0]) : state.users;
      return [
        matched.map((u) => ({
          ...u,
          role_names: state.user_roles
            .filter((ur) => ur.user_id === u.id)
            .map((ur) => state.roles.find((r) => r.id === ur.role_id)?.name)
            .filter(Boolean)
            .join(','),
        })),
        [],
      ];
    }

    // Payment Methods
    if (sql.includes('FROM payment_methods WHERE code = ?')) {
      const m = state.payment_methods.find((r) => r.code === params[0]);
      return [m ? [m] : [], []];
    }
    if (sql.includes('FROM payment_methods')) {
      const enabledOnly = sql.includes('WHERE enabled = 1');
      const list = state.payment_methods
        .filter((m) => (!enabledOnly ? true : Boolean(m.enabled)))
        .sort((a, b) => a.display_order - b.display_order);
      return [list, []];
    }
    if (sql.startsWith('UPDATE payment_methods SET ')) {
      const code = params[params.length - 1];
      const idx = state.payment_methods.findIndex((m) => m.code === code);
      if (idx === -1) return [{ affectedRows: 0 }, []];
      state.payment_methods[idx] = {
        ...state.payment_methods[idx],
        enabled: params[0],
        name: params[1],
        name_bn: params[2],
        description: params[3],
        instructions: params[4],
        account_details_json: params[5],
        display_order: params[6],
        updated_by: params[7],
        updated_at: new Date().toISOString(),
      };
      return [{ affectedRows: 1 }, []];
    }

    // Products & Inventory & Delivery & Settings
    if (sql.includes('FROM products p') && sql.includes('WHERE p.id = ? FOR UPDATE')) {
      const p = state.products.find((row) => row.id === params[0]);
      if (!p) return [[], []];
      const inv = state.inventory.find((i) => i.product_id === p.id);
      const cat = state.categories.find((c) => c.id === p.category_id);
      return [[{ ...p, stock_qty: inv?.stock_qty ?? 0, reserved_qty: inv?.reserved_qty ?? 0, category_name: cat?.name || null }], []];
    }
    if (sql.startsWith('UPDATE inventory SET stock_qty = stock_qty - ?')) {
      const [qty, prodId] = params;
      const inv = state.inventory.find((i) => i.product_id === prodId);
      if (!inv || inv.stock_qty < qty) return [{ affectedRows: 0 }, []];
      inv.stock_qty -= qty;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('FROM delivery_areas WHERE id = ? LIMIT 1')) {
      const area = state.delivery_areas.find((d) => d.id === params[0]);
      return [area ? [area] : [], []];
    }
    if (sql.includes("SELECT config_json FROM site_settings WHERE setting_key = 'global' LIMIT 1")) {
      return [[{ config_json: JSON.stringify(state.site_settings.global) }], []];
    }

    // Orders
    if (sql.includes('FROM orders WHERE idempotency_key = ? LIMIT 1')) {
      const ord = state.orders.find((o) => o.idempotency_key === params[0]);
      return [ord ? [ord] : [], []];
    }
    if (sql.includes('FROM orders WHERE id = ? OR order_number = ? LIMIT 1')) {
      const ord = state.orders.find((o) => o.id === params[0] || o.order_number === params[1]);
      return [ord ? [ord] : [], []];
    }
    if (sql.includes('FROM order_items WHERE order_id = ?')) {
      return [state.order_items.filter((oi) => oi.order_id === params[0]), []];
    }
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
    if (sql.startsWith('UPDATE orders SET payment_status = ') && sql.includes('WHERE id = ?')) {
      if (sql.includes("payment_status = 'PAID'")) {
        const ord = state.orders.find((o) => o.id === params[0]);
        if (ord) ord.payment_status = 'PAID';
        return [{ affectedRows: ord ? 1 : 0 }, []];
      }
      const ord = state.orders.find((o) => o.id === params[1]);
      if (ord) ord.payment_status = params[0];
      return [{ affectedRows: ord ? 1 : 0 }, []];
    }
    if (sql.startsWith('UPDATE orders SET payment_method = ?, payment_status = ? WHERE id = ?')) {
      const ord = state.orders.find((o) => o.id === params[2]);
      if (ord) {
        ord.payment_method = params[0];
        ord.payment_status = params[1];
      }
      return [{ affectedRows: ord ? 1 : 0 }, []];
    }
    if (sql.startsWith('DELETE ci FROM cart_items')) {
      const before = state.cart_items.length;
      state.cart_items = state.cart_items.filter((c) => c.user_id !== params[0]);
      return [{ affectedRows: before - state.cart_items.length }, []];
    }

    // Payments queries
    if (sql.includes('FROM payments WHERE idempotency_key = ? LIMIT 1')) {
      const p = state.payments.find((r) => r.idempotency_key === params[0]);
      return [p ? [joinPaymentRow(p)] : [], []];
    }
    if (sql.includes('FROM payments p JOIN orders o ON p.order_id = o.id WHERE p.id = ? OR p.order_id = ?')) {
      const p = state.payments.find((r) => r.id === params[0] || r.order_id === params[1]);
      return [p ? [joinPaymentRow(p)] : [], []];
    }
    if (sql.includes('FROM payments WHERE id = ? OR order_id = ? LIMIT 1')) {
      const p = state.payments.find((r) => r.id === params[0] || r.order_id === params[1]);
      return [p ? [joinPaymentRow(p)] : [], []];
    }
    if (sql.includes('FROM payments WHERE order_id = ? LIMIT 1')) {
      const p = state.payments.find((r) => r.order_id === params[0]);
      return [p ? [joinPaymentRow(p)] : [], []];
    }
    if (sql.includes('FROM payments WHERE id = ? LIMIT 1')) {
      const p = state.payments.find((r) => r.id === params[0]);
      return [p ? [joinPaymentRow(p)] : [], []];
    }

    // Customer payment listing
    if (sql.includes('SELECT COUNT(*) AS total FROM payments p JOIN orders o ON p.order_id = o.id WHERE o.user_id = ?')) {
      const total = state.payments.filter((p) => joinPaymentRow(p).order_user_id === params[0]).length;
      return [[{ total }], []];
    }
    if (sql.includes('FROM payments p JOIN orders o ON p.order_id = o.id WHERE o.user_id = ?')) {
      const rows = state.payments.map(joinPaymentRow).filter((r) => r.order_user_id === params[0]);
      return [rows, []];
    }

    // Admin KPIs & Filtered List
    if (sql.includes('AS total_count, COALESCE(SUM(amount), 0) AS total_volume')) {
      const all = state.payments;
      return [
        [
          {
            total_count: all.length,
            total_volume: all.reduce((s, p) => s + Number(p.amount), 0),
            paid_count: all.filter((p) => p.status === 'PAID').length,
            net_paid_volume: all
              .filter((p) => p.status === 'PAID' || p.status === 'PARTIALLY_REFUNDED')
              .reduce((s, p) => s + (Number(p.amount) - Number(p.refunded_amount || 0)), 0),
            pending_count: all.filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING').length,
            pending_volume: all
              .filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING')
              .reduce((s, p) => s + Number(p.amount), 0),
            failed_count: all.filter((p) => p.status === 'FAILED' || p.status === 'CANCELLED').length,
            refunded_count: all.filter((p) => p.refunded_amount > 0).length,
            refunded_volume: all.reduce((s, p) => s + Number(p.refunded_amount || 0), 0),
          },
        ],
        [],
      ];
    }
    if (sql.includes('SELECT COUNT(*) AS total FROM payments p JOIN orders o ON p.order_id = o.id')) {
      return [[{ total: state.payments.length }], []];
    }
    if (sql.includes('FROM payments p JOIN orders o ON p.order_id = o.id') && sql.includes('ORDER BY p.created_at DESC')) {
      let rows = state.payments.map(joinPaymentRow);
      if (sql.includes('p.status = ?')) {
        rows = rows.filter((r) => r.status === params[0]);
      }
      return [rows, []];
    }

    // Payments Inserts / Updates
    if (sql.startsWith('INSERT INTO payments ')) {
      state.payments.unshift({
        id: params[0],
        order_id: params[1],
        method: params[2],
        status: params[3],
        amount: Number(params[4]),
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
        proof_filename: null,
        proof_mime: null,
        proof_size: null,
        proof_data: null,
        proof_uploaded_at: null,
        rejection_reason: null,
        failure_reason: null,
        verified_by: null,
        verified_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }

    // Proof upload UPDATE
    if (sql.startsWith('UPDATE payments SET sender_number = COALESCE')) {
      const p = state.payments.find((r) => r.id === params[11]);
      if (!p) return [{ affectedRows: 0 }, []];
      if (params[0] !== null) p.sender_number = params[0];
      if (params[1] !== null) p.bank_name = params[1];
      if (params[2] !== null) p.sender_account = params[2];
      if (params[3] !== null) p.trx_id = params[3];
      if (params[4] !== null) p.transaction_id = params[4];
      if (params[5] !== null) p.notes = params[5];
      if (params[6] !== null) p.proof_filename = params[6];
      if (params[7] !== null) p.proof_mime = params[7];
      if (params[8] !== null) p.proof_size = params[8];
      if (params[9] !== null) p.proof_data = params[9];
      if (params[10] !== null) p.proof_uploaded_at = new Date().toISOString();
      p.status = 'PENDING';
      p.updated_at = new Date().toISOString();
      return [{ affectedRows: 1 }, []];
    }

    // Retry FAILED/CANCELLED payment UPDATE
    if (sql.startsWith('UPDATE payments SET method = ?, status = ?, amount = ?')) {
      const p = state.payments.find((r) => r.id === params[14]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.method = params[0];
      p.status = params[1];
      p.amount = params[2];
      p.currency = params[3];
      p.provider = params[4];
      p.gateway_connected = params[5];
      p.sender_number = params[6];
      p.bank_name = params[7];
      p.sender_account = params[8];
      p.trx_id = params[9];
      p.transaction_id = params[10];
      p.idempotency_key = params[11];
      p.failure_reason = null;
      p.rejection_reason = null;
      p.raw_response = params[12];
      p.notes = params[13];
      return [{ affectedRows: 1 }, []];
    }

    // Manual review UPDATE
    if (sql.startsWith('UPDATE payments SET status = ?, trx_id = COALESCE')) {
      const p = state.payments.find((r) => r.id === params[8]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.status = params[0];
      p.trx_id = params[1] ?? p.trx_id;
      p.transaction_id = params[2] ?? p.transaction_id;
      p.verified_by = params[3];
      p.verified_at = new Date().toISOString();
      p.rejection_reason = params[4];
      p.failure_reason = params[5];
      p.notes = params[6];
      p.raw_response = params[7];
      return [{ affectedRows: 1 }, []];
    }

    // Verify endpoint UPDATE
    if (sql.startsWith("UPDATE payments SET status = 'PAID'")) {
      const p = state.payments.find((r) => r.id === params[5]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.status = 'PAID';
      p.trx_id = params[0] ?? p.trx_id;
      p.transaction_id = params[1] ?? p.transaction_id;
      p.raw_response = params[2];
      p.verified_by = params[3];
      p.verified_at = new Date().toISOString();
      if (params[4] !== null && params[4] !== undefined) p.notes = params[4];
      return [{ affectedRows: 1 }, []];
    }

    // Status update admin
    if (sql.startsWith('UPDATE payments SET status = ?, failure_reason = CASE')) {
      const p = state.payments.find((r) => r.id === params[7]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.status = params[0];
      if (params[0] === 'FAILED' || params[0] === 'CANCELLED') {
        p.failure_reason = params[2] ?? p.failure_reason;
      }
      if (params[0] === 'PAID' && !p.verified_by) {
        p.verified_by = params[4];
        p.verified_at = new Date().toISOString();
      }
      if (params[6]) p.notes = params[6];
      return [{ affectedRows: 1 }, []];
    }

    // Refund UPDATE
    if (sql.startsWith('UPDATE payments SET refunded_amount = ?, status = ? WHERE id = ?')) {
      const p = state.payments.find((r) => r.id === params[2]);
      if (!p) return [{ affectedRows: 0 }, []];
      p.refunded_amount = Number(params[0]);
      p.status = params[1];
      return [{ affectedRows: 1 }, []];
    }

    // Transactions / Refunds / Webhooks / Audit Logs
    if (sql.startsWith('INSERT INTO payment_transactions ')) {
      if (faultRef.throwOnTxInsert) {
        throw new Error('SIMULATED_MID_TRANSACTION_DB_FAILURE');
      }
      state.payment_transactions.unshift({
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
    if (sql.includes('FROM payment_transactions WHERE payment_id = ?')) {
      return [state.payment_transactions.filter((t) => t.payment_id === params[0]), []];
    }
    if (sql.startsWith('INSERT INTO payment_refunds ')) {
      state.payment_refunds.unshift({
        id: params[0],
        payment_id: params[1],
        order_id: params[2],
        amount: params[3],
        currency: params[4],
        reason: params[5],
        status: params[6],
        refund_reference: params[7],
        processed_by: params[8],
        processed_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('FROM payment_refunds WHERE payment_id = ?')) {
      return [state.payment_refunds.filter((r) => r.payment_id === params[0]), []];
    }
    if (sql.includes('FROM payment_refunds WHERE id = ? LIMIT 1')) {
      const rf = state.payment_refunds.find((r) => r.id === params[0]);
      return [rf ? [rf] : [], []];
    }
    if (sql.includes('FROM payment_webhooks WHERE provider = ? AND event_id = ? LIMIT 1')) {
      const w = state.payment_webhooks.find((row) => row.provider === params[0] && row.event_id === params[1]);
      return [w ? [w] : [], []];
    }
    if (sql.startsWith('INSERT INTO payment_webhooks ')) {
      state.payment_webhooks.unshift({
        id: params[0],
        provider: params[1],
        event_id: params[2],
        payment_id: params[3],
        order_id: params[4],
        signature_valid: params[5],
        status: params[6],
        payload_json: params[7],
        error_message: params[8],
        processed_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO payment_audit_logs ')) {
      state.payment_audit_logs.unshift({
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
    if (sql.includes('FROM payment_audit_logs WHERE payment_id = ?')) {
      return [state.payment_audit_logs.filter((l) => l.payment_id === params[0]), []];
    }
    if (sql.includes('FROM payment_audit_logs pal')) {
      return [state.payment_audit_logs, []];
    }

    throw new Error(`Unhandled SQL in paymentSystemTest mock pool: ${sql}`);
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
  const faultRef = { throwOnTxInsert: false };
  const mockPool = createPaymentMockPool(stateRef, faultRef);
  setDbPoolForTests(mockPool);

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', domainRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const { accessSecret } = requireJwtConfig();
  const tokenCustA = jwt.sign({ userId: 'usr_cust_a', email: 'cust.a@example.com', roles: ['customer'] }, accessSecret, {
    expiresIn: '15m',
  });
  const tokenCustB = jwt.sign({ userId: 'usr_cust_b', email: 'cust.b@example.com', roles: ['customer'] }, accessSecret, {
    expiresIn: '15m',
  });
  const tokenAdmin = jwt.sign({ userId: 'usr_admin_1', email: 'admin@example.com', roles: ['admin'] }, accessSecret, {
    expiresIn: '15m',
  });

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

  try {
    // 1. COD Order Creation & Admin COD Cash Settlement
    let codOrderId = '';
    let codPaymentId = '';
    {
      const res = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 2 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Customer A',
          shipping_phone: '01710000001',
          shipping_address: 'House 1, Road 1, Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1212',
          payment_method: 'COD',
        }),
      });
      assert.strictEqual(res.status, 201);
      codOrderId = res.body.data.order.id;
      codPaymentId = res.body.data.payment.id;
      assert.strictEqual(res.body.data.order.total, 4060);
      assert.strictEqual(res.body.data.payment.status, 'PENDING');
      assert.strictEqual(res.body.data.payment.method, 'COD');
      assert.strictEqual(res.body.data.payment.gateway_connected, false);

      // Admin settles COD cash payment
      const settle = await api(`/api/payments/${codPaymentId}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({
          verification_mode: 'manual',
          manual_confirmed: true,
          notes: 'Rider handed over collected COD cash',
        }),
      });
      assert.strictEqual(settle.status, 200);
      assert.strictEqual(settle.body.data.payment_status, 'PAID');
      console.log('✔ 1. COD payment creation (PENDING) and admin settlement (PAID) passed');
    }

    // 2. Manual Bank Transfer + Private Proof Upload & Secure Retrieval
    let bankOrderId = '';
    let bankPaymentId = '';
    let bankProofToken = '';
    {
      const res = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Guest Bank Buyer',
          shipping_phone: '01799999999',
          shipping_address: 'House 8, Dhanmondi, Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1209',
          payment_method: 'MANUAL_BANK',
          bank_name: 'BRAC Bank',
          sender_account: '15012030405',
          trx_id: 'BANK-REF-7788',
        }),
      });
      assert.strictEqual(res.status, 201);
      bankOrderId = res.body.data.order.id;
      bankPaymentId = res.body.data.payment.id;
      bankProofToken = res.body.data.proof_upload_token;
      assert.ok(bankProofToken, 'Guest non-COD checkout must return scoped proof_upload_token');
      assert.strictEqual(res.body.data.payment.status, 'PENDING');

      // Unauthorized proof upload must fail 403
      const fdUnauthorized = new FormData();
      fdUnauthorized.append('trx_id', 'EVIL-TRX');
      const unauthUp = await fetch(`${baseUrl}/api/payments/${bankPaymentId}/proof`, {
        method: 'POST',
        body: fdUnauthorized,
      });
      assert.strictEqual(unauthUp.status, 403);

      // Spoofed/invalid file signature must be rejected 400
      const fdBadSig = new FormData();
      fdBadSig.append('file', new Blob(['NOT_A_REAL_PNG_FILE'], { type: 'image/png' }), 'fake.png');
      const badSigRes = await fetch(`${baseUrl}/api/payments/${bankPaymentId}/proof`, {
        method: 'POST',
        headers: { 'x-proof-upload-token': bankProofToken },
        body: fdBadSig,
      });
      assert.strictEqual(badSigRes.status, 400);

      // Valid PNG magic bytes upload succeeds and keeps status PENDING
      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);
      const fdValid = new FormData();
      fdValid.append('trx_id', 'BANK-REF-7788-UPD');
      fdValid.append('file', new Blob([pngBytes], { type: 'image/png' }), 'receipt.png');
      const validUp = await fetch(`${baseUrl}/api/payments/${bankPaymentId}/proof`, {
        method: 'POST',
        headers: { 'x-proof-upload-token': bankProofToken },
        body: fdValid,
      });
      assert.strictEqual(validUp.status, 200);
      const upJson = await validUp.json();
      assert.strictEqual(upJson.data.status, 'PENDING');
      assert.strictEqual(upJson.data.has_proof, true);
      assert.strictEqual(upJson.data.trx_id, 'BANK-REF-7788-UPD');

      // Public unauthenticated proof fetch must fail 401
      const unauthGet = await fetch(`${baseUrl}/api/payments/${bankPaymentId}/proof`);
      assert.strictEqual(unauthGet.status, 401);

      // Customer B cannot read guest/other customer's proof -> 403
      const wrongCustGet = await fetch(`${baseUrl}/api/payments/${bankPaymentId}/proof`, {
        headers: { Authorization: `Bearer ${tokenCustB}` },
      });
      assert.strictEqual(wrongCustGet.status, 403);

      // Admin can fetch private proof bytes securely
      const adminGet = await fetch(`${baseUrl}/api/payments/${bankPaymentId}/proof`, {
        headers: { Authorization: `Bearer ${tokenAdmin}` },
      });
      assert.strictEqual(adminGet.status, 200);
      assert.strictEqual(adminGet.headers.get('x-content-type-options'), 'nosniff');
      const receivedBuf = Buffer.from(await adminGet.arrayBuffer());
      assert.ok(receivedBuf.equals(pngBytes));
      console.log('✔ 2. Manual bank transfer + private proof validation, RBAC, and retrieval passed');
    }

    // 3. Admin Manual Approval & Rejection Workflows
    {
      // Approve requires reason >= 3 chars
      const noReason = await api(`/api/admin/payments/${bankPaymentId}/review`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ action: 'approve', reason: 'ok' }),
      });
      assert.strictEqual(noReason.status, 400);

      // Valid approve marks PAID and syncs order
      const approveRes = await api(`/api/admin/payments/${bankPaymentId}/review`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ action: 'approve', reason: 'Matched corporate DBBL bank statement' }),
      });
      assert.strictEqual(approveRes.status, 200);
      assert.strictEqual(approveRes.body.data.status, 'PAID');
      const ordRow = stateRef.current.orders.find((o) => o.id === bankOrderId);
      assert.strictEqual(ordRow.payment_status, 'PAID');

      // Create another MANUAL_BANK order and reject it
      const o2 = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Customer A',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'MANUAL_BANK',
          trx_id: 'INVALID-REF-00',
        }),
      });
      assert.strictEqual(o2.status, 201);
      const rejectRes = await api(`/api/admin/payments/${o2.body.data.payment.id}/review`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ action: 'reject', reason: 'Transaction reference not found on bank statement' }),
      });
      assert.strictEqual(rejectRes.status, 200);
      assert.strictEqual(rejectRes.body.data.status, 'FAILED');
      assert.strictEqual(rejectRes.body.data.rejection_reason, 'Transaction reference not found on bank statement');
      console.log('✔ 3. Admin manual payment approval and rejection workflows passed');
    }

    // 4. Disconnected Online Gateway Behavior (bKash / Nagad / SSLCommerz) + Webhook Replay Protection
    {
      const sslOrder = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Customer A',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'SSLCommerz',
        }),
      });
      assert.strictEqual(sslOrder.status, 201);
      const sslPayId = sslOrder.body.data.payment.id;
      assert.strictEqual(sslOrder.body.data.payment.status, 'PENDING');
      assert.strictEqual(sslOrder.body.data.payment.gateway_connected, false);

      // Automated verification without connected API returns GATEWAY_NOT_CONNECTED & keeps PENDING
      const autoVerify = await api(`/api/payments/${sslPayId}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ verification_mode: 'gateway' }),
      });
      assert.strictEqual(autoVerify.status, 400);
      assert.strictEqual(autoVerify.body.error?.code, 'GATEWAY_NOT_CONNECTED');
      const pRow = stateRef.current.payments.find((p) => p.id === sslPayId);
      assert.strictEqual(pRow.status, 'PENDING');

      // Webhook to disconnected gateway records UNCONFIGURED safely, and replay is ignored
      const hook1 = await api('/api/payments/webhooks/sslcommerz', {
        method: 'POST',
        body: JSON.stringify({ event_id: 'evt-ssl-001', payment_id: sslPayId }),
      });
      assert.strictEqual(hook1.status, 200);
      assert.strictEqual(hook1.body.data.status, 'UNCONFIGURED');
      assert.strictEqual(hook1.body.data.accepted, false);

      const hookReplay = await api('/api/payments/webhooks/sslcommerz', {
        method: 'POST',
        body: JSON.stringify({ event_id: 'evt-ssl-001', payment_id: sslPayId }),
      });
      assert.strictEqual(hookReplay.status, 200);
      assert.strictEqual(hookReplay.body.data.duplicate, true);
      assert.strictEqual(hookReplay.body.data.status, 'IGNORED_DUPLICATE');
      console.log('✔ 4. Disconnected gateways (PENDING, GATEWAY_NOT_CONNECTED) & webhook replay protection passed');
    }

    // 5. Duplicate Payment Prevention, Checkout Idempotency & Method Disable Toggle
    {
      // Second payment on already PAID bankOrderId must fail 409 DUPLICATE_PAYMENT_PREVENTED
      const dupPay = await api('/api/payments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({
          order_id: bankOrderId,
          method: 'bKash',
          amount: 2060,
        }),
      });
      assert.strictEqual(dupPay.status, 409);
      assert.strictEqual(dupPay.body.error?.code, 'DUPLICATE_PAYMENT_PREVENTED');

      // Idempotent checkout returns existing order cleanly without extra stock deduction
      const stockBefore = stateRef.current.inventory[0].stock_qty;
      const idemKey = 'idem-checkout-test-12345';
      const firstCall = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          idempotency_key: idemKey,
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Idem Buyer',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'Nagad',
          sender_number: '01710000001',
          trx_id: 'NGD12345',
        }),
      });
      assert.strictEqual(firstCall.status, 201);
      const secondCall = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          idempotency_key: idemKey,
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Idem Buyer',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'Nagad',
          sender_number: '01710000001',
          trx_id: 'NGD12345',
        }),
      });
      assert.strictEqual(secondCall.status, 200);
      assert.strictEqual(secondCall.body.data.idempotentReplay, true);
      assert.strictEqual(secondCall.body.data.order.id, firstCall.body.data.order.id);
      assert.strictEqual(stateRef.current.inventory[0].stock_qty, stockBefore - 1);

      // Admin disables Nagad; checkout with Nagad must fail 400 PAYMENT_METHOD_DISABLED
      const disableRes = await api('/api/admin/payment-methods/Nagad', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ enabled: false }),
      });
      assert.strictEqual(disableRes.status, 200);
      assert.strictEqual(disableRes.body.data.enabled, false);

      const disabledCheckout = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Customer A',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'Nagad',
        }),
      });
      assert.strictEqual(disabledCheckout.status, 400);
      assert.strictEqual(disabledCheckout.body.error?.code, 'PAYMENT_METHOD_DISABLED');
      console.log('✔ 5. Duplicate payment prevention, checkout idempotency & method disable toggle passed');
    }

    // 6. Invalid Payment Amounts
    {
      const tamperedCheckout = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Amount Tamper',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'COD',
          amount: 100, // real total = 2060
        }),
      });
      assert.strictEqual(tamperedCheckout.status, 400);
      assert.strictEqual(tamperedCheckout.body.error?.code, 'INVALID_PAYMENT_AMOUNT');

      const negativePay = await api('/api/payments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          order_id: codOrderId,
          method: 'COD',
          amount: -50,
        }),
      });
      assert.strictEqual(negativePay.status, 400);
      console.log('✔ 6. Invalid / tampered payment amounts rejected cleanly');
    }

    // 7. Unauthorized Access Controls
    {
      const otherDetail = await api(`/api/payments/${codPaymentId}`, {
        headers: { Authorization: `Bearer ${tokenCustB}` },
      });
      assert.strictEqual(otherDetail.status, 403);

      const custAdminList = await api('/api/admin/payments', {
        headers: { Authorization: `Bearer ${tokenCustA}` },
      });
      assert.strictEqual(custAdminList.status, 403);

      const custRefund = await api(`/api/admin/payments/${codPaymentId}/refund`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({ amount: 100, reason: 'Trying unauthorized refund' }),
      });
      assert.strictEqual(custRefund.status, 403);
      console.log('✔ 7. Cross-customer IDOR and admin payment route RBAC controls passed');
    }

    // 8. Partial & Full Refund Workflows + Over-Refund Rejection
    {
      // codPaymentId has amount 4060 and status PAID
      const part1 = await api(`/api/admin/payments/${codPaymentId}/refund`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ amount: 1060, reason: 'Partial accessory return', refund_reference: 'RF-001' }),
      });
      assert.strictEqual(part1.status, 200);
      assert.strictEqual(part1.body.data.payment.status, 'PARTIALLY_REFUNDED');
      assert.strictEqual(part1.body.data.payment.refunded_amount, 1060);
      assert.strictEqual(part1.body.data.payment.refundable_amount, 3000);

      // Over-refund rejected
      const over = await api(`/api/admin/payments/${codPaymentId}/refund`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ amount: 3001, reason: 'Exceeds remaining refundable amount' }),
      });
      assert.strictEqual(over.status, 400);
      assert.strictEqual(over.body.error?.code, 'REFUND_EXCEEDS_PAID_AMOUNT');

      // Second refund settles remaining 3000 -> REFUNDED
      const part2 = await api(`/api/admin/payments/${codPaymentId}/refund`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ amount: 3000, reason: 'Remaining balance refunded', refund_reference: 'RF-002' }),
      });
      assert.strictEqual(part2.status, 200);
      assert.strictEqual(part2.body.data.payment.status, 'REFUNDED');
      assert.strictEqual(part2.body.data.payment.refundable_amount, 0);
      console.log('✔ 8. Partial refund, full refund, and over-refund guard passed');
    }

    // 9. DB Transaction Rollback & DB Unavailable Handling
    {
      const ordersBefore = stateRef.current.orders.length;
      const paymentsBefore = stateRef.current.payments.length;
      const stockBefore = stateRef.current.inventory[0].stock_qty;

      faultRef.throwOnTxInsert = true;
      const rolledBack = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 2 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Rollback Tester',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1200',
          payment_method: 'COD',
        }),
      });
      faultRef.throwOnTxInsert = false;

      assert.strictEqual(rolledBack.status, 500);
      assert.strictEqual(stateRef.current.orders.length, ordersBefore, 'Order insert must roll back');
      assert.strictEqual(stateRef.current.payments.length, paymentsBefore, 'Payment insert must roll back');
      assert.strictEqual(stateRef.current.inventory[0].stock_qty, stockBefore, 'Inventory decrement must roll back');

      // DB unavailable returns 503 DATABASE_UNAVAILABLE
      setDbPoolForTests(null);
      try {
        const dbDownMethods = await api('/api/payment-methods');
        assert.strictEqual(dbDownMethods.status, 503);
        assert.strictEqual(dbDownMethods.body.error?.code, 'DATABASE_UNAVAILABLE');

        const dbDownAdmin = await api('/api/admin/payments', {
          headers: { Authorization: `Bearer ${tokenAdmin}` },
        });
        assert.strictEqual(dbDownAdmin.status, 503);
        assert.strictEqual(dbDownAdmin.body.error?.code, 'DATABASE_UNAVAILABLE');
      } finally {
        setDbPoolForTests(mockPool);
      }
      console.log('✔ 9. Transaction rollback on failure & 503 DB unavailable handling passed');
    }

    // 10. Missing Proof 404 + Deferred Cart Clearing & Proof Retry Consistency
    {
      stateRef.current.cart_items = [{ user_id: 'usr_cust_a', product_id: 'prod-1', quantity: 1 }];
      const ordersBefore = stateRef.current.orders.length;

      const deferredRes = await api('/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: JSON.stringify({
          items: [{ product_id: 'prod-1', quantity: 1 }],
          delivery_area_id: 'area-dhaka',
          shipping_name: 'Deferred Proof Buyer',
          shipping_phone: '01710000001',
          shipping_address: 'Dhaka',
          shipping_city: 'Dhaka',
          shipping_postal_code: '1205',
          payment_method: 'MANUAL_BANK',
          bank_name: 'City Bank',
          sender_account: '99887766',
          trx_id: 'DEFER-TRX-1',
          idempotency_key: 'defer-proof-idem-1',
          defer_cart_clear: true,
        }),
      });
      assert.strictEqual(deferredRes.status, 201);
      const deferPayId = deferredRes.body.data.payment.id;

      // Cart must still be preserved before proof upload completes
      assert.strictEqual(
        stateRef.current.cart_items.filter((c) => c.user_id === 'usr_cust_a').length,
        1,
        'Cart must remain intact while proof upload is pending'
      );

      // Missing proof fetch returns 404 PROOF_NOT_FOUND for owner & admin
      const missingOwner = await fetch(`${baseUrl}/api/payments/${deferPayId}/proof`, {
        headers: { Authorization: `Bearer ${tokenCustA}` },
      });
      assert.strictEqual(missingOwner.status, 404);
      const missingJson = await missingOwner.json();
      assert.strictEqual(missingJson.error?.code, 'PROOF_NOT_FOUND');

      // Failed proof upload (invalid magic bytes -> 400) must preserve cart
      const badFd = new FormData();
      badFd.append('clear_cart', 'true');
      badFd.append('file', new Blob(['INVALID_BYTES'], { type: 'image/png' }), 'bad.png');
      const failedUp = await fetch(`${baseUrl}/api/payments/${deferPayId}/proof`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: badFd,
      });
      assert.strictEqual(failedUp.status, 400);
      assert.strictEqual(
        stateRef.current.cart_items.filter((c) => c.user_id === 'usr_cust_a').length,
        1,
        'Cart must remain preserved after failed proof upload'
      );

      // Retrying proof upload succeeds and clears cart without creating duplicate order
      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);
      const retryFd = new FormData();
      retryFd.append('clear_cart', 'true');
      retryFd.append('file', new Blob([pngBytes], { type: 'image/png' }), 'retry-receipt.png');
      const retryOk = await fetch(`${baseUrl}/api/payments/${deferPayId}/proof`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenCustA}` },
        body: retryFd,
      });
      assert.strictEqual(retryOk.status, 200);
      assert.strictEqual(
        stateRef.current.cart_items.filter((c) => c.user_id === 'usr_cust_a').length,
        0,
        'Cart must be cleared once proof upload succeeds'
      );
      assert.strictEqual(
        stateRef.current.orders.length,
        ordersBefore + 1,
        'Proof retry must not create duplicate orders'
      );

      // Owner can now download their own proof (200)
      const ownerGet = await fetch(`${baseUrl}/api/payments/${deferPayId}/proof`, {
        headers: { Authorization: `Bearer ${tokenCustA}` },
      });
      assert.strictEqual(ownerGet.status, 200);
      console.log('✔ 10. Missing proof 404, owner retrieval 200, and deferred cart clear on retry passed');
    }

    console.log('\nALL ALPHA TECH PAYMENT MANAGEMENT SYSTEM TESTS (10/10) PASSED SUCCESSFULLY.');
  } finally {
    setDbPoolForTests(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('PAYMENT SYSTEM TEST FAILED:', err);
  process.exit(1);
});
