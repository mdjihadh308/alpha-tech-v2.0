import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { dbQuery, dbExecute, withTransaction, testDbConnection, isDbConnectionError } from '../config/db.ts';
import { env, requireJwtConfig } from '../config/env.ts';
import nodemailer from 'nodemailer';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  updateProfileSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../validators/authValidator.ts';
import { hashRefreshToken, generateSecureToken } from '../utils/crypto.ts';
import { sanitizeInternalMessage } from '../utils/controllerError.ts';
import {
  AVATAR_MAX_FILE_SIZE_BYTES,
  getImageStorageProvider,
} from '../services/storageService.ts';
import {
  ImageLockAcquisitionError,
  deleteImagesIfUnreferenced,
  withLockedImageMutation,
} from '../services/imageLifecycleService.ts';
import { validateUploadedImageFile } from './uploadController.ts';

const REFRESH_COOKIE_NAME = 'alpha_refresh_token';

function setRefreshTokenCookie(res: Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'strict' : 'lax',
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

function clearRefreshTokenCookie(res: Response) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'strict' : 'lax',
    path: '/api/auth',
  });
}

function sendDbUnavailable(res: Response) {
  return res.status(503).json({
    success: false,
    message: 'Database unavailable',
    error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable' },
  });
}

async function ensureDbAvailable(context: string): Promise<boolean> {
  const status = await testDbConnection();
  if (!status.ok) {
    console.warn(`[Auth:${context}] Database unavailable: ${status.error || 'connection failed'}`);
    return false;
  }
  return true;
}

/**
 * POST /api/auth/register
 */
export async function register(req: Request, res: Response) {
  try {
    const parseResult = registerSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: details },
      });
    }

    const { name, email, password, phone, address } = parseResult.data;
    const normalizedEmail = email.toLowerCase();
    const normalizedPhone = phone && phone.trim() !== '' ? phone.trim() : null;
    const normalizedAddress = address && address.trim() !== '' ? address.trim() : null;

    if (!(await ensureDbAvailable('register'))) {
      return sendDbUnavailable(res);
    }

    return await withTransaction(async (conn) => {
      // Check duplicate email
      const [existingEmail] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM users WHERE email = ? LIMIT 1`,
        [normalizedEmail]
      );
      if (existingEmail.length > 0) {
        return res.status(409).json({
          success: false,
          error: { code: 'EMAIL_ALREADY_EXISTS', message: 'An account with this email already exists.' },
        });
      }

      // Check duplicate phone if provided
      if (normalizedPhone) {
        const [existingPhone] = await conn.execute<RowDataPacket[]>(
          `SELECT id FROM users WHERE phone = ? LIMIT 1`,
          [normalizedPhone]
        );
        if (existingPhone.length > 0) {
          return res.status(409).json({
            success: false,
            error: { code: 'PHONE_ALREADY_EXISTS', message: 'An account with this phone number already exists.' },
          });
        }
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const passwordHash = await bcrypt.hash(password, 12);

      await conn.execute(
        `INSERT INTO users (id, name, email, phone, password_hash, provider, status, email_verified)
         VALUES (?, ?, ?, ?, ?, 'local', 'active', 0)`,
        [userId, name, normalizedEmail, normalizedPhone, passwordHash]
      );

      // Assign customer role
      await conn.execute(
        `INSERT INTO user_roles (user_id, role_id) VALUES (?, 'role-customer')`,
        [userId]
      );

      // Persist default address if provided during signup
      if (normalizedAddress) {
        const addressId = `addr-${crypto.randomUUID().slice(0, 12)}`;
        await conn.execute(
          `INSERT INTO addresses (id, user_id, label, recipient_name, phone, street_address, city, postal_code, is_default)
           VALUES (?, ?, 'Home', ?, ?, ?, 'Dhaka', '1205', 1)`,
          [addressId, userId, name, normalizedPhone || '', normalizedAddress]
        );
      }

      // Generate Tokens
      const { accessSecret, refreshSecret, accessExpiresIn } = requireJwtConfig();
      const accessToken = jwt.sign({ userId, email: normalizedEmail, roles: ['customer'] }, accessSecret, {
        expiresIn: accessExpiresIn as any,
      });

      const rawRefreshToken = generateSecureToken(40);
      const tokenHash = hashRefreshToken(rawRefreshToken);
      const refreshTokenId = `rtk_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      await conn.execute(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, user_agent, ip_address)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          refreshTokenId,
          userId,
          tokenHash,
          expiresAt.toISOString().slice(0, 19).replace('T', ' '),
          req.headers['user-agent'] || null,
          req.ip || null,
        ]
      );

      setRefreshTokenCookie(res, rawRefreshToken);

      return res.status(201).json({
        success: true,
        data: {
          user: {
            id: userId,
            name,
            email: normalizedEmail,
            phone: normalizedPhone,
            avatarUrl: null,
            roles: ['customer'],
          },
          accessToken,
        },
      });
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:register] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('Register controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Registration failed due to server error.'),
      },
    });
  }
}

