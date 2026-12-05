import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env, requireJwtConfig } from '../config/env.ts';
import { dbQuery, isDbConnectionError } from '../config/db.ts';
import { RowDataPacket } from 'mysql2/promise';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  roles: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export interface JwtPayloadShape {
  userId: string;
  email: string;
  roles?: string[];
  iat?: number;
  exp?: number;
}

/**
 * Middleware to require valid JWT access token in Authorization header (Bearer <token>).
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Missing or malformed Authorization header.' },
      });
    }

    const token = authHeader.split(' ')[1];
    const { accessSecret } = requireJwtConfig();

    let decoded: JwtPayloadShape;
    try {
      decoded = jwt.verify(token, accessSecret) as JwtPayloadShape;
    } catch (err: any) {
      const isExpired = err?.name === 'TokenExpiredError';
      return res.status(401).json({
        success: false,
        error: {
          code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
          message: isExpired ? 'Access token has expired.' : 'Invalid access token.',
        },
      });
    }

    // Fetch fresh user status & roles from database to ensure account is active and roles are up-to-date
    const users = await dbQuery<RowDataPacket[]>(
      `SELECT u.id, u.email, u.status, GROUP_CONCAT(r.name) AS role_names
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.id = ?
       GROUP BY u.id`,
      [decoded.userId]
    );

    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User account no longer exists.' },
      });
    }

    const dbUser = users[0];
    if (dbUser.status !== 'active') {
      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_INACTIVE', message: `Account status is ${dbUser.status}.` },
      });
    }

    const roles = dbUser.role_names ? String(dbUser.role_names).split(',') : ['customer'];

    req.user = {
      userId: String(dbUser.id),
      email: String(dbUser.email),
      roles,
    };

    return next();
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('requireAuth database unavailable:', error instanceof Error ? error.message : String(error));
      return res.status(503).json({
        success: false,
        message: 'Database unavailable',
        error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable' },
      });
    }
    console.error('requireAuth middleware error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'AUTH_MIDDLEWARE_ERROR', message: 'Internal authentication error.' },
    });
  }
}

/**
 * Middleware factory to enforce required RBAC role(s).
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      });
    }

    const hasRole = req.user.roles.some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Access denied. Requires one of roles: ${allowedRoles.join(', ')}`,
        },
      });
    }

    return next();
  };
}

export type RoleName = 'customer' | 'manager' | 'admin' | 'super_admin';
export const STAFF_ROLES: readonly RoleName[] = ['manager', 'admin', 'super_admin'];

export function getPrimaryRole(roles?: string[]): RoleName {
  if (!roles || roles.length === 0) return 'customer';
  if (roles.includes('super_admin')) return 'super_admin';
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('manager')) return 'manager';
  return 'customer';
}

export const requireStaff = requireRole('manager', 'admin', 'super_admin');
export const requireAdmin = requireRole('admin', 'super_admin');
export const requireSuperAdmin = requireRole('super_admin');

/**
 * Optional authentication middleware: attaches req.user if a valid Bearer token is present,
 * otherwise proceeds without error so public callers are unaffected.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }
    const token = authHeader.split(' ')[1];
    const { accessSecret } = requireJwtConfig();
    const decoded = jwt.verify(token, accessSecret) as JwtPayloadShape;

    const users = await dbQuery<RowDataPacket[]>(
      `SELECT u.id, u.email, u.status, GROUP_CONCAT(r.name) AS role_names
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.id = ?
       GROUP BY u.id`,
      [decoded.userId]
    );

    if (users.length > 0 && users[0].status === 'active') {
      const roles = users[0].role_names ? String(users[0].role_names).split(',') : ['customer'];
      req.user = {
        userId: String(users[0].id),
        email: String(users[0].email),
        roles,
      };
    }
  } catch {
    // Ignore invalid/expired token for optional auth
  }
  return next();
}

function normalizeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin.toLowerCase();
  } catch {
    return null;
  }
}

function getAllowedCsrfOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();

  if (env.CORS_ORIGIN) {
    for (const entry of env.CORS_ORIGIN.split(',')) {
      const origin = normalizeOrigin(entry.trim());
      if (origin) allowed.add(origin);
    }
  }

  const appOrigin = normalizeOrigin(env.APP_URL);
  if (appOrigin) allowed.add(appOrigin);

  const host = req.get('host');
  if (host) {
    allowed.add(`https://${host.toLowerCase()}`);
    allowed.add(`http://${host.toLowerCase()}`);
  }

  if (env.NODE_ENV !== 'production') {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
    allowed.add(`http://localhost:${env.PORT}`);
    allowed.add(`http://127.0.0.1:${env.PORT}`);
  }

  return allowed;
}

/**
 * CSRF defense-in-depth middleware for cookie-authenticated endpoints (/refresh, /logout).
 * Requires a non-empty X-Requested-With header (blocking cross-site HTML forms and simple requests)
 * and verifies Origin / Referer against configured allowed origins.
 */
export function requireCsrfProtection(req: Request, res: Response, next: NextFunction) {
  const requestedWith = req.get('x-requested-with');
  if (!requestedWith || requestedWith.trim().length === 0) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_VALIDATION_FAILED',
        message: 'Missing required X-Requested-With header.',
      },
    });
  }

  const allowedOrigins = getAllowedCsrfOrigins(req);
  const rawOrigin = req.get('origin');
  const rawReferer = req.get('referer');

  if (rawOrigin !== undefined) {
    const parsedOrigin = rawOrigin === 'null' ? null : normalizeOrigin(rawOrigin);
    if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'CSRF_VALIDATION_FAILED',
          message: 'Origin is not permitted for cookie-authenticated request.',
        },
      });
    }
    return next();
  }

  if (rawReferer !== undefined) {
    const parsedRefererOrigin = normalizeOrigin(rawReferer);
    if (!parsedRefererOrigin || !allowedOrigins.has(parsedRefererOrigin)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'CSRF_VALIDATION_FAILED',
          message: 'Referer origin is not permitted for cookie-authenticated request.',
        },
      });
    }
  }

  return next();
}

