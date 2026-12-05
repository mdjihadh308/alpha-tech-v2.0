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
import { requireJwtConfig } from '../config/env.ts';
import { getUploadsRootDir } from '../services/storageService.ts';
import { handleImageLifecycleSql } from './helpers/imageLifecycleMockSql.ts';

console.log('Running Alpha Tech Dynamic Banner Management Test Suite...');

interface DbState {
  users: any[];
  roles: { id: string; name: string }[];
  user_roles: { user_id: string; role_id: string }[];
  banners: any[];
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
    banners: [],
  };
}

function createBannerMockPool(stateRef: { current: DbState }): Pool {
  const posRank: Record<string, number> = { main_slider: 1, side_top: 2, side_bottom: 3 };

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

    if (sql.startsWith('SELECT * FROM banners')) {
      if (sql.includes('WHERE id = ?')) {
        const b = state.banners.find((row) => row.id === params[0]);
        return [b ? [b] : [], []];
      }
      const activeOnly = sql.includes('WHERE enabled = 1');
      const rows = state.banners
        .filter((b) => (!activeOnly ? true : Number(b.enabled) === 1))
        .sort((a, b) => {
          const pDiff = (posRank[a.position] ?? 9) - (posRank[b.position] ?? 9);
          if (pDiff !== 0) return pDiff;
          return Number(a.display_order || 0) - Number(b.display_order || 0);
        });
      return [rows, []];
    }

    if (sql.startsWith('SELECT id, image_url, cloudinary_public_id FROM banners WHERE id = ?')) {
      const b = state.banners.find((row) => row.id === params[0]);
      return [b ? [b] : [], []];
    }

    if (sql.startsWith('SELECT id, cloudinary_public_id FROM banners WHERE id = ?')) {
      const b = state.banners.find((row) => row.id === params[0]);
      return [b ? [b] : [], []];
    }

    if (sql.startsWith('INSERT INTO banners')) {
      const [
        id,
        title,
        title_bn,
        subtitle,
        subtitle_bn,
        badge_text,
        badge_text_bn,
        discount_text,
        discount_text_bn,
        button_text,
        button_text_bn,
        image_url,
        cloudinary_public_id,
        position,
        category_id,
        destination_url,
        open_in_new_tab,
        display_order,
        enabled,
      ] = params;
      state.banners.push({
        id,
        title,
        title_bn,
        subtitle,
        subtitle_bn,
        badge_text,
        badge_text_bn,
        discount_text,
        discount_text_bn,
        button_text,
        button_text_bn,
        image_url,
        cloudinary_public_id,
        position,
        category_id,
        destination_url,
        open_in_new_tab,
        display_order,
        enabled,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE banners SET ')) {
      const setClause = sql.slice('UPDATE banners SET '.length, sql.indexOf(' WHERE id = ?'));
      const assignments = setClause.split(',').map((s) => s.trim());
      const id = params[params.length - 1];
      const idx = state.banners.findIndex((b) => b.id === id);
      if (idx === -1) return [{ affectedRows: 0 }, []];
      const next = { ...state.banners[idx] };
      assignments.forEach((assign, i) => {
        const col = assign.split('=')[0].trim();
        next[col] = params[i];
      });
      next.updated_at = new Date().toISOString();
      state.banners[idx] = next;
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('DELETE FROM banners WHERE id = ?')) {
      const before = state.banners.length;
      state.banners = state.banners.filter((b) => b.id !== params[0]);
      return [{ affectedRows: state.banners.length < before ? 1 : 0 }, []];
    }

    const lifecycleHandled = handleImageLifecycleSql(sql, params, state);
    if (lifecycleHandled) return lifecycleHandled;

    throw new Error(`Unhandled SQL in bannerManagementTest mock pool: ${sql}`);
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

function createValidPngBuffer(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
}

function createValidWebpBuffer(): Buffer {
  return Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
  ]);
}

function buildToken(userId: string, role: 'customer' | 'admin') {
  const { accessSecret } = requireJwtConfig();
  return jwt.sign({ userId, email: `${userId}@example.com`, roles: [role] }, accessSecret, {
    expiresIn: '15m',
  });
}

async function runTests() {
  const stateRef = { current: createInitialState() };
  setDbPoolForTests(createBannerMockPool(stateRef));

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
    // 1. Authorization Checks
    {
      const unauthCreate = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'NoAuth', image_url: '/banners/hero-workstation.jpg' }),
      });
      assert.strictEqual(unauthCreate.status, 401, 'Unauthenticated banner create must return 401');

      const custUploadForm = new FormData();
      custUploadForm.append('folder', 'banners');
      custUploadForm.append('file', new Blob([createValidPngBuffer()], { type: 'image/png' }), 'ban.png');
      const custUpload = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: custUploadForm,
      });
      assert.strictEqual(custUpload.status, 403, 'Customer banner upload must return 403');

      const custCreate = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({ title: 'Cust', image_url: '/banners/hero-workstation.jpg' }),
      });
      assert.strictEqual(custCreate.status, 403, 'Customer banner create must return 403');
      console.log('✓ Test 1: Admin authorization checks (401/403) passed');
    }

    // 2. URL & Upload Security Validation
    {
      const badDest = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: 'Bad Link',
          image_url: '/banners/hero-workstation.jpg',
          destination_url: 'javascript:alert(1)',
        }),
      });
      assert.strictEqual(badDest.status, 400, 'javascript: destination_url must be rejected');

      const badImg = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: 'Bad Image',
          image_url: 'data:image/svg+xml,<svg/>',
        }),
      });
      assert.strictEqual(badImg.status, 400, 'data: image_url must be rejected');

      const svgForm = new FormData();
      svgForm.append('folder', 'banners');
      svgForm.append('file', new Blob(['<svg></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
      const badSvgUpload = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: svgForm,
      });
      assert.strictEqual(badSvgUpload.status, 400, 'SVG upload must be rejected');
      console.log('✓ Test 2: Unsafe destination_url, image_url & SVG upload validation passed');
    }

    // 3. Upload banner image + create Main Slider, Side Top, Side Bottom banners
    let mainBannerId = '';
    let sideTopBannerId = '';
    let firstUploadPath = '';
    let firstUploadUrl = '';
    {
      const form = new FormData();
      form.append('folder', 'banners');
      form.append('file', new Blob([createValidPngBuffer()], { type: 'image/png' }), 'hero-slide.png');
      const uploadRes = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form,
      });
      assert.strictEqual(uploadRes.status, 201);
      const uploadBody: any = await uploadRes.json();
      firstUploadUrl = uploadBody.url;
      assert.ok(firstUploadUrl.startsWith('/uploads/banners/'));
      firstUploadPath = path.join(getUploadsRootDir(), uploadBody.public_id.replace('local:', ''));
      uploadedFilesToCleanup.push(firstUploadPath);

      const createMain = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: 'Summer Workstation Deals',
          position: 'main_slider',
          image_url: firstUploadUrl,
          cloudinary_public_id: uploadBody.public_id,
          destination_url: '/daily-deals',
          open_in_new_tab: false,
          display_order: 2,
          enabled: true,
        }),
      });
      assert.strictEqual(createMain.status, 201);
      const mainBody: any = await createMain.json();
      mainBannerId = mainBody.data.id;
      assert.strictEqual(mainBody.data.position, 'main_slider');
      assert.strictEqual(mainBody.data.destination_url, '/daily-deals');

      const createSideTop = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: 'External Promo Partner',
          position: 'side_top',
          image_url: '/banners/side-mechanical-gear.jpg',
          destination_url: 'https://alphatech.example.com/promo',
          open_in_new_tab: true,
          display_order: 1,
          enabled: true,
        }),
      });
      assert.strictEqual(createSideTop.status, 201);
      const sideTopBody: any = await createSideTop.json();
      sideTopBannerId = sideTopBody.data.id;
      assert.strictEqual(sideTopBody.data.position, 'side_top');
      assert.strictEqual(Number(sideTopBody.data.open_in_new_tab), 1);

      const createFirstOrderMain = await fetch(`${baseUrl}/api/banners`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: 'Priority First Slide',
          position: 'main_slider',
          image_url: '/banners/hero-rtx-gpu.jpg',
          destination_url: '/all-products',
          open_in_new_tab: false,
          display_order: 1,
          enabled: true,
        }),
      });
      assert.strictEqual(createFirstOrderMain.status, 201);
      console.log('✓ Test 3: Banner image upload & create across positions passed');
    }

    // 4. Ordering & Public vs Disabled Filtering
    {
      // Deactivate sideTopBanner
      const deactRes = await fetch(`${baseUrl}/api/banners/${sideTopBannerId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabled: false }),
      });
      assert.strictEqual(deactRes.status, 200);

      // Public query returns only enabled banners, ordered by position & display_order
      const publicRes = await fetch(`${baseUrl}/api/banners`);
      assert.strictEqual(publicRes.status, 200);
      const publicBody: any = await publicRes.json();
      assert.strictEqual(publicBody.data.length, 2, 'Inactive banner must be excluded from public API');
      assert.strictEqual(publicBody.data[0].title, 'Priority First Slide', 'Order #1 must precede Order #2');
      assert.strictEqual(publicBody.data[1].title, 'Summer Workstation Deals');

      // Customer trying includeDisabled=1 must NOT see disabled banners
      const custDisRes = await fetch(`${baseUrl}/api/banners?includeDisabled=1`, {
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      const custDisBody: any = await custDisRes.json();
      assert.strictEqual(custDisBody.data.length, 2, 'Customer cannot bypass active filter');

      // Admin with includeDisabled=1 sees all 3
      const adminRes = await fetch(`${baseUrl}/api/banners?includeDisabled=1`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const adminBody: any = await adminRes.json();
      assert.strictEqual(adminBody.data.length, 3, 'Admin includeDisabled=1 returns active + inactive banners');
      console.log('✓ Test 4: Position/order sorting & active/inactive filtering passed');
    }

    // 5. Image Replacement & Cleanup + Edit Banner Fields
    let secondUploadPath = '';
    {
      const form = new FormData();
      form.append('folder', 'banners');
      form.append('file', new Blob([createValidWebpBuffer()], { type: 'image/webp' }), 'hero-replaced.webp');
      const uploadRes = await fetch(`${baseUrl}/api/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form,
      });
      assert.strictEqual(uploadRes.status, 201);
      const uploadBody: any = await uploadRes.json();
      secondUploadPath = path.join(getUploadsRootDir(), uploadBody.public_id.replace('local:', ''));
      uploadedFilesToCleanup.push(secondUploadPath);

      const editRes = await fetch(`${baseUrl}/api/banners/${mainBannerId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: 'Updated Workstation Sale',
          position: 'side_bottom',
          destination_url: '/contact-us',
          open_in_new_tab: true,
          image_url: uploadBody.url,
          cloudinary_public_id: uploadBody.public_id,
        }),
      });
      assert.strictEqual(editRes.status, 200);
      const editBody: any = await editRes.json();
      assert.strictEqual(editBody.data.title, 'Updated Workstation Sale');
      assert.strictEqual(editBody.data.position, 'side_bottom');
      assert.strictEqual(editBody.data.destination_url, '/contact-us');
      assert.strictEqual(Number(editBody.data.open_in_new_tab), 1);

      let oldExists = true;
      try {
        await fs.access(firstUploadPath);
      } catch {
        oldExists = false;
      }
      assert.strictEqual(oldExists, false, 'Replaced banner image must be cleaned up from disk');
      console.log('✓ Test 5: Banner edit, image replacement & old asset cleanup passed');
    }

    // 6. Delete Banner & Asset Cleanup
    {
      const delRes = await fetch(`${baseUrl}/api/banners/${mainBannerId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(delRes.status, 200);

      let secondExists = true;
      try {
        await fs.access(secondUploadPath);
      } catch {
        secondExists = false;
      }
      assert.strictEqual(secondExists, false, 'Deleted banner image must be cleaned up from disk');
      console.log('✓ Test 6: Banner deletion & disk cleanup passed');
    }

    console.log('\nALL DYNAMIC BANNER MANAGEMENT API TESTS PASSED!');
  } finally {
    setDbPoolForTests(null);
    server.close();
    for (const filePath of uploadedFilesToCleanup) {
      await fs.unlink(filePath).catch(() => undefined);
    }
    await fs.rm(path.join(getUploadsRootDir(), 'banners'), { recursive: true, force: true }).catch(() => undefined);
  }
}

runTests().catch((err) => {
  console.error('Banner management test suite failed:', err);
  process.exit(1);
});