/**
 * POST /api/auth/login
 */
export async function login(req: Request, res: Response) {
  try {
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: details },
      });
    }

    const { email, password } = parseResult.data;
    const normalizedEmail = email.toLowerCase();

    if (!(await ensureDbAvailable('login'))) {
      return sendDbUnavailable(res);
    }

    const users = await dbQuery<RowDataPacket[]>(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.password_hash, u.status, GROUP_CONCAT(r.name) AS role_names
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.email = ?
       GROUP BY u.id`,
      [normalizedEmail]
    );

    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      });
    }

    const user = users[0];
    if (user.status !== 'active') {
      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_INACTIVE', message: `Account is ${user.status}. Please contact support.` },
      });
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      });
    }

    const roles = user.role_names ? String(user.role_names).split(',') : ['customer'];
    const userId = String(user.id);

    return await withTransaction(async (conn) => {
      // Update last login
      await conn.execute(`UPDATE users SET last_login_at = NOW() WHERE id = ?`, [userId]);

      const { accessSecret, accessExpiresIn } = requireJwtConfig();
      const accessToken = jwt.sign({ userId, email: normalizedEmail, roles }, accessSecret, {
        expiresIn: accessExpiresIn as any,
      });

      const rawRefreshToken = generateSecureToken(40);
      const tokenHash = hashRefreshToken(rawRefreshToken);
      const refreshTokenId = `rtk_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await conn.execute(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, user_agent, ip_address)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          refreshTokenId,
          userId,
          tokenHash,
          expiresAt.toISOString().slice(0, 19).replace('T', ' '),
          req.headers['user-agent'] || null,
          req.ip || null,
        ]
      );

      setRefreshTokenCookie(res, rawRefreshToken);

      return res.json({
        success: true,
        data: {
          user: {
            id: userId,
            name: user.name,
            email: normalizedEmail,
            phone: user.phone || null,
            avatarUrl: user.avatar_url || null,
            roles,
          },
          accessToken,
        },
      });
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:login] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('Login controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Login failed due to server error.'),
      },
    });
  }
}

/**
 * POST /api/auth/refresh
 */
