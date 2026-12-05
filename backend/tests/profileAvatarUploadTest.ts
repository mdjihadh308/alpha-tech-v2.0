import assert from 'node:assert';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { Pool, PoolConnection } from 'mysql2/promise';
import authRouter from '../routes/authRoutes.ts';
import { setDbPoolForTests } from '../config/db.ts';
import { requireJwtConfig } from '../config/env.ts';
import {
  extractManagedAvatarPublicId,
  getUploadsRootDir,
  isPrivateUploadPath,
} from '../services/storageService.ts';
import { validateProfileAvatarFile } from '../../src/lib/uploadClient.ts';
import { handleImageLifecycleSql } from './helpers/imageLifecycleMockSql.ts';

console.log('Running Alpha Tech Profile Image Upload Security & Flow Test Suite...');

interface DbState {
  users: any[];
  roles: { id: string; name: string }[];
  user_roles: { user_id: string; role_id: string }[];
  refresh_tokens: any[];
}

async function createInitialState(): Promise<DbState> {
  const passwordHash = await bcrypt.hash('TestPass123!', 10);
  return {
    users: [
      {
        id: 'usr_cust_a',
        name: 'Customer Alpha',
        email: 'alpha@example.com',
        phone: '01711000001',
        password_hash: passwordHash,
        avatar_url: null,
        status: 'active',
        email_verified: 1,
        total_orders: 0,
        total_spent: 0,
        last_login_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_cust_b',
        name: 'Customer Beta',
        email: 'beta@example.com',
        phone: '01711000002',
        password_hash: passwordHash,
        avatar_url: '/uploads/avatar/keep-beta-safe.png',
        status: 'active',
        email_verified: 1,
        total_orders: 0,
        total_spent: 0,
        last_login_at: null,
        created_at: new Date().toISOString(),
      },
    ],
    roles: [{ id: 'role-customer', name: 'customer' }],
    user_roles: [
      { user_id: 'usr_cust_a', role_id: 'role-customer' },
      { user_id: 'usr_cust_b', role_id: 'role-customer' },
    ],
    refresh_tokens: [],
  };
}

function createProfileMockPool(stateRef: { current: DbState }): Pool {
  function runSql(sqlRaw: string, params: any[] = []): [any, any[]] {
    const sql = sqlRaw.replace(/\s+/g, ' ').trim();
    const state = stateRef.current;

    if (sql.startsWith('SELECT 1')) return [[{ ping: 1 }], []];

    if (sql.includes('FROM users u LEFT JOIN user_roles') && sql.includes('WHERE u.id = ?')) {
      const u = state.users.find((row) => row.id === params[0]);
      if (!u) return [[], []];
      const roles = state.user_roles
        .filter((ur) => ur.user_id === u.id)
        .map((ur) => state.roles.find((r) => r.id === ur.role_id)?.name)
        .filter(Boolean)
        .join(',');
      return [[{ ...u, role_names: roles }], []];
    }

    if (sql.includes('FROM users u LEFT JOIN user_roles') && sql.includes('WHERE u.email = ?')) {
      const u = state.users.find((row) => row.email === params[0]);
      if (!u) return [[], []];
      const roles = state.user_roles
        .filter((ur) => ur.user_id === u.id)
        .map((ur) => state.roles.find((r) => r.id === ur.role_id)?.name)
        .filter(Boolean)
        .join(',');
      return [[{ ...u, role_names: roles }], []];
    }

    if (sql.startsWith('SELECT id, avatar_url FROM users WHERE id = ?')) {
      const u = state.users.find((row) => row.id === params[0]);
      return [u ? [{ id: u.id, avatar_url: u.avatar_url }] : [], []];
    }

    if (sql.startsWith('SELECT id FROM users WHERE phone = ? AND id <> ?')) {
      const found = state.users.filter((u) => u.phone === params[0] && u.id !== params[1]);
      return [found.map((u) => ({ id: u.id })), []];
    }

    if (
      sql.startsWith('SELECT id, name, email, phone, avatar_url, status, email_verified, total_orders, total_spent') &&
      sql.includes('FROM users WHERE id = ?')
    ) {
      const u = state.users.find((row) => row.id === params[0]);
      return [u ? [u] : [], []];
    }

    if (sql.startsWith('UPDATE users SET last_login_at = NOW() WHERE id = ?')) {
      const u = state.users.find((row) => row.id === params[0]);
      if (u) u.last_login_at = new Date().toISOString();
      return [{ affectedRows: u ? 1 : 0 }, []];
    }

    if (sql.startsWith('INSERT INTO refresh_tokens')) {
      state.refresh_tokens.push({ id: params[0], user_id: params[1], token_hash: params[2] });
      return [{ affectedRows: 1 }, []];
    }

    if (sql.startsWith('UPDATE users SET avatar_url = NULL WHERE id = ?')) {
      const u = state.users.find((row) => row.id === params[0]);
      if (u) u.avatar_url = null;
      return [{ affectedRows: u ? 1 : 0 }, []];
    }

    if (sql.startsWith('UPDATE users SET avatar_url = ? WHERE id = ?')) {
      const u = state.users.find((row) => row.id === params[1]);
      if (u) u.avatar_url = params[0];
      return [{ affectedRows: u ? 1 : 0 }, []];
    }

    if (sql.startsWith('UPDATE users SET ') && sql.includes('WHERE id = ?')) {
      const userId = params[params.length - 1];
      const u = state.users.find((row) => row.id === userId);
      if (!u) return [{ affectedRows: 0 }, []];
      const setPart = sql.slice('UPDATE users SET '.length, sql.indexOf(' WHERE id = ?'));
      const assignments = setPart.split(',').map((s) => s.trim());
      assignments.forEach((assign, idx) => {
        const col = assign.split('=')[0].trim();
        u[col] = params[idx];
      });
      return [{ affectedRows: 1 }, []];
    }

    const lifecycleHandled = handleImageLifecycleSql(sql, params, state);
    if (lifecycleHandled) return lifecycleHandled;

    throw new Error(`Unhandled SQL in profileAvatarUploadTest: ${sql}`);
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
    execute: (async (sql: string, params?: any[]) => runSql(sql, params || [])) as any,
    query: (async (sql: string, params?: any[]) => runSql(sql, params || [])) as any,
    getConnection: async () => fakeConn,
  } as unknown as Pool;
}

