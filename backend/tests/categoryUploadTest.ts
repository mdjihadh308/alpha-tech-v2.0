import assert from 'node:assert';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { Pool, PoolConnection } from 'mysql2/promise';
import domainRouter from '../routes/domainRoutes.ts';
import { setDbPoolForTests } from '../config/db.ts';
import { env, requireJwtConfig } from '../config/env.ts';
import { getUploadsRootDir } from '../services/storageService.ts';
import { handleImageLifecycleSql } from './helpers/imageLifecycleMockSql.ts';

console.log('Running Alpha Tech Category Icon & Image Upload Test Suite...');

interface DbState {
  users: any[];
  roles: { id: string; name: string }[];
  user_roles: { user_id: string; role_id: string }[];
  categories: any[];
  subcategories: any[];
  products: any[];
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
        id: 'cat-existing',
        slug: 'laptops',
        name: 'Laptops',
        name_bn: 'ল্যাপটপ',
        image_url: 'https://example.com/laptop.png',
        cloudinary_public_id: null,
        bg_color: '#FFFFFF',
        text_color: '#0F172A',
        item_count: 1,
        display_order: 1,
        enabled: 1,
      },
    ],
    subcategories: [
      {
        id: 'sub-gaming-laptop',
        category_id: 'cat-existing',
        slug: 'gaming-laptops',
        name: 'Gaming Laptops',
        display_order: 1,
        enabled: 1,
      },
    ],
    products: [
      {
        id: 'prod-existing',
        category_id: 'cat-existing',
        name: 'AlphaBook Pro',
        enabled: 1,
      },
    ],
  };
}

function createCategoryMockPool(stateRef: { current: DbState }): Pool {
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

    // Categories queries
    if (sql.includes('FROM categories c LEFT JOIN products p')) {
      const activeOnly = sql.includes('WHERE c.enabled = 1');
      const rows = state.categories
        .filter((c) => (!activeOnly ? true : Number(c.enabled) === 1))
        .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0))
        .map((c) => ({
          ...c,
          product_count: state.products.filter(
            (p) => p.category_id === c.id && Number(p.enabled) === 1
          ).length,
        }));
      return [rows, []];
    }

    if (sql.startsWith('SELECT id, image_url, cloudinary_public_id FROM categories WHERE id = ?')) {
      const c = state.categories.find((row) => row.id === params[0]);
      return [c ? [c] : [], []];
    }

    if (sql.startsWith('SELECT id, cloudinary_public_id FROM categories WHERE id = ?')) {
      const c = state.categories.find((row) => row.id === params[0]);
      return [c ? [c] : [], []];
    }

    if (sql.startsWith('SELECT * FROM categories WHERE id = ?')) {
      const c = state.categories.find((row) => row.id === params[0]);
      return [c ? [c] : [], []];
    }

    if (sql.startsWith('INSERT INTO categories ')) {
      const [id, slug, name, name_bn, image_url, cloudinary_public_id, bg_color, text_color, display_order, enabled] = params;
      const dup = state.categories.some(
        (c) => c.slug.toLowerCase() === String(slug).toLowerCase() || c.name.toLowerCase() === String(name).toLowerCase()
      );
      if (dup) {
        const err: any = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      state.categories.push({
        id,
        slug,
        name,
        name_bn,
        image_url,
        cloudinary_public_id,
        bg_color,
        text_color,
        item_count: 0,
        display_order,
        enabled,
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE categories SET ')) {
      const setClause = sql.slice('UPDATE categories SET '.length, sql.indexOf(' WHERE id = ?'));
      const assignments = setClause.split(',').map((s) => s.trim());
      const id = params[params.length - 1];
      const idx = state.categories.findIndex((c) => c.id === id);
      if (idx === -1) return [{ affectedRows: 0 }, []];

      const next = { ...state.categories[idx] };
      assignments.forEach((assign, i) => {
        const col = assign.split('=')[0].trim();
        next[col] = params[i];
      });

      const dup = state.categories.some(
        (c, i) =>
          i !== idx &&
          (c.slug.toLowerCase() === String(next.slug).toLowerCase() ||
            c.name.toLowerCase() === String(next.name).toLowerCase())
      );
      if (dup) {
        const err: any = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }

      state.categories[idx] = next;
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM products WHERE category_id = ?')) {
      const cnt = state.products.filter((p) => p.category_id === params[0]).length;
      return [[{ cnt }], []];
    }

    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM subcategories WHERE category_id = ?')) {
      const cnt = state.subcategories.filter((s) => s.category_id === params[0]).length;
      return [[{ cnt }], []];
    }

    if (sql.startsWith('SELECT * FROM subcategories')) {
      const activeOnly = sql.includes('WHERE enabled = 1');
      const rows = state.subcategories.filter((s) => (!activeOnly ? true : Number(s.enabled) === 1));
      return [rows, []];
    }

    if (sql.includes('FROM subcategory_brands sb')) {
      return [[], []];
    }

    if (sql.startsWith('DELETE FROM categories WHERE id = ?')) {
      const before = state.categories.length;
      state.categories = state.categories.filter((c) => c.id !== params[0]);
      return [{ affectedRows: state.categories.length < before ? 1 : 0 }, []];
    }

    const lifecycleHandled = handleImageLifecycleSql(sql, params, state);
    if (lifecycleHandled) return lifecycleHandled;

    throw new Error(`Unhandled SQL in categoryUploadTest mock pool: ${sql}`);
  }

  const fakeConn = {
    query: async (sql: string, params?: any[]) => runSql(sql, params),
    execute: async (sql: string, params?: any[]) => runSql(sql, params),
    beginTransaction: async () => undefined,
    commit: async () => undefined,
    rollback: async () => undefined,
    release: () => undefined,
  } as unknown as PoolConnection;

  return {
    query: async (sql: string, params?: any[]) => runSql(sql, params),
    execute: async (sql: string, params?: any[]) => runSql(sql, params),
    getConnection: async () => fakeConn,
    end: async () => undefined,
  } as unknown as Pool;
}