export async function refresh(req: Request, res: Response) {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
    if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
      return res.status(401).json({
        success: false,
        error: { code: 'MISSING_REFRESH_TOKEN', message: 'Refresh token not found in cookies or request.' },
      });
    }

    if (!(await ensureDbAvailable('refresh'))) {
      return sendDbUnavailable(res);
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);

    return await withTransaction(async (conn) => {
      const [tokens] = await conn.execute<RowDataPacket[]>(
        `SELECT id, user_id, expires_at, revoked_at
         FROM refresh_tokens
         WHERE token_hash = ?
         LIMIT 1
         FOR UPDATE`,
        [tokenHash]
      );

      if (tokens.length === 0) {
        clearRefreshTokenCookie(res);
        return res.status(401).json({
          success: false,
          error: { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token is invalid or has been revoked.' },
        });
      }

      const tokenRecord = tokens[0];

      if (tokenRecord.revoked_at) {
        // Potential token reuse attack detected! Revoke all tokens for this user for safety.
        await conn.execute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`, [
          tokenRecord.user_id,
        ]);
        clearRefreshTokenCookie(res);
        return res.status(403).json({
          success: false,
          error: {
            code: 'TOKEN_REUSE_DETECTED',
            message: 'Security alert: Revoked refresh token reused. All sessions terminated.',
          },
        });
      }

      const expiresAtDate = new Date(tokenRecord.expires_at);
      if (Date.now() > expiresAtDate.getTime()) {
        await conn.execute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL`, [tokenRecord.id]);
        clearRefreshTokenCookie(res);
        return res.status(401).json({
          success: false,
          error: { code: 'REFRESH_TOKEN_EXPIRED', message: 'Refresh token has expired. Please log in again.' },
        });
      }

      const [users] = await conn.execute<RowDataPacket[]>(
        `SELECT u.email, u.status, GROUP_CONCAT(r.name) AS role_names
         FROM users u
         LEFT JOIN user_roles ur ON u.id = ur.user_id
         LEFT JOIN roles r ON ur.role_id = r.id
         WHERE u.id = ?
         GROUP BY u.id`,
        [tokenRecord.user_id]
      );

      if (users.length === 0 || users[0].status !== 'active') {
        clearRefreshTokenCookie(res);
        return res.status(403).json({
          success: false,
          error: { code: 'ACCOUNT_INACTIVE', message: 'User account is inactive or blocked.' },
        });
      }

      const roles = users[0].role_names ? String(users[0].role_names).split(',') : ['customer'];
      const userId = String(tokenRecord.user_id);
      const email = String(users[0].email);

      // Rotate token: Revoke old token and issue a new refresh token
      const newRawRefreshToken = generateSecureToken(40);
      const newTokenHash = hashRefreshToken(newRawRefreshToken);
      const newRefreshTokenId = `rtk_${crypto.randomUUID()}`;
      const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await conn.execute(`UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by_token_id = ? WHERE id = ?`, [
        newRefreshTokenId,
        tokenRecord.id,
      ]);

      await conn.execute(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, user_agent, ip_address)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          newRefreshTokenId,
          userId,
          newTokenHash,
          newExpiresAt.toISOString().slice(0, 19).replace('T', ' '),
          req.headers['user-agent'] || null,
          req.ip || null,
        ]
      );

      const { accessSecret, accessExpiresIn } = requireJwtConfig();
      const accessToken = jwt.sign({ userId, email, roles }, accessSecret, {
        expiresIn: accessExpiresIn as any,
      });

      setRefreshTokenCookie(res, newRawRefreshToken);

      return res.json({
        success: true,
        data: {
          accessToken,
        },
      });
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:refresh] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('Refresh controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Token refresh failed due to server error.'),
      },
    });
  }
}

/**
 * POST /api/auth/logout
 */
export async function logout(req: Request, res: Response) {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
    if (rawRefreshToken && typeof rawRefreshToken === 'string' && (await ensureDbAvailable('logout'))) {
      const tokenHash = hashRefreshToken(rawRefreshToken);
      await dbExecute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ?`, [tokenHash]);
    }

    clearRefreshTokenCookie(res);
    return res.json({
      success: true,
      data: { message: 'Logged out successfully.' },
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:logout] Database unavailable; cleared local cookie.');
    } else {
      console.error('Logout controller error:', error);
    }
    clearRefreshTokenCookie(res);
    return res.json({
      success: true,
      data: { message: 'Logged out successfully.' },
    });
  }
}

/**
 * GET /api/auth/me
 */
export async function me(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Not authenticated.' },
      });
    }

    if (!(await ensureDbAvailable('me'))) {
      return sendDbUnavailable(res);
    }

    const users = await dbQuery<RowDataPacket[]>(
      `SELECT id, name, email, phone, avatar_url, status, email_verified, total_orders, total_spent, last_login_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [req.user.userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
      });
    }

    const user = users[0];

    return res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone || null,
          avatarUrl: user.avatar_url || null,
          status: user.status,
          emailVerified: Boolean(user.email_verified),
          totalOrders: Number(user.total_orders || 0),
          totalSpent: Number(user.total_spent || 0),
          lastLoginAt: user.last_login_at || null,
          createdAt: user.created_at,
          roles: req.user.roles,
        },
      },
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:me] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('Me controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to fetch user profile.'),
      },
    });
  }
}

/**
 * PUT /api/auth/profile
 */
