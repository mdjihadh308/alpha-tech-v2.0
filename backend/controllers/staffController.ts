import { Request, Response } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { dbQuery, withTransaction } from '../config/db.ts';
import { getPrimaryRole, RoleName, STAFF_ROLES } from '../middleware/auth.ts';
import {
  createStaffSchema,
  updateStaffSchema,
  updateStaffStatusSchema,
  updateStaffRoleSchema,
} from '../validators/staffValidator.ts';
import { isDbLive, sendDbUnavailable, handleControllerError } from '../utils/controllerError.ts';

class StaffHttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ROLE_IDS: Record<RoleName, string> = {
  customer: 'role-customer',
  manager: 'role-manager',
  admin: 'role-admin',
  super_admin: 'role-super-admin',
};

const ROLE_DESCRIPTIONS: Record<RoleName, string> = {
  customer: 'Standard storefront customer account',
  manager: 'Operations manager for products, orders, and inventory',
  admin: 'Store catalog, order, customer, and manager administrator',
  super_admin: 'Full system administrator with role and staff management',
};

function isStaffRoleName(role: string): role is 'manager' | 'admin' | 'super_admin' {
  return role === 'manager' || role === 'admin' || role === 'super_admin';
}

function parseRolesList(roleNames: unknown): string[] {
  if (!roleNames) return [];
  return String(roleNames)
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
}

function formatStaffRow(row: RowDataPacket, rolesOverride?: string[], assignedByOverride?: string | null) {
  const roles = rolesOverride ?? parseRolesList(row.role_names);
  const primaryRole = getPrimaryRole(roles);
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    avatar_url: row.avatar_url ? String(row.avatar_url) : null,
    status: String(row.status),
    role: primaryRole,
    roles,
    last_login_at: row.last_login_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at || null,
    assigned_by: assignedByOverride !== undefined ? assignedByOverride : row.assigned_by || null,
  };
}

async function ensureRoleIdInTx(conn: PoolConnection, roleName: RoleName): Promise<string> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT id FROM roles WHERE name = ? LIMIT 1`,
    [roleName]
  );
  if (rows.length > 0) {
    return String(rows[0].id);
  }
  const roleId = ROLE_IDS[roleName];
  await conn.execute(
    `INSERT INTO roles (id, name, description) VALUES (?, ?, ?)`,
    [roleId, roleName, ROLE_DESCRIPTIONS[roleName]]
  );
  return roleId;
}

async function getLockedStaffUserInTx(
  conn: PoolConnection,
  userId: string
): Promise<{
  user: RowDataPacket;
  roles: string[];
  primaryRole: RoleName;
  assignedBy: string | null;
} | null> {
  const [userRows] = await conn.execute<RowDataPacket[]>(
    `SELECT id, name, email, phone, avatar_url, status, last_login_at, created_at, updated_at
     FROM users
     WHERE id = ?
     LIMIT 1
     FOR UPDATE`,
    [userId]
  );
  if (userRows.length === 0) return null;

  const [roleRows] = await conn.execute<RowDataPacket[]>(
    `SELECT r.name AS role_name, ur.assigned_by
     FROM user_roles ur
     JOIN roles r ON ur.role_id = r.id
     WHERE ur.user_id = ?
     FOR UPDATE`,
    [userId]
  );

  const roles = roleRows.map((r) => String(r.role_name)).filter(Boolean);
  if (!roles.some((r) => STAFF_ROLES.includes(r as RoleName))) {
    return null;
  }

  const assignedBy = roleRows.find((r) => r.assigned_by)?.assigned_by
    ? String(roleRows.find((r) => r.assigned_by)!.assigned_by)
    : null;

  return {
    user: userRows[0],
    roles,
    primaryRole: getPrimaryRole(roles),
    assignedBy,
  };
}

async function recordStaffAuditLogInTx(
  conn: PoolConnection,
  input: {
    targetUserId: string | null;
    actorUserId: string | null;
    actorRole: string;
    action: string;
    previousRole?: string | null;
    newRole?: string | null;
    previousStatus?: string | null;
    newStatus?: string | null;
    details?: Record<string, unknown>;
    ipAddress?: string | null;
  }
) {
  await conn.execute(
    `INSERT INTO staff_audit_logs
     (id, target_user_id, actor_user_id, actor_role, action, previous_role, new_role, previous_status, new_status, details_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `sal_${crypto.randomUUID()}`,
      input.targetUserId,
      input.actorUserId,
      input.actorRole,
      input.action,
      input.previousRole ?? null,
      input.newRole ?? null,
      input.previousStatus ?? null,
      input.newStatus ?? null,
      input.details ? JSON.stringify(input.details) : null,
      input.ipAddress ?? null,
    ]
  );
}