function createValidJpegBuffer(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0xff, 0xd9,
  ]);
}

function createValidPngBuffer(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00,
  ]);
}

function createValidWebpBuffer(): Buffer {
  return Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c,
  ]);
}

async function main() {
  const stateRef = { current: await createInitialState() };
  setDbPoolForTests(createProfileMockPool(stateRef));

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRouter);
  app.use('/uploads', (req, res, next) => {
    if (isPrivateUploadPath(req.path)) {
      return res.status(404).json({ success: false });
    }
    return next();
  });
  app.use('/uploads', express.static(getUploadsRootDir(), { dotfiles: 'deny', index: false }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const { accessSecret } = requireJwtConfig();
  const custAToken = jwt.sign(
    { userId: 'usr_cust_a', email: 'alpha@example.com', roles: ['customer'] },
    accessSecret,
    { expiresIn: '15m' }
  );
  const filesToCleanup: string[] = [];

  try {
    // 1. Frontend validator unit checks (JPG, JPEG, PNG, WEBP, <= 2MB)
    assert.strictEqual(
      validateProfileAvatarFile(new File([createValidJpegBuffer()], 'photo.jpg', { type: 'image/jpeg' })),
      null
    );
    assert.strictEqual(
      validateProfileAvatarFile(new File([createValidJpegBuffer()], 'photo.jpeg', { type: 'image/jpeg' })),
      null
    );
    assert.strictEqual(
      validateProfileAvatarFile(new File([createValidPngBuffer()], 'photo.png', { type: 'image/png' })),
      null
    );
    assert.strictEqual(
      validateProfileAvatarFile(new File([createValidWebpBuffer()], 'photo.webp', { type: 'image/webp' })),
      null
    );
    assert.ok(
      validateProfileAvatarFile(new File(['<svg></svg>'], 'avatar.svg', { type: 'image/svg+xml' })),
      'SVG must be rejected by frontend validator'
    );
    assert.ok(
      validateProfileAvatarFile(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' })),
      'Files over 2 MB must be rejected by frontend validator'
    );
    console.log('✓ 1. Frontend profile image format & 2 MB size validation passed');

    // 2. Unauthenticated requests rejected (401)
    {
      const form = new FormData();
      form.append('file', new Blob([createValidPngBuffer()], { type: 'image/png' }), 'anon.png');
      const resPost = await fetch(`${baseUrl}/api/auth/profile/avatar`, { method: 'POST', body: form });
      assert.strictEqual(resPost.status, 401);

      const resDel = await fetch(`${baseUrl}/api/auth/profile/avatar`, { method: 'DELETE' });
      assert.strictEqual(resDel.status, 401);
      console.log('✓ 2. Unauthenticated avatar upload/delete rejected with 401');
    }

    // 3. Manual URL submission on PUT /api/auth/profile strictly rejected
    {
      for (const badPayload of [
        { name: 'Customer Alpha', avatar_url: 'https://evil.example.com/avatar.png' },
        { avatar_url: '/uploads/avatar/injected.png' },
        { avatar_url: 'data:image/png;base64,iVBORw0KGgo=' },
        { avatar_url: null },
      ]) {
        const res = await fetch(`${baseUrl}/api/auth/profile`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${custAToken}`,
          },
          body: JSON.stringify(badPayload),
        });
        assert.strictEqual(res.status, 400, `Expected 400 rejecting manual avatar_url payload: ${JSON.stringify(badPayload)}`);
      }

      // Normal name/phone update continues working cleanly
      const validProfileRes = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${custAToken}`,
        },
        body: JSON.stringify({ name: 'Customer Alpha Updated' }),
      });
      assert.strictEqual(validProfileRes.status, 200);
      const validBody: any = await validProfileRes.json();
      assert.strictEqual(validBody.data.user.name, 'Customer Alpha Updated');
      console.log('✓ 3. Arbitrary client image URLs rejected on PUT /api/auth/profile while preserving name/phone updates');
    }

    // 4. Server-side file validation: rejects bad type, spoofed magic bytes, and >2MB size
    {
      // Non-image text/svg
      const badTypeForm = new FormData();
      badTypeForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
      const r1 = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custAToken}` },
        body: badTypeForm,
      });
      assert.strictEqual(r1.status, 400);

      // Spoofed PNG extension containing script text
      const spoofedForm = new FormData();
      spoofedForm.append('file', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
      const r2 = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custAToken}` },
        body: spoofedForm,
      });
      assert.strictEqual(r2.status, 400);

      // Mismatched magic bytes (JPEG header with .png extension/mime)
      const mismatchForm = new FormData();
      mismatchForm.append('file', new Blob([createValidJpegBuffer()], { type: 'image/png' }), 'mismatch.png');
      const r3 = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custAToken}` },
        body: mismatchForm,
      });
      assert.strictEqual(r3.status, 400);

      // Oversized file (> 2 MB)
      const oversizedBytes = new Uint8Array(2 * 1024 * 1024 + 512);
      oversizedBytes.set(createValidPngBuffer(), 0);
      const bigForm = new FormData();
      bigForm.append('file', new Blob([oversizedBytes], { type: 'image/png' }), 'too-big.png');
      const r4 = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custAToken}` },
        body: bigForm,
      });
      assert.strictEqual(r4.status, 400);
      const bigBody: any = await r4.json();
      assert.strictEqual(bigBody.error?.code, 'FILE_TOO_LARGE');

      assert.strictEqual(stateRef.current.users[0].avatar_url, null);
      console.log('✓ 4. Server-side MIME, extension, magic-byte & 2 MB size validation passed');
    }

    // 5. Valid JPG upload, non-Base64 DB storage, static fetch, and refresh/re-login persistence
    let firstAvatarUrl = '';
    let firstLocalPath = '';
    {
      const form = new FormData();
      form.append('file', new Blob([createValidJpegBuffer()], { type: 'image/jpeg' }), 'my-face.jpg');
      const res = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custAToken}` },
        body: form,
      });
      assert.strictEqual(res.status, 200);
      const body: any = await res.json();
      firstAvatarUrl = body.data.avatarUrl;
      assert.ok(firstAvatarUrl.startsWith('/uploads/avatar/') && firstAvatarUrl.endsWith('.jpg'));
      assert.ok(!firstAvatarUrl.startsWith('data:'), 'Avatar URL must not be stored as Base64');
      assert.strictEqual(body.data.user.avatarUrl, firstAvatarUrl);
      assert.strictEqual(stateRef.current.users[0].avatar_url, firstAvatarUrl);
      assert.strictEqual(
        stateRef.current.users[1].avatar_url,
        '/uploads/avatar/keep-beta-safe.png',
        'Other users must remain untouched'
      );

      const extractedId = extractManagedAvatarPublicId(firstAvatarUrl)!;
      assert.ok(extractedId.startsWith('local:avatar/'));
      firstLocalPath = path.join(getUploadsRootDir(), extractedId.replace('local:', ''));
      filesToCleanup.push(firstLocalPath);
      await fs.access(firstLocalPath);

      // Reachable over HTTP GET /uploads/avatar/...
      const imgFetch = await fetch(`${baseUrl}${firstAvatarUrl}`);
      assert.strictEqual(imgFetch.status, 200);

      // Verify persistence on GET /api/auth/me (refresh)
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${custAToken}` },
      });
      assert.strictEqual(meRes.status, 200);
      const meBody: any = await meRes.json();
      assert.strictEqual(meBody.data.user.avatarUrl, firstAvatarUrl);

      // Verify persistence on POST /api/auth/login (re-login)
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alpha@example.com', password: 'TestPass123!' }),
      });
      assert.strictEqual(loginRes.status, 200);
      const loginBody: any = await loginRes.json();
      assert.strictEqual(loginBody.data.user.avatarUrl, firstAvatarUrl);

      console.log('✓ 5. Valid avatar upload, DB persistence, HTTP serving, refresh & re-login verified');
    }

    // 6. Replace photo (WEBP) and verify previous uploaded file is cleaned up safely
    let secondAvatarUrl = '';
    let secondLocalPath = '';
    {
      const form = new FormData();
      form.append('file', new Blob([createValidWebpBuffer()], { type: 'image/webp' }), 'new-avatar.webp');
      const res = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custAToken}` },
        body: form,
      });
      assert.strictEqual(res.status, 200);
      const body: any = await res.json();
      secondAvatarUrl = body.data.avatarUrl;
      assert.ok(secondAvatarUrl.startsWith('/uploads/avatar/') && secondAvatarUrl.endsWith('.webp'));
      assert.notStrictEqual(secondAvatarUrl, firstAvatarUrl);

      const extractedId = extractManagedAvatarPublicId(secondAvatarUrl)!;
      secondLocalPath = path.join(getUploadsRootDir(), extractedId.replace('local:', ''));
      filesToCleanup.push(secondLocalPath);
      await fs.access(secondLocalPath);

      let oldExists = true;
      try {
        await fs.access(firstLocalPath);
      } catch {
        oldExists = false;
      }
      assert.strictEqual(oldExists, false, 'Previous avatar file must be deleted on replacement');
      console.log('✓ 6. Replace avatar & previous image cleanup passed');
    }

    // 7. Remove photo (DELETE /api/auth/profile/avatar) clears DB and deletes file
    {
      const res = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${custAToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body: any = await res.json();
      assert.strictEqual(body.data.avatarUrl, null);
      assert.strictEqual(body.data.user.avatarUrl, null);
      assert.strictEqual(stateRef.current.users[0].avatar_url, null);

      let secondExists = true;
      try {
        await fs.access(secondLocalPath);
      } catch {
        secondExists = false;
      }
      assert.strictEqual(secondExists, false, 'Removed avatar file must be deleted from disk');

      // Re-login after removal returns null
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alpha@example.com', password: 'TestPass123!' }),
      });
      const loginBody: any = await loginRes.json();
      assert.strictEqual(loginBody.data.user.avatarUrl, null);
      console.log('✓ 7. Remove avatar clears DB, deletes stored file & persists across re-login');
    }

    // 8. Managed cleanup boundary checks
    {
      assert.strictEqual(extractManagedAvatarPublicId('https://evil.com/uploads/avatar/a.png'), null);
      assert.strictEqual(extractManagedAvatarPublicId('/uploads/products/prod-1.png'), null);
      assert.strictEqual(extractManagedAvatarPublicId('/uploads/avatar/../secret.png'), null);
      assert.strictEqual(
        extractManagedAvatarPublicId('https://res.cloudinary.com/demo/image/upload/v170000/alpha_tech/avatar/usr_abc.png'),
        // Only matches if CLOUDINARY_CLOUD_NAME is unset or equals 'demo'
        process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_CLOUD_NAME !== 'demo'
          ? null
          : 'alpha_tech/avatar/usr_abc'
      );
      console.log('✓ 8. Managed avatar public_id extraction & safety boundaries passed');
    }

    console.log('ALL PROFILE IMAGE UPLOAD SECURITY & FLOW TESTS PASSED SUCCESSFULLY.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const f of filesToCleanup) {
      await fs.unlink(f).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