export async function updateProfile(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Not authenticated.' },
      });
    }

    const parseResult = updateProfileSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: details },
      });
    }

    if (!(await ensureDbAvailable('updateProfile'))) {
      return sendDbUnavailable(res);
    }

    const { name, phone } = parseResult.data;
    const fields: string[] = [];
    const params: any[] = [];

    if (name !== undefined) {
      fields.push('name = ?');
      params.push(name);
    }

    if (phone !== undefined) {
      const normalizedPhone = phone && phone.trim() !== '' ? phone.trim() : null;
      if (normalizedPhone) {
        const dup = await dbQuery<RowDataPacket[]>(
          `SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1`,
          [normalizedPhone, req.user.userId]
        );
        if (dup.length > 0) {
          return res.status(409).json({
            success: false,
            error: { code: 'PHONE_ALREADY_EXISTS', message: 'Another account already uses this phone number.' },
          });
        }
      }
      fields.push('phone = ?');
      params.push(normalizedPhone);
    }

    if (fields.length > 0) {
      params.push(req.user.userId);
      await dbExecute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
    }

    const users = await dbQuery<RowDataPacket[]>(
      `SELECT id, name, email, phone, avatar_url, status, email_verified, total_orders, total_spent, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [req.user.userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
      });
    }

    const user = users[0];
    return res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone || null,
          avatarUrl: user.avatar_url || null,
          status: user.status,
          emailVerified: Boolean(user.email_verified),
          totalOrders: Number(user.total_orders || 0),
          totalSpent: Number(user.total_spent || 0),
          createdAt: user.created_at,
          roles: req.user.roles,
        },
      },
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:updateProfile] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('UpdateProfile controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to update user profile.'),
      },
    });
  }
}

/**
 * POST /api/auth/profile/avatar
 */
export async function uploadProfileAvatar(req: Request, res: Response) {
  let newlyStoredCandidate: { url: string; publicId: string } | null = null;
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Not authenticated.' },
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_FILE', message: 'Please choose an image file to upload.' },
      });
    }

    const validated = validateUploadedImageFile(req.file, AVATAR_MAX_FILE_SIZE_BYTES, 2);
    if (!validated.ok || !validated.data) {
      return res.status(validated.error?.status || 400).json({
        success: false,
        error: {
          code: validated.error?.code || 'INVALID_FILE',
          message: validated.error?.message || 'Invalid image file.',
        },
      });
    }

    if (!(await ensureDbAvailable('uploadProfileAvatar'))) {
      return sendDbUnavailable(res);
    }

    const storageProvider = getImageStorageProvider();
    const stored = await storageProvider.uploadImage({
      buffer: req.file.buffer,
      folder: 'avatar',
      extension: validated.data.extension,
      mimeType: validated.data.mimeType,
    });
    newlyStoredCandidate = { url: stored.url, publicId: stored.public_id };

    if (!stored.url || stored.url.length > 512) {
      const rejectedCandidate = newlyStoredCandidate;
      newlyStoredCandidate = null;
      await deleteImagesIfUnreferenced([rejectedCandidate]);
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_STORAGE_URL',
          message: 'Stored avatar URL exceeds maximum length.',
        },
      });
    }

    const txOutcome = await withLockedImageMutation([newlyStoredCandidate], async (conn) => {
      const [existingRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, avatar_url FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
        [req.user!.userId]
      );

      if (existingRows.length === 0) {
        return { found: false as const, previousAvatarUrl: null as string | null };
      }

      const previousAvatarUrl = (existingRows[0].avatar_url as string | null | undefined) ?? null;
      await conn.execute(`UPDATE users SET avatar_url = ? WHERE id = ?`, [
        stored.url,
        req.user!.userId,
      ]);

      return { found: true as const, previousAvatarUrl };
    });

    if (!txOutcome.found) {
      const orphanCandidate = newlyStoredCandidate;
      newlyStoredCandidate = null;
      await deleteImagesIfUnreferenced([orphanCandidate]);
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
      });
    }

    newlyStoredCandidate = null;

    if (
      txOutcome.previousAvatarUrl &&
      txOutcome.previousAvatarUrl !== stored.url
    ) {
      await deleteImagesIfUnreferenced([{ url: txOutcome.previousAvatarUrl }]);
    }

    const users = await dbQuery<RowDataPacket[]>(
      `SELECT id, name, email, phone, avatar_url, status, email_verified, total_orders, total_spent, last_login_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [req.user.userId]
    );

    const user = users[0];
    return res.json({
      success: true,
      data: {
        avatarUrl: user?.avatar_url || stored.url,
        user: {
          id: user?.id || req.user.userId,
          name: user?.name || '',
          email: user?.email || req.user.email,
          phone: user?.phone || null,
          avatarUrl: user?.avatar_url || stored.url,
          status: user?.status || 'active',
          emailVerified: Boolean(user?.email_verified),
          totalOrders: Number(user?.total_orders || 0),
          totalSpent: Number(user?.total_spent || 0),
          lastLoginAt: user?.last_login_at || null,
          createdAt: user?.created_at,
          roles: req.user.roles,
        },
      },
    });
  } catch (error) {
    if (newlyStoredCandidate) {
      await deleteImagesIfUnreferenced([newlyStoredCandidate]).catch(() => {});
    }
    if (error instanceof ImageLockAcquisitionError) {
      return res.status(409).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    if (isDbConnectionError(error)) {
      console.warn('[Auth:uploadProfileAvatar] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('UploadProfileAvatar controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to upload profile photo.'),
      },
    });
  }
}