/**
 * GET /api/admin/staff
 * Super Admin sees all staff (super_admin, admin, manager).
 * Admin sees manager and admin accounts (read-only on admin), never super_admin accounts.
 */
export async function listStaff(req: Request, res: Response) {
  try {
    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const callerRole = getPrimaryRole(req.user?.roles);
    const callerIsSuper = callerRole === 'super_admin';

    const pageNum = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : 'all';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';

    if (roleFilter === 'super_admin' && !callerIsSuper) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Admins cannot view Super Admin accounts.' },
      });
    }

    const whereClauses: string[] = [
      `EXISTS (
        SELECT 1 FROM user_roles ur_staff
        JOIN roles r_staff ON ur_staff.role_id = r_staff.id
        WHERE ur_staff.user_id = u.id
          AND r_staff.name IN ('super_admin', 'admin', 'manager')
      )`,
    ];
    const params: any[] = [];

    if (!callerIsSuper) {
      whereClauses.push(
        `NOT EXISTS (
          SELECT 1 FROM user_roles ur_sa
          JOIN roles r_sa ON ur_sa.role_id = r_sa.id
          WHERE ur_sa.user_id = u.id AND r_sa.name = 'super_admin'
        )`
      );
    }

    if (roleFilter && roleFilter !== 'all' && isStaffRoleName(roleFilter)) {
      whereClauses.push(
        `EXISTS (
          SELECT 1 FROM user_roles ur_rf
          JOIN roles r_rf ON ur_rf.role_id = r_rf.id
          WHERE ur_rf.user_id = u.id AND r_rf.name = ?
        )`
      );
      params.push(roleFilter);
    }

    if (statusFilter && statusFilter !== 'all' && ['active', 'inactive', 'blocked'].includes(statusFilter)) {
      whereClauses.push(`u.status = ?`);
      params.push(statusFilter);
    }

    if (search) {
      whereClauses.push(`(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const countRows = await dbQuery<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM users u ${whereSql}`,
      params
    );
    const total = Number(countRows[0]?.total || 0);

    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.status, u.last_login_at, u.created_at, u.updated_at,
              GROUP_CONCAT(r.name) AS role_names,
              MAX(ur.assigned_by) AS assigned_by
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       ${whereSql}
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    const data = rows.map((row) => formatStaffRow(row));
    return res.json({
      success: true,
      data,
      meta: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'STAFF_LIST_ERROR', 'Staff:listStaff');
  }
}

/**
 * GET /api/admin/staff/:id
 */
export async function getStaffById(req: Request, res: Response) {
  try {
    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const { id } = req.params;
    const callerRole = getPrimaryRole(req.user?.roles);

    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.status, u.last_login_at, u.created_at, u.updated_at,
              GROUP_CONCAT(r.name) AS role_names,
              MAX(ur.assigned_by) AS assigned_by
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.id = ?
       GROUP BY u.id
       LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'STAFF_NOT_FOUND', message: 'Staff account not found.' },
      });
    }

    const formatted = formatStaffRow(rows[0]);
    if (!isStaffRoleName(formatted.role)) {
      return res.status(404).json({
        success: false,
        error: { code: 'STAFF_NOT_FOUND', message: 'Staff account not found.' },
      });
    }

    if (formatted.role === 'super_admin' && callerRole !== 'super_admin') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Admins cannot access Super Admin accounts.' },
      });
    }

    return res.json({ success: true, data: formatted });
  } catch (error: any) {
    return handleControllerError(res, error, 'STAFF_FETCH_ERROR', 'Staff:getStaffById');
  }
}

/**
 * POST /api/admin/staff
 * - Super Admin can create 'admin' or 'manager'.
 * - Admin can only create 'manager'.
 * - No one can create 'super_admin' through staff management.
 */
