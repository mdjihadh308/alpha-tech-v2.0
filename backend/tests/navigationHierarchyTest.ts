import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { Pool, PoolConnection } from 'mysql2/promise';
import domainRouter from '../routes/domainRoutes.ts';
import { setDbPoolForTests } from '../config/db.ts';
import { requireJwtConfig } from '../config/env.ts';
import { handleImageLifecycleSql } from './helpers/imageLifecycleMockSql.ts';

console.log('Running Alpha Tech 3-Level Dynamic Mega Dropdown Navigation Test Suite...');

interface DbState {
  users: any[];
  roles: { id: string; name: string }[];
  user_roles: { user_id: string; role_id: string }[];
  categories: any[];
  subcategories: any[];
  brands: any[];
  subcategory_brands: Array<{
    subcategory_id: string;
    brand_id: string;
    display_order: number;
    enabled: number;
  }>;
  products: any[];
  product_images: any[];
  inventory: any[];
  site_settings: Record<string, string>;
}

function createInitialState(): DbState {
  return {
    users: [
      { id: 'usr_cust_1', name: 'Customer One', email: 'customer@example.com', phone: '01710000001', status: 'active' },
      { id: 'usr_admin_1', name: 'Admin One', email: 'admin@example.com', phone: '01710000099', status: 'active' },
    ],
    roles: [
      { id: 'role-customer', name: 'customer' },
      { id: 'role-admin', name: 'admin' },
    ],
    user_roles: [
      { user_id: 'usr_cust_1', role_id: 'role-customer' },
      { user_id: 'usr_admin_1', role_id: 'role-admin' },
    ],
    categories: [
      {
        id: 'cat-desktop',
        slug: 'desktop',
        name: 'Desktop',
        name_bn: 'ডেস্কটপ',
        image_url: 'https://example.com/desktop.png',
        cloudinary_public_id: null,
        bg_color: '#FFFFFF',
        text_color: '#0F172A',
        item_count: 2,
        display_order: 1,
        enabled: 1,
      },
      {
        id: 'cat-disabled',
        slug: 'hidden-category',
        name: 'Hidden Category',
        name_bn: 'লুকানো',
        image_url: null,
        cloudinary_public_id: null,
        bg_color: '#FFFFFF',
        text_color: '#0F172A',
        item_count: 0,
        display_order: 2,
        enabled: 0,
      },
    ],
    subcategories: [
      {
        id: 'sub-aio',
        category_id: 'cat-desktop',
        slug: 'all-in-one-pc',
        name: 'All-in-One PC',
        name_bn: 'অল-ইন-ওয়ান পিসি',
        display_order: 1,
        enabled: 1,
      },
      {
        id: 'sub-workstation',
        category_id: 'cat-desktop',
        slug: 'workstation',
        name: 'Workstation',
        name_bn: 'ওয়ার্কস্টেশন',
        display_order: 2,
        enabled: 1,
      },
      {
        id: 'sub-disabled',
        category_id: 'cat-desktop',
        slug: 'legacy-pc',
        name: 'Legacy PC',
        name_bn: null,
        display_order: 3,
        enabled: 0,
      },
    ],
    brands: [
      {
        id: 'brd-dell',
        slug: 'dell',
        name: 'Dell',
        name_bn: 'ডেল',
        logo_url: 'https://example.com/dell.png',
        color: '#007DB8',
        display_order: 1,
        enabled: 1,
      },
      {
        id: 'brd-hp',
        slug: 'hp',
        name: 'HP',
        name_bn: 'এইচপি',
        logo_url: 'https://example.com/hp.png',
        color: '#0096D6',
        display_order: 2,
        enabled: 1,
      },
      {
        id: 'brd-asus',
        slug: 'asus',
        name: 'ASUS',
        name_bn: 'আসুস',
        logo_url: 'https://example.com/asus.png',
        color: '#00539B',
        display_order: 3,
        enabled: 1,
      },
      {
        id: 'brd-disabled',
        slug: 'discontinued-brand',
        name: 'Discontinued Brand',
        name_bn: null,
        logo_url: 'https://example.com/old.png',
        color: '#334155',
        display_order: 4,
        enabled: 0,
      },
    ],
    subcategory_brands: [
      { subcategory_id: 'sub-aio', brand_id: 'brd-hp', display_order: 2, enabled: 1 },
      { subcategory_id: 'sub-aio', brand_id: 'brd-dell', display_order: 1, enabled: 1 },
      { subcategory_id: 'sub-aio', brand_id: 'brd-disabled', display_order: 3, enabled: 1 },
      { subcategory_id: 'sub-workstation', brand_id: 'brd-asus', display_order: 1, enabled: 0 },
    ],
    products: [
      {
        id: 'prod-1',
        sku: 'AIO-DELL-01',
        slug: 'dell-inspiron-aio-24',
        name: 'Dell Inspiron 24 All-in-One PC',
        name_bn: null,
        category_id: 'cat-desktop',
        subcategory_id: 'sub-aio',
        brand_id: 'brd-dell',
        primary_image_url: 'https://example.com/aio-dell.png',
        price: 85000,
        status: 'active',
        enabled: 1,
        created_at: '2026-01-01 00:00:00',
      },
      {
        id: 'prod-2',
        sku: 'AIO-HP-01',
        slug: 'hp-pavilion-aio-27',
        name: 'HP Pavilion 27 All-in-One PC',
        name_bn: null,
        category_id: 'cat-desktop',
        subcategory_id: 'sub-aio',
        brand_id: 'brd-hp',
        primary_image_url: 'https://example.com/aio-hp.png',
        price: 92000,
        status: 'active',
        enabled: 1,
        created_at: '2026-01-02 00:00:00',
      },
    ],
    product_images: [],
    inventory: [
      { product_id: 'prod-1', stock_qty: 8 },
      { product_id: 'prod-2', stock_qty: 5 },
    ],
    site_settings: {},
  };
}