/**
 * DELETE /api/auth/profile/avatar
 */
export async function removeProfileAvatar(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Not authenticated.' },
      });
    }

    if (!(await ensureDbAvailable('removeProfileAvatar'))) {
      return sendDbUnavailable(res);
    }

    const removalOutcome = await withTransaction(async (conn) => {
      const [existingRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, avatar_url FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
        [req.user!.userId]
      );

      if (existingRows.length === 0) {
        return { found: false as const, previousAvatarUrl: null as string | null };
      }

      const previousAvatarUrl = (existingRows[0].avatar_url as string | null | undefined) ?? null;
      await conn.execute(`UPDATE users SET avatar_url = NULL WHERE id = ?`, [req.user!.userId]);
      return { found: true as const, previousAvatarUrl };
    });

    if (!removalOutcome.found) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
      });
    }

    if (removalOutcome.previousAvatarUrl) {
      await deleteImagesIfUnreferenced([{ url: removalOutcome.previousAvatarUrl }]);
    }

    const users = await dbQuery<RowDataPacket[]>(
      `SELECT id, name, email, phone, avatar_url, status, email_verified, total_orders, total_spent, last_login_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [req.user.userId]
    );

    const user = users[0];
    return res.json({
      success: true,
      data: {
        avatarUrl: null,
        user: {
          id: user?.id || req.user.userId,
          name: user?.name || '',
          email: user?.email || req.user.email,
          phone: user?.phone || null,
          avatarUrl: null,
          status: user?.status || 'active',
          emailVerified: Boolean(user?.email_verified),
          totalOrders: Number(user?.total_orders || 0),
          totalSpent: Number(user?.total_spent || 0),
          lastLoginAt: user?.last_login_at || null,
          createdAt: user?.created_at,
          roles: req.user.roles,
        },
      },
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:removeProfileAvatar] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('RemoveProfileAvatar controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to remove profile photo.'),
      },
    });
  }
}

/**
 * POST /api/auth/change-password
 */
export async function changePassword(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Not authenticated.' },
      });
    }

    const parseResult = changePasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: details },
      });
    }

    if (!(await ensureDbAvailable('changePassword'))) {
      return sendDbUnavailable(res);
    }

    const { currentPassword, newPassword } = parseResult.data;
    const users = await dbQuery<RowDataPacket[]>(
      `SELECT id, password_hash FROM users WHERE id = ? LIMIT 1`,
      [req.user.userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User account not found.' },
      });
    }

    const user = users[0];
    if (!user.password_hash) {
      return res.status(400).json({
        success: false,
        error: { code: 'NO_LOCAL_PASSWORD', message: 'Account does not have a local password configured.' },
      });
    }

    const matches = await bcrypt.compare(currentPassword, user.password_hash);
    if (!matches) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect.' },
      });
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await withTransaction(async (conn) => {
      await conn.execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, req.user!.userId]);
      await conn.execute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`, [
        req.user!.userId,
      ]);
    });

    clearRefreshTokenCookie(res);

    return res.json({
      success: true,
      data: { message: 'Password updated successfully.' },
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:changePassword] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('ChangePassword controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to update password.'),
      },
    });
  }
}

/**
 * POST /api/auth/forgot-password
 */