export async function createStaff(req: Request, res: Response) {
  try {
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: msg },
      });
    }

    const { name, email, phone, password, role, status } = parsed.data;
    const callerRole = getPrimaryRole(req.user?.roles);

    if (role === 'super_admin') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'SUPER_ADMIN_CREATION_FORBIDDEN',
          message: 'Super Admin accounts cannot be created through staff management.',
        },
      });
    }

    if (role !== 'admin' && role !== 'manager') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_STAFF_ROLE', message: 'Staff role must be either admin or manager.' },
      });
    }

    if (role === 'admin' && callerRole !== 'super_admin') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only a Super Admin can create Admin accounts.' },
      });
    }

    if (callerRole !== 'super_admin' && callerRole !== 'admin') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Insufficient permissions to create staff accounts.' },
      });
    }

    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const normalizedEmail = email.toLowerCase();
    const normalizedPhone = phone && phone.trim() !== '' ? phone.trim() : null;
    const passwordHash = await bcrypt.hash(password, 12);

    const created = await withTransaction(async (conn) => {
      const [existingEmail] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE`,
        [normalizedEmail]
      );
      if (existingEmail.length > 0) {
        throw new StaffHttpError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
      }

      if (normalizedPhone) {
        const [existingPhone] = await conn.execute<RowDataPacket[]>(
          `SELECT id FROM users WHERE phone = ? LIMIT 1 FOR UPDATE`,
          [normalizedPhone]
        );
        if (existingPhone.length > 0) {
          throw new StaffHttpError(409, 'PHONE_ALREADY_EXISTS', 'An account with this phone number already exists.');
        }
      }

      const roleId = await ensureRoleIdInTx(conn, role);
      const userId = `usr_${crypto.randomUUID()}`;

      await conn.execute(
        `INSERT INTO users (id, name, email, phone, password_hash, provider, status, email_verified)
         VALUES (?, ?, ?, ?, ?, 'local', ?, 1)`,
        [userId, name, normalizedEmail, normalizedPhone, passwordHash, status]
      );

      await conn.execute(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)`,
        [userId, roleId, req.user!.userId]
      );

      await recordStaffAuditLogInTx(conn, {
        targetUserId: userId,
        actorUserId: req.user!.userId,
        actorRole: callerRole,
        action: 'STAFF_CREATED',
        previousRole: null,
        newRole: role,
        previousStatus: null,
        newStatus: status,
        details: { name, email: normalizedEmail },
        ipAddress: req.ip || null,
      });

      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, name, email, phone, avatar_url, status, last_login_at, created_at, updated_at
         FROM users WHERE id = ? LIMIT 1`,
        [userId]
      );

      return formatStaffRow(rows[0], [role], req.user!.userId);
    });

    return res.status(201).json({ success: true, data: created });
  } catch (error: any) {
    if (error instanceof StaffHttpError) {
      return res.status(error.status).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE_ENTRY', message: 'An account with this email or phone already exists.' },
      });
    }
    return handleControllerError(res, error, 'STAFF_CREATE_ERROR', 'Staff:createStaff');
  }
}

/**
 * PATCH /api/admin/staff/:id
 * Edit staff profile details (name, email, phone, optional password reset).
 * Role and status cannot be modified via this endpoint.
 */
export async function updateStaff(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: msg },
      });
    }

    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const callerRole = getPrimaryRole(req.user?.roles);
    const { name, email, phone, password } = parsed.data;

    const updated = await withTransaction(async (conn) => {
      const locked = await getLockedStaffUserInTx(conn, id);
      if (!locked) {
        throw new StaffHttpError(404, 'STAFF_NOT_FOUND', 'Staff account not found.');
      }

      if (locked.primaryRole === 'super_admin' && callerRole !== 'super_admin') {
        throw new StaffHttpError(403, 'FORBIDDEN', 'Admins cannot modify Super Admin accounts.');
      }

      if (callerRole === 'admin' && locked.primaryRole !== 'manager') {
        throw new StaffHttpError(403, 'FORBIDDEN', 'Admins can only edit Manager accounts.');
      }

      const fields: string[] = [];
      const params: any[] = [];
      const changedFields: string[] = [];

      if (name !== undefined && name !== locked.user.name) {
        fields.push('name = ?');
        params.push(name);
        changedFields.push('name');
      }

      if (email !== undefined) {
        const normalizedEmail = email.toLowerCase();
        if (normalizedEmail !== String(locked.user.email).toLowerCase()) {
          const [dupEmail] = await conn.execute<RowDataPacket[]>(
            `SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1`,
            [normalizedEmail, id]
          );
          if (dupEmail.length > 0) {
            throw new StaffHttpError(409, 'EMAIL_ALREADY_EXISTS', 'Another account already uses this email.');
          }
          fields.push('email = ?');
          params.push(normalizedEmail);
          changedFields.push('email');
        }
      }

      if (phone !== undefined) {
        const normalizedPhone = phone && phone.trim() !== '' ? phone.trim() : null;
        if (normalizedPhone !== (locked.user.phone ? String(locked.user.phone) : null)) {
          if (normalizedPhone) {
            const [dupPhone] = await conn.execute<RowDataPacket[]>(
              `SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1`,
              [normalizedPhone, id]
            );
            if (dupPhone.length > 0) {
              throw new StaffHttpError(409, 'PHONE_ALREADY_EXISTS', 'Another account already uses this phone number.');
            }
          }
          fields.push('phone = ?');
          params.push(normalizedPhone);
          changedFields.push('phone');
        }
      }

      let passwordReset = false;
      if (password && password.length > 0) {
        const newHash = await bcrypt.hash(password, 12);
        fields.push('password_hash = ?');
        params.push(newHash);
        changedFields.push('password');
        passwordReset = true;
      }

      if (fields.length > 0) {
        params.push(id);
        await conn.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
      }

      if (passwordReset) {
        await conn.execute(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`, [id]);
      }

      if (changedFields.length > 0) {
        await recordStaffAuditLogInTx(conn, {
          targetUserId: id,
          actorUserId: req.user!.userId,
          actorRole: callerRole,
          action: 'STAFF_UPDATED',
          previousRole: locked.primaryRole,
          newRole: locked.primaryRole,
          previousStatus: String(locked.user.status),
          newStatus: String(locked.user.status),
          details: { changedFields, passwordReset },
          ipAddress: req.ip || null,
        });
      }

      const [freshRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, name, email, phone, avatar_url, status, last_login_at, created_at, updated_at
         FROM users WHERE id = ? LIMIT 1`,
        [id]
      );
      return formatStaffRow(freshRows[0], locked.roles, locked.assignedBy);
    });

    return res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error instanceof StaffHttpError) {
      return res.status(error.status).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    return handleControllerError(res, error, 'STAFF_UPDATE_ERROR', 'Staff:updateStaff');
  }
}

/**
 * PATCH /api/admin/staff/:id/status
 * Activate, deactivate, or suspend a staff account.
 * - Revokes refresh tokens when status !== 'active'.
 * - Protects the last active Super Admin and prevents self-deactivation.
 */
export async function updateStaffStatus(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateStaffStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: msg },
      });
    }

    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const callerRole = getPrimaryRole(req.user?.roles);
    const { status, reason } = parsed.data;

    const updated = await withTransaction(async (conn) => {
      const locked = await getLockedStaffUserInTx(conn, id);
      if (!locked) {
        throw new StaffHttpError(404, 'STAFF_NOT_FOUND', 'Staff account not found.');
      }

      if (id === req.user?.userId && status !== 'active') {
        throw new StaffHttpError(
          400,
          'SELF_STATUS_CHANGE_DENIED',
          'You cannot deactivate or suspend your own account.'
        );
      }

      if (locked.primaryRole === 'super_admin' && callerRole !== 'super_admin') {
        throw new StaffHttpError(403, 'FORBIDDEN', 'Admins cannot modify Super Admin account status.');
      }

      if (callerRole === 'admin' && locked.primaryRole !== 'manager') {
        throw new StaffHttpError(403, 'FORBIDDEN', 'Admins can only change the status of Manager accounts.');
      }

      const previousStatus = String(locked.user.status);

      if (locked.primaryRole === 'super_admin' && status !== 'active' && previousStatus === 'active') {
        const [activeSuperRows] = await conn.execute<RowDataPacket[]>(
          `SELECT DISTINCT u.id
           FROM users u
           JOIN user_roles ur ON u.id = ur.user_id
           JOIN roles r ON ur.role_id = r.id
           WHERE r.name = 'super_admin' AND u.status = 'active'
           FOR UPDATE`
        );
        if (activeSuperRows.length <= 1) {
          throw new StaffHttpError(
            409,
            'LAST_SUPER_ADMIN_PROTECTED',
            'Cannot deactivate or suspend the last active Super Admin account.'
          );
        }
      }

      await conn.execute(`UPDATE users SET status = ? WHERE id = ?`, [status, id]);

      let tokensRevoked = false;
      if (status !== 'active') {
        await conn.execute(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`,
          [id]
        );
        tokensRevoked = true;
      }

      await recordStaffAuditLogInTx(conn, {
        targetUserId: id,
        actorUserId: req.user!.userId,
        actorRole: callerRole,
        action: 'STAFF_STATUS_CHANGED',
        previousRole: locked.primaryRole,
        newRole: locked.primaryRole,
        previousStatus,
        newStatus: status,
        details: { ...(reason ? { reason } : {}), tokensRevoked },
        ipAddress: req.ip || null,
      });

      const [freshRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, name, email, phone, avatar_url, status, last_login_at, created_at, updated_at
         FROM users WHERE id = ? LIMIT 1`,
        [id]
      );
      return formatStaffRow(freshRows[0], locked.roles, locked.assignedBy);
    });

    return res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error instanceof StaffHttpError) {
      return res.status(error.status).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    return handleControllerError(res, error, 'STAFF_STATUS_UPDATE_ERROR', 'Staff:updateStaffStatus');
  }
}

/**
 * PATCH /api/admin/staff/:id/role
 * Reassign staff role between 'admin' and 'manager'.
 * - Only Super Admin can modify roles.
 * - Cannot promote or assign 'super_admin'.
 * - Cannot change own role.
 * - Revokes active refresh tokens immediately.
 */
export async function updateStaffRole(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateStaffRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: msg },
      });
    }

    const { role } = parsed.data;
    const callerRole = getPrimaryRole(req.user?.roles);

    if (role === 'super_admin') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'SUPER_ADMIN_PROMOTION_FORBIDDEN',
          message: 'Promoting or assigning the Super Admin role is not allowed through staff management.',
        },
      });
    }

    if (role !== 'admin' && role !== 'manager') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_STAFF_ROLE', message: 'Target role must be either admin or manager.' },
      });
    }

    if (callerRole !== 'super_admin') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only a Super Admin can modify staff roles.' },
      });
    }

    if (id === req.user?.userId) {
      return res.status(403).json({
        success: false,
        error: { code: 'SELF_ROLE_CHANGE_DENIED', message: 'Staff members cannot change their own role.' },
      });
    }

    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const updated = await withTransaction(async (conn) => {
      const locked = await getLockedStaffUserInTx(conn, id);
      if (!locked) {
        throw new StaffHttpError(404, 'STAFF_NOT_FOUND', 'Staff account not found.');
      }

      if (locked.primaryRole === 'super_admin') {
        throw new StaffHttpError(
          403,
          'SUPER_ADMIN_ROLE_PROTECTED',
          'Super Admin account roles cannot be modified through staff management.'
        );
      }

      const newRoleId = await ensureRoleIdInTx(conn, role);
      const previousRole = locked.primaryRole;

      await conn.execute(`DELETE FROM user_roles WHERE user_id = ?`, [id]);
      await conn.execute(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)`,
        [id, newRoleId, req.user!.userId]
      );

      await conn.execute(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`,
        [id]
      );

      await recordStaffAuditLogInTx(conn, {
        targetUserId: id,
        actorUserId: req.user!.userId,
        actorRole: callerRole,
        action: 'STAFF_ROLE_CHANGED',
        previousRole,
        newRole: role,
        previousStatus: String(locked.user.status),
        newStatus: String(locked.user.status),
        details: { tokensRevoked: true },
        ipAddress: req.ip || null,
      });

      const [freshRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, name, email, phone, avatar_url, status, last_login_at, created_at, updated_at
         FROM users WHERE id = ? LIMIT 1`,
        [id]
      );
      return formatStaffRow(freshRows[0], [role], req.user!.userId);
    });

    return res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error instanceof StaffHttpError) {
      return res.status(error.status).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    return handleControllerError(res, error, 'STAFF_ROLE_UPDATE_ERROR', 'Staff:updateStaffRole');
  }
}

/**
 * GET /api/admin/staff/audit-logs
 * Super Admin only: inspect staff creation, role changes, and account status audit logs.
 */
export async function getStaffAuditLogs(req: Request, res: Response) {
  try {
    if (!(await isDbLive())) {
      return sendDbUnavailable(res);
    }

    const pageNum = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const countRows = await dbQuery<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM staff_audit_logs`);
    const total = Number(countRows[0]?.total || 0);

    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT l.id, l.target_user_id, l.actor_user_id, l.actor_role, l.action,
              l.previous_role, l.new_role, l.previous_status, l.new_status,
              l.details_json, l.ip_address, l.created_at,
              tu.name AS target_name, tu.email AS target_email,
              au.name AS actor_name, au.email AS actor_email
       FROM staff_audit_logs l
       LEFT JOIN users tu ON l.target_user_id = tu.id
       LEFT JOIN users au ON l.actor_user_id = au.id
       ORDER BY l.created_at DESC
       LIMIT ? OFFSET ?`,
      [limitNum, offset]
    );

    return res.json({
      success: true,
      data: rows,
      meta: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'STAFF_AUDIT_ERROR', 'Staff:getStaffAuditLogs');
  }
}