// Valid minimal image buffers matching magic-byte signatures
function createValidPngBuffer(extraPaddingBytes = 0): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
  return extraPaddingBytes > 0 ? Buffer.concat([sig, Buffer.alloc(extraPaddingBytes, 0x41)]) : sig;
}

function createValidWebpBuffer(): Buffer {
  return Buffer.from([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
}

function buildToken(userId: string, role: 'customer' | 'admin') {
  const { accessSecret } = requireJwtConfig();
  return jwt.sign({ userId, email: `${userId}@example.com`, roles: [role] }, accessSecret, { expiresIn: '15m' });
}

async function runTests() {
  const stateRef = { current: createInitialState() };
  setDbPoolForTests(createCategoryMockPool(stateRef));

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', domainRouter);
  app.use(
    '/uploads',
    express.static(getUploadsRootDir(), {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const adminToken = buildToken('usr_admin_1', 'admin');
  const customerToken = buildToken('usr_cust_1', 'customer');
  const uploadedFilesToCleanup: string[] = [];

  try {
    // TEST 9a: Unauthorized upload rejection (no auth -> 401)
    {
      const form = new FormData();
      form.append('folder', 'categories');
      form.append('file', new Blob([createValidPngBuffer()], { type: 'image/png' }), 'icon.png');
      const res = await fetch(`${baseUrl}/api/uploads`, { method: 'POST', body: form });
      assert.strictEqual(res.status, 401, 'Unauthenticated upload must return 401');
      console.log('✓ Test 9a: Unauthenticated upload rejected (401)');
    }

    // TEST 9b: Non-admin upload to categories folder rejected (403)
    {
      const form = new FormData();
      form.append('folder', 'categories');
      form.append('file', new Blob([createValidPngBuffer()], { type: 'image/png' }), 'icon.png');
      const res = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: form,
      });
      assert.strictEqual(res.status, 403, 'Customer upload to categories folder must return 403');
      console.log('✓ Test 9b: Customer upload to categories rejected (403)');
    }

    // TEST 9c: Non-admin category creation rejected (403)
    {
      const res = await fetch(`${baseUrl}/api/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({ name: 'Unauthorized Cat' }),
      });
      assert.strictEqual(res.status, 403, 'Customer category creation must return 403');
      console.log('✓ Test 9c: Customer category CRUD mutation rejected (403)');
    }

    // TEST 8a: Reject SVG upload (XSS vector)
    {
      const form = new FormData();
      form.append('folder', 'categories');
      form.append(
        'file',
        new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], {
          type: 'image/svg+xml',
        }),
        'evil.svg'
      );
      const res = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form,
      });
      assert.strictEqual(res.status, 400, 'SVG upload must be rejected with 400');
      console.log('✓ Test 8a: SVG upload rejected (400)');
    }

    // TEST 8b: Reject spoofed .png containing HTML/SVG instead of PNG magic bytes
    {
      const form = new FormData();
      form.append('folder', 'categories');
      form.append(
        'file',
        new Blob(['<html><body>not a png</body></html>'], { type: 'image/png' }),
        'spoofed.png'
      );
      const res = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form,
      });
      assert.strictEqual(res.status, 400, 'Spoofed PNG content must be rejected with 400');
      const body: any = await res.json();
      assert.strictEqual(body.error?.code, 'INVALID_FILE_CONTENT');
      console.log('✓ Test 8b: Spoofed PNG magic bytes rejected (400 INVALID_FILE_CONTENT)');
    }

    // TEST 8c: Reject oversized upload (> configured UPLOAD_MAX_FILE_SIZE_MB)
    {
      const prevMax = env.UPLOAD_MAX_FILE_SIZE_MB;
      (env as any).UPLOAD_MAX_FILE_SIZE_MB = 0.001; // ~1 KB limit for test
      try {
        const form = new FormData();
        form.append('folder', 'categories');
        form.append('file', new Blob([createValidPngBuffer(4096)], { type: 'image/png' }), 'big.png');
        const res = await fetch(`${baseUrl}/api/uploads`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: form,
        });
        assert.strictEqual(res.status, 400, 'Oversized upload must return 400');
        const body: any = await res.json();
        assert.strictEqual(body.error?.code, 'FILE_TOO_LARGE');
        console.log('✓ Test 8c: Oversized image rejected dynamically via UPLOAD_MAX_FILE_SIZE_MB (400 FILE_TOO_LARGE)');
      } finally {
        (env as any).UPLOAD_MAX_FILE_SIZE_MB = prevMax;
      }
    }

    // TEST 8d: Reject unsafe javascript: URL scheme on category create
    {
      const res = await fetch(`${baseUrl}/api/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name: 'Bad URL Cat', image_url: 'javascript:alert(1)' }),
      });
      assert.strictEqual(res.status, 400, 'javascript: URL must be rejected');
      console.log('✓ Test 8d: Unsafe javascript: image_url rejected (400)');
    }

    // TEST 1: Create category WITH uploaded image + verify static serving
    let createdWithImageId = '';
    let firstUploadedUrl = '';
    let firstLocalPath = '';
    {
      const form = new FormData();
      form.append('folder', 'categories');
      form.append('file', new Blob([createValidPngBuffer()], { type: 'image/png' }), 'gpu-icon.png');
      const uploadRes = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form,
      });
      assert.strictEqual(uploadRes.status, 201, 'Admin PNG upload must succeed (201)');
      const uploadBody: any = await uploadRes.json();
      assert.ok(uploadBody.url.startsWith('/uploads/categories/'), 'Uploaded URL should use storage path');
      firstUploadedUrl = uploadBody.url;
      firstLocalPath = path.join(getUploadsRootDir(), uploadBody.public_id.replace('local:', ''));
      uploadedFilesToCleanup.push(firstLocalPath);

      // Verify uploaded image is served back statically with nosniff header
      const imgFetch = await fetch(`${baseUrl}${firstUploadedUrl}`);
      assert.strictEqual(imgFetch.status, 200, 'Uploaded image must be served cleanly via /uploads');
      assert.strictEqual(imgFetch.headers.get('x-content-type-options'), 'nosniff');

      const createRes = await fetch(`${baseUrl}/api/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: 'Graphics Cards',
          name_bn: 'গ্রাফিক্স কার্ড',
          image_url: firstUploadedUrl,
          cloudinary_public_id: uploadBody.public_id,
          display_order: 2,
          enabled: true,
        }),
      });
      assert.strictEqual(createRes.status, 201, 'Create category with image must succeed (201)');
      const createBody: any = await createRes.json();
      createdWithImageId = createBody.data.id;
      assert.strictEqual(createBody.data.image_url, firstUploadedUrl);
      console.log('✓ Test 1: Create category with uploaded image passed');
    }

    // TEST 2: Create category WITHOUT image
    let createdWithoutImageId = '';
    {
      const res = await fetch(`${baseUrl}/api/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: 'Cables & Adapters',
          display_order: 3,
          enabled: true,
        }),
      });
      assert.strictEqual(res.status, 201, 'Create category without image must succeed (201)');
      const body: any = await res.json();
      createdWithoutImageId = body.data.id;
      assert.strictEqual(body.data.image_url, null);
      assert.strictEqual(body.data.slug, 'cables-adapters');
      console.log('✓ Test 2: Create category without image passed');
    }

    // TEST 3: Edit category name (preserving image)
    {
      const res = await fetch(`${baseUrl}/api/categories/${createdWithImageId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name: 'Graphics Cards Pro' }),
      });
      assert.strictEqual(res.status, 200);
      const body: any = await res.json();
      assert.strictEqual(body.data.name, 'Graphics Cards Pro');
      assert.strictEqual(body.data.image_url, firstUploadedUrl, 'Image URL must remain intact when only name edited');
      console.log('✓ Test 3: Edit category name passed');
    }

    // TEST 4: Replace category image + verify old file cleaned up
    let secondUploadedUrl = '';
    let secondLocalPath = '';
    {
      const form = new FormData();
      form.append('folder', 'categories');
      form.append('file', new Blob([createValidWebpBuffer()], { type: 'image/webp' }), 'gpu-new.webp');
      const uploadRes = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form,
      });
      assert.strictEqual(uploadRes.status, 201);
      const uploadBody: any = await uploadRes.json();
      secondUploadedUrl = uploadBody.url;
      secondLocalPath = path.join(getUploadsRootDir(), uploadBody.public_id.replace('local:', ''));
      uploadedFilesToCleanup.push(secondLocalPath);

      const updateRes = await fetch(`${baseUrl}/api/categories/${createdWithImageId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          image_url: secondUploadedUrl,
          cloudinary_public_id: uploadBody.public_id,
        }),
      });
      assert.strictEqual(updateRes.status, 200);
      const updateBody: any = await updateRes.json();
      assert.strictEqual(updateBody.data.image_url, secondUploadedUrl);

      let oldExists = true;
      try {
        await fs.access(firstLocalPath);
      } catch {
        oldExists = false;
      }
      assert.strictEqual(oldExists, false, 'Previous local file should be cleaned up upon image replacement');
      console.log('✓ Test 4: Replace category image & clean up old asset passed');
    }

    // TEST 5: Delete category image (set image_url = null)
    {
      const res = await fetch(`${baseUrl}/api/categories/${createdWithImageId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ image_url: null }),
      });
      assert.strictEqual(res.status, 200);
      const body: any = await res.json();
      assert.strictEqual(body.data.image_url, null);
      assert.strictEqual(body.data.cloudinary_public_id, null);

      let secondExists = true;
      try {
        await fs.access(secondLocalPath);
      } catch {
        secondExists = false;
      }
      assert.strictEqual(secondExists, false, 'Deleted image file should be cleaned up from disk');
      console.log('✓ Test 5: Delete category image passed');
    }

    // TEST 6 & 7: Activate/deactivate category & verify storefront API reflects updates
    {
      const deactRes = await fetch(`${baseUrl}/api/categories/${createdWithoutImageId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabled: false }),
      });
      assert.strictEqual(deactRes.status, 200);

      const publicRes = await fetch(`${baseUrl}/api/categories`);
      const publicBody: any = await publicRes.json();
      assert.strictEqual(publicRes.status, 200);
      assert.ok(
        !publicBody.data.some((c: any) => c.id === createdWithoutImageId),
        'Deactivated category must NOT appear on public storefront API'
      );
      assert.ok(
        publicBody.data.some((c: any) => c.id === createdWithImageId && c.name === 'Graphics Cards Pro'),
        'Edited active category must appear on public storefront API'
      );

      const adminRes = await fetch(`${baseUrl}/api/categories?includeDisabled=1`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const adminBody: any = await adminRes.json();
      assert.ok(
        adminBody.data.some((c: any) => c.id === createdWithoutImageId),
        'Admin query with includeDisabled=1 must still see deactivated category'
      );

      const actRes = await fetch(`${baseUrl}/api/categories/${createdWithoutImageId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabled: true }),
      });
      assert.strictEqual(actRes.status, 200);

      const publicAfterRes = await fetch(`${baseUrl}/api/categories`);
      const publicAfterBody: any = await publicAfterRes.json();
      assert.ok(
        publicAfterBody.data.some((c: any) => c.id === createdWithoutImageId),
        'Re-activated category must appear on public storefront API'
      );
      console.log('✓ Test 6 & 7: Activate/deactivate & storefront sync passed');
    }

    // TEST SAFE DELETE: Linked category blocked (409), unlinked deleted (200)
    {
      const blockedDel = await fetch(`${baseUrl}/api/categories/cat-existing`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(blockedDel.status, 409, 'Deleting category with linked products/subcategories must return 409');
      const blockedBody: any = await blockedDel.json();
      assert.strictEqual(blockedBody.error?.code, 'CATEGORY_IN_USE');

      const safeDel = await fetch(`${baseUrl}/api/categories/${createdWithoutImageId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(safeDel.status, 200, 'Deleting unlinked category must succeed');
      console.log('✓ Safe Delete Guard: Linked category blocked (409), unlinked deleted (200)');
    }

    console.log('\nALL CATEGORY ICON & IMAGE UPLOAD TESTS PASSED!');
  } finally {
    setDbPoolForTests(null);
    server.close();
    for (const filePath of uploadedFilesToCleanup) {
      await fs.unlink(filePath).catch(() => undefined);
    }
    await fs.rm(path.join(getUploadsRootDir(), 'categories'), { recursive: true, force: true }).catch(() => undefined);
  }
}

runTests().catch((err) => {
  console.error('Category upload test suite failed:', err);
  process.exit(1);
});