export async function forgotPassword(req: Request, res: Response) {
  try {
    const parseResult = forgotPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: details },
      });
    }

    const hasSmtpConfig = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
    if (!hasSmtpConfig && process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        success: false,
        error: {
          code: 'SMTP_NOT_CONFIGURED',
          message: 'Password reset email service is not configured on the server.',
        },
      });
    }

    if (!(await ensureDbAvailable('forgotPassword'))) {
      return sendDbUnavailable(res);
    }

    const normalizedEmail = parseResult.data.email.toLowerCase();
    const users = await dbQuery<RowDataPacket[]>(
      `SELECT id, status FROM users WHERE email = ? LIMIT 1`,
      [normalizedEmail]
    );

    if (users.length > 0 && users[0].status === 'active') {
      const userId = String(users[0].id);
      const rawToken = generateSecureToken(24);
      const tokenHash = hashRefreshToken(rawToken);
      const resetId = `pr_${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');

      await withTransaction(async (conn) => {
        await conn.execute(`UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`, [
          userId,
        ]);
        await conn.execute(
          `INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
          [resetId, userId, tokenHash, expiresAt]
        );
      });

      if (hasSmtpConfig) {
        try {
          const transporter = nodemailer.createTransport({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT || 587,
            secure: env.SMTP_PORT === 465,
            auth: {
              user: env.SMTP_USER,
              pass: env.SMTP_PASS,
            },
          });

          const resetLink = `${env.APP_URL || 'http://localhost:3000'}/reset-password?token=${rawToken}`;
          await transporter.sendMail({
            from: env.SMTP_FROM || env.SMTP_USER || 'no-reply@alphatech.com',
            to: normalizedEmail,
            subject: 'Alpha Tech - Password Reset Request',
            text: `You requested a password reset for your Alpha Tech account. Use the following reset token: ${rawToken}\n\nOr click: ${resetLink}\n\nThis token expires in 30 minutes.`,
            html: `<p>You requested a password reset for your Alpha Tech account.</p><p>Your reset token is: <b>${rawToken}</b></p><p>This token expires in 30 minutes.</p>`,
          });
        } catch (mailErr) {
          console.error('[Nodemailer] Failed to send password reset email:', mailErr);
        }
      } else if (process.env.NODE_ENV === 'development') {
        console.info(`[DEV PASSWORD RESET] Generated password reset token for userId=${userId} (expiresAt=${expiresAt}).`);
      }
    }

    return res.json({
      success: true,
      data: {
        message: 'If an active account exists for this email, password reset instructions have been sent.',
      },
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:forgotPassword] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('ForgotPassword controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to process password reset request.'),
      },
    });
  }
}

/**
 * POST /api/auth/reset-password
 */
export async function resetPassword(req: Request, res: Response) {
  try {
    const parseResult = resetPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: details },
      });
    }

    if (!(await ensureDbAvailable('resetPassword'))) {
      return sendDbUnavailable(res);
    }

    const { token, newPassword } = parseResult.data;
    const tokenHash = hashRefreshToken(token);

    return await withTransaction(async (conn) => {
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
        [tokenHash]
      );

      if (rows.length === 0 || rows[0].used_at) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_RESET_TOKEN', message: 'Reset token is invalid or has already been used.' },
        });
      }

      const resetRow = rows[0];
      if (Date.now() > new Date(resetRow.expires_at).getTime()) {
        return res.status(400).json({
          success: false,
          error: { code: 'RESET_TOKEN_EXPIRED', message: 'Reset token has expired. Please request a new one.' },
        });
      }

      const [markUsed] = await conn.execute<ResultSetHeader>(
        `UPDATE password_resets SET used_at = NOW() WHERE id = ? AND used_at IS NULL`,
        [resetRow.id]
      );
      if (markUsed.affectedRows === 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_RESET_TOKEN', message: 'Reset token is invalid or has already been used.' },
        });
      }

      const newHash = await bcrypt.hash(newPassword, 12);
      await conn.execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, resetRow.user_id]);
      await conn.execute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`, [
        resetRow.user_id,
      ]);

      clearRefreshTokenCookie(res);

      return res.json({
        success: true,
        data: { message: 'Password reset successful. Please log in with your new password.' },
      });
    });
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Auth:resetPassword] Database unavailable:', error instanceof Error ? error.message : String(error));
      return sendDbUnavailable(res);
    }
    console.error('ResetPassword controller error:', error);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: sanitizeInternalMessage(error, 'Failed to reset password.'),
      },
    });
  }
}