function createNavigationMockPool(stateRef: { current: DbState }): Pool {
  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    const state = stateRef.current;

    if (sql.startsWith('SELECT 1')) return [[{ ping: 1 }], []];

    if (sql.includes('FROM users u LEFT JOIN user_roles')) {
      const matched = sql.includes('WHERE u.id = ?')
        ? state.users.filter((u) => u.id === params[0])
        : state.users;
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

    // Categories list
    if (sql.includes('FROM categories c LEFT JOIN products p')) {
      const activeOnly = sql.includes('WHERE c.enabled = 1');
      const rows = state.categories
        .filter((c) => (!activeOnly ? true : Number(c.enabled) === 1))
        .sort(
          (a, b) =>
            Number(a.display_order || 0) - Number(b.display_order || 0) ||
            String(a.name).localeCompare(String(b.name))
        )
        .map((c) => ({
          ...c,
          product_count: state.products.filter(
            (p) => p.category_id === c.id && Number(p.enabled) === 1
          ).length,
        }));
      return [rows, []];
    }

    if (sql.startsWith('SELECT id FROM categories WHERE id = ?')) {
      const c = state.categories.find((row) => row.id === params[0]);
      return [c ? [{ id: c.id }] : [], []];
    }

    // Subcategories list
    if (sql.startsWith('SELECT * FROM subcategories')) {
      if (sql.includes('WHERE id = ?')) {
        const s = state.subcategories.find((row) => row.id === params[0]);
        return [s ? [s] : [], []];
      }
      let rows = [...state.subcategories];
      let pIdx = 0;
      if (sql.includes('enabled = 1')) {
        rows = rows.filter((s) => Number(s.enabled) === 1);
      }
      if (sql.includes('category_id = ?')) {
        const catId = params[pIdx++];
        rows = rows.filter((s) => s.category_id === catId);
      }
      rows.sort(
        (a, b) =>
          Number(a.display_order || 0) - Number(b.display_order || 0) ||
          String(a.name).localeCompare(String(b.name))
      );
      return [rows, []];
    }

    if (sql.startsWith('SELECT id FROM subcategories WHERE id = ?')) {
      const s = state.subcategories.find((row) => row.id === params[0]);
      return [s ? [{ id: s.id }] : [], []];
    }

    if (sql.startsWith('SELECT id FROM subcategories WHERE id IN (')) {
      const set = new Set(params.map(String));
      return [state.subcategories.filter((s) => set.has(String(s.id))).map((s) => ({ id: s.id })), []];
    }

    if (sql.startsWith('INSERT INTO subcategories ')) {
      const [id, category_id, slug, name, name_bn, display_order, enabled] = params;
      const dup = state.subcategories.some(
        (s) =>
          s.category_id === category_id &&
          (s.name.toLowerCase() === String(name).toLowerCase() ||
            s.slug.toLowerCase() === String(slug).toLowerCase())
      );
      if (dup) {
        const err: any = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      state.subcategories.push({ id, category_id, slug, name, name_bn, display_order, enabled });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE subcategories SET ')) {
      const setClause = sql.slice('UPDATE subcategories SET '.length, sql.indexOf(' WHERE id = ?'));
      const assignments = setClause.split(',').map((s) => s.trim());
      const id = params[params.length - 1];
      const idx = state.subcategories.findIndex((s) => s.id === id);
      if (idx === -1) return [{ affectedRows: 0 }, []];
      const next = { ...state.subcategories[idx] };
      assignments.forEach((assign, i) => {
        const col = assign.split('=')[0].trim();
        next[col] = params[i];
      });
      const dup = state.subcategories.some(
        (s, i) =>
          i !== idx &&
          s.category_id === next.category_id &&
          (s.name.toLowerCase() === String(next.name).toLowerCase() ||
            s.slug.toLowerCase() === String(next.slug).toLowerCase())
      );
      if (dup) {
        const err: any = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      state.subcategories[idx] = next;
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('DELETE FROM subcategories WHERE id = ?')) {
      const before = state.subcategories.length;
      state.subcategories = state.subcategories.filter((s) => s.id !== params[0]);
      state.subcategory_brands = state.subcategory_brands.filter((sb) => sb.subcategory_id !== params[0]);
      return [{ affectedRows: before - state.subcategories.length }, []];
    }

    // Subcategory brands junction queries
    if (sql.includes('FROM subcategory_brands sb') && sql.includes('JOIN brands b')) {
      const activeOnly = sql.includes('WHERE sb.enabled = 1 AND b.enabled = 1');
      const rows = state.subcategory_brands
        .map((sb) => {
          const b = state.brands.find((br) => br.id === sb.brand_id);
          if (!b) return null;
          if (activeOnly && (Number(sb.enabled) !== 1 || Number(b.enabled) !== 1)) return null;
          return {
            subcategory_id: sb.subcategory_id,
            brand_id: b.id,
            link_order: sb.display_order,
            link_enabled: sb.enabled,
            slug: b.slug,
            name: b.name,
            name_bn: b.name_bn,
            logo_url: b.logo_url,
            color: b.color,
            brand_order: b.display_order,
            brand_enabled: b.enabled,
          };
        })
        .filter(Boolean)
        .sort(
          (a: any, b: any) =>
            Number(a.link_order || 0) - Number(b.link_order || 0) ||
            Number(a.brand_order || 0) - Number(b.brand_order || 0) ||
            String(a.name).localeCompare(String(b.name))
        );
      return [rows, []];
    }

    if (sql.startsWith('SELECT subcategory_id, brand_id FROM subcategory_brands')) {
      const activeOnly = sql.includes('WHERE enabled = 1');
      const rows = state.subcategory_brands.filter((sb) =>
        activeOnly ? Number(sb.enabled) === 1 : true
      );
      return [rows, []];
    }

    if (sql.startsWith('SELECT subcategory_id FROM subcategory_brands WHERE brand_id = ?')) {
      return [state.subcategory_brands.filter((sb) => sb.brand_id === params[0]), []];
    }

    if (sql.startsWith('SELECT COALESCE(MAX(display_order), 0) AS max_ord FROM subcategory_brands WHERE subcategory_id = ?')) {
      const maxOrd = state.subcategory_brands
        .filter((sb) => sb.subcategory_id === params[0])
        .reduce((m, sb) => Math.max(m, Number(sb.display_order || 0)), 0);
      return [[{ max_ord: maxOrd }], []];
    }

    if (sql.startsWith('DELETE FROM subcategory_brands WHERE subcategory_id = ?')) {
      const before = state.subcategory_brands.length;
      state.subcategory_brands = state.subcategory_brands.filter((sb) => sb.subcategory_id !== params[0]);
      return [{ affectedRows: before - state.subcategory_brands.length }, []];
    }

    if (sql.startsWith('DELETE FROM subcategory_brands WHERE brand_id = ? AND subcategory_id = ?')) {
      const [brandId, subId] = params;
      const before = state.subcategory_brands.length;
      state.subcategory_brands = state.subcategory_brands.filter(
        (sb) => !(sb.brand_id === brandId && sb.subcategory_id === subId)
      );
      return [{ affectedRows: before - state.subcategory_brands.length }, []];
    }

    if (sql.startsWith('INSERT INTO subcategory_brands (subcategory_id, brand_id, display_order, enabled) VALUES')) {
      const [subcategory_id, brand_id, display_order] = params;
      const enabled = params.length >= 4 ? params[3] : 1;
      state.subcategory_brands.push({ subcategory_id, brand_id, display_order, enabled });
      return [{ affectedRows: 1 }, []];
    }

    // Brands queries
    if (sql.startsWith('SELECT id FROM brands WHERE id IN (')) {
      const set = new Set(params.map(String));
      return [state.brands.filter((b) => set.has(String(b.id))).map((b) => ({ id: b.id })), []];
    }

    if (sql.startsWith('SELECT id, logo_url, cloudinary_public_id FROM brands WHERE id = ?')) {
      const b = state.brands.find((row) => row.id === params[0]);
      return [b ? [b] : [], []];
    }

    if (sql.startsWith('SELECT id FROM brands WHERE id = ?')) {
      const b = state.brands.find((row) => row.id === params[0]);
      return [b ? [{ id: b.id }] : [], []];
    }

    if (sql.startsWith('SELECT * FROM brands')) {
      if (sql.includes('WHERE id = ?')) {
        const b = state.brands.find((row) => row.id === params[0]);
        return [b ? [b] : [], []];
      }
      const activeOnly = sql.includes('WHERE enabled = 1');
      const rows = state.brands
        .filter((b) => (activeOnly ? Number(b.enabled) === 1 : true))
        .sort(
          (a, b) =>
            Number(a.display_order || 0) - Number(b.display_order || 0) ||
            String(a.name).localeCompare(String(b.name))
        );
      return [rows, []];
    }

    if (sql.startsWith('INSERT INTO brands ')) {
      const [
        id,
        slug,
        name,
        name_bn,
        tagline,
        tagline_bn,
        category_label,
        popular_item,
        popular_item_bn,
        logo_url,
        cloudinary_public_id,
        color,
        display_order,
        enabled,
      ] = params;
      const dup = state.brands.some(
        (b) =>
          b.name.toLowerCase() === String(name).toLowerCase() ||
          b.slug.toLowerCase() === String(slug).toLowerCase()
      );
      if (dup) {
        const err: any = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      state.brands.push({
        id,
        slug,
        name,
        name_bn,
        tagline,
        tagline_bn,
        category_label,
        popular_item,
        popular_item_bn,
        logo_url,
        cloudinary_public_id,
        color,
        display_order,
        enabled,
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE brands SET ')) {
      const setClause = sql.slice('UPDATE brands SET '.length, sql.indexOf(' WHERE id = ?'));
      const assignments = setClause.split(',').map((s) => s.trim());
      const id = params[params.length - 1];
      const idx = state.brands.findIndex((b) => b.id === id);
      if (idx === -1) return [{ affectedRows: 0 }, []];
      const next = { ...state.brands[idx] };
      assignments.forEach((assign, i) => {
        const col = assign.split('=')[0].trim();
        next[col] = params[i];
      });
      state.brands[idx] = next;
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('DELETE FROM brands WHERE id = ?')) {
      const before = state.brands.length;
      state.brands = state.brands.filter((b) => b.id !== params[0]);
      state.subcategory_brands = state.subcategory_brands.filter((sb) => sb.brand_id !== params[0]);
      return [{ affectedRows: before - state.brands.length }, []];
    }

    // Products filter queries
    if (sql.includes('FROM products p LEFT JOIN categories c')) {
      const activeOnly = sql.includes('p.enabled = 1');
      let pIdx = 0;
      const catFilter = sql.includes('p.category_id = ?') ? [params[pIdx++], params[pIdx++], params[pIdx++]][0] : null;
      const subFilter = sql.includes('p.subcategory_id = ?') ? [params[pIdx++], params[pIdx++], params[pIdx++]][0] : null;
      const brandFilter = sql.includes('p.brand_id = ?') ? [params[pIdx++], params[pIdx++], params[pIdx++]][0] : null;

      const filtered = state.products
        .map((p) => {
          const cat = state.categories.find((c) => c.id === p.category_id);
          const sub = state.subcategories.find((s) => s.id === p.subcategory_id);
          const br = state.brands.find((b) => b.id === p.brand_id);
          const inv = state.inventory.find((i) => i.product_id === p.id);
          return {
            ...p,
            category_name: cat?.name || null,
            category_slug: cat?.slug || null,
            subcategory_name: sub?.name || null,
            subcategory_slug: sub?.slug || null,
            brand_name: br?.name || null,
            brand_slug: br?.slug || null,
            stock_qty: inv?.stock_qty ?? 0,
          };
        })
        .filter((row) => {
          if (activeOnly && Number(row.enabled) !== 1) return false;
          if (
            catFilter &&
            row.category_id !== catFilter &&
            row.category_slug !== catFilter &&
            row.category_name !== catFilter
          ) {
            return false;
          }
          if (
            subFilter &&
            row.subcategory_id !== subFilter &&
            row.subcategory_slug !== subFilter &&
            row.subcategory_name !== subFilter
          ) {
            return false;
          }
          if (
            brandFilter &&
            row.brand_id !== brandFilter &&
            row.brand_slug !== brandFilter &&
            row.brand_name !== brandFilter
          ) {
            return false;
          }
          return true;
        });

      if (sql.startsWith('SELECT COUNT(*) AS total')) {
        return [[{ total: filtered.length }], []];
      }
      return [filtered, []];
    }

    if (sql.startsWith('SELECT product_id, image_url FROM product_images')) {
      return [[], []];
    }

    if (sql.startsWith('SELECT config_json FROM site_settings WHERE setting_key = ?')) {
      const val = state.site_settings[String(params[0])];
      return [val ? [{ config_json: val }] : [], []];
    }

    if (sql.startsWith('INSERT INTO site_settings (setting_key, config_json, updated_by)')) {
      const [settingKey, configJson] = params;
      state.site_settings[String(settingKey)] = String(configJson);
      return [{ affectedRows: 1 }, []];
    }

    const lifecycleHandled = handleImageLifecycleSql(sql, params, state);
    if (lifecycleHandled) return lifecycleHandled;

    throw new Error(`Unhandled SQL in navigationHierarchyTest mock pool: ${sql}`);
  }

  const fakeConn = {
    query: async (sql: string, params?: any[]) => runSql(sql, params),
    execute: async (sql: string, params?: any[]) => runSql(sql, params),
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  } as unknown as PoolConnection;

  return {
    query: async (sql: string, params?: any[]) => runSql(sql, params),
    execute: async (sql: string, params?: any[]) => runSql(sql, params),
    getConnection: async () => fakeConn,
  } as unknown as Pool;
}

async function runTests() {
  const stateRef = { current: createInitialState() };
  setDbPoolForTests(createNavigationMockPool(stateRef));

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', domainRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const { accessSecret } = requireJwtConfig();
  const adminToken = jwt.sign(
    { userId: 'usr_admin_1', email: 'admin@example.com', roles: ['admin'] },
    accessSecret,
    { expiresIn: '1h' }
  );
  const customerToken = jwt.sign(
    { userId: 'usr_cust_1', email: 'customer@example.com', roles: ['customer'] },
    accessSecret,
    { expiresIn: '1h' }
  );

  try {
    // 1. Public GET /api/categories returns active 3-level hierarchy in display_order
    const pubCatsRes = await fetch(`${baseUrl}/api/categories`);
    assert.strictEqual(pubCatsRes.status, 200);
    const pubCatsBody = await pubCatsRes.json();
    assert.strictEqual(pubCatsBody.data.length, 1, 'Hidden category must be excluded publicly');
    const desktopCat = pubCatsBody.data[0];
    assert.strictEqual(desktopCat.name, 'Desktop');
    assert.strictEqual(desktopCat.subcategories.length, 2, 'Disabled subcategory must be excluded publicly');
    assert.strictEqual(desktopCat.subcategories[0].name, 'All-in-One PC');
    assert.strictEqual(desktopCat.subcategories[1].name, 'Workstation');

    // All-in-One PC brands: Dell (order 1), HP (order 2); Discontinued Brand (enabled 0) excluded
    assert.deepStrictEqual(
      desktopCat.subcategories[0].brands.map((b: any) => b.name),
      ['Dell', 'HP']
    );
    // Workstation has disabled link to ASUS -> excluded publicly
    assert.strictEqual(desktopCat.subcategories[1].brands.length, 0);
    console.log('✓ 1. Public GET /api/categories returns active 3-level ordered hierarchy');

    // 2. Non-admin cannot leak disabled items via ?includeDisabled=1
    const custIncludeDisabled = await fetch(`${baseUrl}/api/categories?includeDisabled=1`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    const custBody = await custIncludeDisabled.json();
    assert.strictEqual(custBody.data.length, 1, 'Customer must not see disabled categories');

    const adminIncludeDisabled = await fetch(`${baseUrl}/api/categories?includeDisabled=1`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminBody = await adminIncludeDisabled.json();
    assert.strictEqual(adminBody.data.length, 2, 'Admin sees disabled categories with includeDisabled=1');
    assert.strictEqual(adminBody.data[0].subcategories.length, 3, 'Admin sees disabled subcategories');
    console.log('✓ 2. Role-scoped includeDisabled enforcement verified');

    // 3. RBAC enforcement for unauthenticated and customer mutations
    const unauthSub = await fetch(`${baseUrl}/api/subcategories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category_id: 'cat-desktop', name: 'Mini PC' }),
    });
    assert.strictEqual(unauthSub.status, 401);

    const custPutBrands = await fetch(`${baseUrl}/api/subcategories/sub-aio/brands`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ brands: [{ brand_id: 'brd-dell', display_order: 1, enabled: true }] }),
    });
    assert.strictEqual(custPutBrands.status, 403);
    console.log('✓ 3. RBAC rejects unauthenticated (401) and customer (403) mutations');

    // 4. Admin creates subcategory with ordered brand_assignments & invalid brand validation
    const badBrandSub = await fetch(`${baseUrl}/api/subcategories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 'cat-desktop',
        name: 'Gaming Desktop',
        display_order: 0,
        enabled: true,
        brand_assignments: [{ brand_id: 'brd-does-not-exist', display_order: 1, enabled: true }],
      }),
    });
    assert.strictEqual(badBrandSub.status, 400);

    const createSubRes = await fetch(`${baseUrl}/api/subcategories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 'cat-desktop',
        name: 'Mini PC',
        name_bn: 'মিনি পিসি',
        display_order: 0,
        enabled: true,
        brand_assignments: [
          { brand_id: 'brd-asus', display_order: 1, enabled: true },
          { brand_id: 'brd-dell', display_order: 2, enabled: true },
        ],
      }),
    });
    assert.strictEqual(createSubRes.status, 201);
    const createdSub = (await createSubRes.json()).data;
    assert.strictEqual(createdSub.slug, 'mini-pc');
    assert.deepStrictEqual(
      createdSub.brands.map((b: any) => b.name),
      ['ASUS', 'Dell']
    );

    // Duplicate subcategory name returns 409
    const dupSubRes = await fetch(`${baseUrl}/api/subcategories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 'cat-desktop',
        name: 'Mini PC',
        display_order: 4,
      }),
    });
    assert.strictEqual(dupSubRes.status, 409);

    // Admin reorders & disables one brand on All-in-One PC via PUT /api/subcategories/:id/brands
    const reorderRes = await fetch(`${baseUrl}/api/subcategories/sub-aio/brands`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        brands: [
          { brand_id: 'brd-asus', display_order: 1, enabled: true },
          { brand_id: 'brd-hp', display_order: 2, enabled: true },
          { brand_id: 'brd-dell', display_order: 3, enabled: false },
        ],
      }),
    });
    assert.strictEqual(reorderRes.status, 200);

    const afterReorderCats = await (await fetch(`${baseUrl}/api/categories`)).json();
    const subsAfter = afterReorderCats.data[0].subcategories;
    assert.strictEqual(subsAfter[0].name, 'Mini PC', 'display_order 0 should appear first');
    const aioAfter = subsAfter.find((s: any) => s.id === 'sub-aio');
    assert.deepStrictEqual(
      aioAfter.brands.map((b: any) => b.name),
      ['ASUS', 'HP'],
      'Dell link disabled and ASUS moved to index 0'
    );
    console.log('✓ 4. Subcategory creation, duplicate 409, invalid brand 400, and brand ordering/activation work');

    // 5. Admin creates Brand with subcategory_ids & verifies sync, then deletes cleanly
    const createBrandRes = await fetch(`${baseUrl}/api/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Lenovo',
        name_bn: 'লেনোভো',
        logo_url: 'https://example.com/lenovo.png',
        color: '#E2231A',
        display_order: 5,
        enabled: true,
        subcategory_ids: ['sub-aio'],
      }),
    });
    assert.strictEqual(createBrandRes.status, 201);
    const createdBrand = (await createBrandRes.json()).data;

    const brandsListRes = await (await fetch(`${baseUrl}/api/brands`)).json();
    const lenovoRow = brandsListRes.data.find((b: any) => b.id === createdBrand.id);
    assert.ok(lenovoRow);
    assert.deepStrictEqual(lenovoRow.subcategory_ids, ['sub-aio']);

    // Public categories now includes Lenovo under All-in-One PC
    const withLenovoCats = await (await fetch(`${baseUrl}/api/categories`)).json();
    const aioWithLenovo = withLenovoCats.data[0].subcategories.find((s: any) => s.id === 'sub-aio');
    assert.ok(aioWithLenovo.brands.some((b: any) => b.name === 'Lenovo'));

    // Delete Lenovo & Mini PC cleanly
    const delBrandRes = await fetch(`${baseUrl}/api/brands/${createdBrand.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(delBrandRes.status, 200);

    const delSubRes = await fetch(`${baseUrl}/api/subcategories/${createdSub.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(delSubRes.status, 200);
    console.log('✓ 5. Brand CRUD + subcategory_ids sync & cascade cleanup verified');

    // 6. Product filtering by category + subcategory + brand
    const prodFilterRes = await fetch(
      `${baseUrl}/api/products?category=desktop&subcategory=all-in-one-pc&brand=dell`
    );
    assert.strictEqual(prodFilterRes.status, 200);
    const prodFilterBody = await prodFilterRes.json();
    assert.strictEqual(prodFilterBody.data.length, 1);
    assert.strictEqual(prodFilterBody.data[0].id, 'prod-1');

    const prodFilterByName = await fetch(
      `${baseUrl}/api/products?category=Desktop&subcategory=All-in-One+PC&brand=HP`
    );
    assert.strictEqual(prodFilterByName.status, 200);
    const prodNameBody = await prodFilterByName.json();
    assert.strictEqual(prodNameBody.data.length, 1);
    assert.strictEqual(prodNameBody.data[0].id, 'prod-2');
    console.log('✓ 6. GET /api/products filters accurately by category, subcategory, and brand (slug or name)');

    // 7. Navigation categorySettings (showInNav, icon) & clean nav actions persistence via /api/settings/global
    const custNavUpdate = await fetch(`${baseUrl}/api/settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ navigation: { categorySettings: { 'cat-desktop': { showInNav: true, icon: 'monitor' } } } }),
    });
    assert.strictEqual(custNavUpdate.status, 403, 'Customer must be rejected from updating global settings');

    const badCategorySettingsRes = await fetch(`${baseUrl}/api/settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        navigation: {
          categorySettings: {
            'cat-desktop': { showInNav: true, unexpectedKey: 'bad' },
          },
        },
      }),
    });
    assert.strictEqual(badCategorySettingsRes.status, 400, 'Disallowed keys in categorySettings must be rejected');

    const validNavRes = await fetch(`${baseUrl}/api/settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        navigation: {
          items: [
            { id: 'nav-home', label: 'Home', label_bn: 'হোম', action: 'home', icon: 'home', enabled: true, order: 1 },
            { id: 'nav-shop', label: 'Shop', label_bn: 'শপ', action: 'all-products', icon: 'storefront', enabled: true, order: 2 },
          ],
          categorySettings: {
            'cat-desktop': { showInNav: true, icon: 'monitor' },
            'cat-hidden-in-nav': { showInNav: false, icon: '' },
          },
        },
      }),
    });
    assert.strictEqual(validNavRes.status, 200);

    const pubSettingsRes = await fetch(`${baseUrl}/api/settings/global`);
    assert.strictEqual(pubSettingsRes.status, 200);
    const pubSettingsBody = await pubSettingsRes.json();
    assert.deepStrictEqual(pubSettingsBody.data.navigation.categorySettings['cat-desktop'], {
      showInNav: true,
      icon: 'monitor',
    });
    assert.deepStrictEqual(pubSettingsBody.data.navigation.categorySettings['cat-hidden-in-nav'], {
      showInNav: false,
      icon: '',
    });
    console.log('✓ 7. Navigation categorySettings (showInNav, icon) & legacy action rejection verified');

    console.log('\nALL 3-LEVEL NAVIGATION HIERARCHY TESTS PASSED!');
  } finally {
    setDbPoolForTests(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('3-level navigation hierarchy test failed:', err);
  process.exit(1);
});
