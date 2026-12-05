import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { dbQuery, dbExecute, withTransaction } from '../config/db.ts';
import { isMockDataEnabled, requireJwtConfig } from '../config/env.ts';
import { mockRepo } from '../services/mockRepository.ts';
import { isDbLive } from '../utils/controllerError.ts';
import { SENSITIVE_SETTING_KEY_PATTERN } from '../validators/domainValidators.ts';
import { SEED_PAYMENT_METHODS } from '../../database/seedData.ts';
import { getPaymentProvider, resolvePaymentMethodCode } from './providers/registry.ts';
import {
  ALLOWED_PAYMENT_TRANSITIONS,
  normalizePaymentStatus,
  PAYMENT_METHODS,
  PaymentActor,
  PaymentMethodCode,
  PaymentMethodConfigRecord,
  PaymentStatus,
} from './types.ts';

export class PaymentServiceError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ProofFilePayload {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export interface AdminPaymentFilters {
  page?: number;
  limit?: number;
  status?: string;
  method?: string;
  trxId?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

function parseJsonSafe(raw: unknown): any {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

const PRIVATE_PAYMENT_SENSITIVE_KEY_PATTERN =
  /(proof_image_url|proof_url|proof_data|cloudinary_url|cloudinary_public_id)/i;

function stripSensitiveDeep(value: any): any {
  if (Array.isArray(value)) return value.map(stripSensitiveDeep);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_SETTING_KEY_PATTERN.test(k) || PRIVATE_PAYMENT_SENSITIVE_KEY_PATTERN.test(k)) continue;
    out[k] = stripSensitiveDeep(v);
  }
  return out;
}

export function sanitizePaymentRecord(row: any, includeAdminFields = false) {
  if (!row) return null;
  const status = normalizePaymentStatus(row.status);
  const amount = Number(row.amount || 0);
  const refundedAmount = Number(row.refunded_amount || 0);
  const hasProof = Boolean(row.proof_mime && Number(row.proof_size || 0) > 0);

  const base: Record<string, any> = {
    id: String(row.id),
    order_id: String(row.order_id),
    order_number: row.order_number || undefined,
    order_status: row.order_status || undefined,
    order_total: row.order_total !== undefined ? Number(row.order_total) : amount,
    customer_name: row.shipping_name || row.guest_name || undefined,
    customer_email: row.shipping_email || row.guest_email || undefined,
    customer_phone: row.shipping_phone || row.guest_phone || undefined,
    user_id: row.order_user_id ?? row.user_id ?? null,
    method: row.method,
    status,
    amount,
    refunded_amount: refundedAmount,
    refundable_amount: Math.max(0, Number((amount - refundedAmount).toFixed(2))),
    currency: row.currency || 'BDT',
    provider: row.provider || row.method,
    gateway_connected: Boolean(row.gateway_connected),
    sender_number: row.sender_number || null,
    bank_name: row.bank_name || null,
    sender_account: row.sender_account || null,
    trx_id: row.trx_id || row.transaction_id || null,
    transaction_id: row.transaction_id || row.trx_id || null,
    verified_by: row.verified_by || null,
    verified_at: row.verified_at || null,
    rejection_reason: row.rejection_reason || null,
    failure_reason: row.failure_reason || null,
    notes: row.notes || null,
    has_proof: hasProof,
    proof_filename: hasProof ? row.proof_filename || 'proof' : null,
    proof_mime: hasProof ? row.proof_mime : null,
    proof_size: hasProof ? Number(row.proof_size) : null,
    proof_uploaded_at: row.proof_uploaded_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (includeAdminFields) {
    base.idempotency_key = row.idempotency_key || null;
    base.raw_response = stripSensitiveDeep(parseJsonSafe(row.raw_response));
  }

  return base;
}

function formatMethodRecord(row: any): PaymentMethodConfigRecord {
  const code = (resolvePaymentMethodCode(String(row.code)) || 'COD') as PaymentMethodCode;
  const provider = getPaymentProvider(code);
  const gatewayConnected = provider.isConfigured();
  const rawMode = row.mode || provider.mode;
  const effectiveMode =
    rawMode === 'gateway_disconnected' && gatewayConnected
      ? 'gateway_live'
      : rawMode;

  return {
    code,
    name: String(row.name || provider.displayName),
    name_bn: row.name_bn || null,
    description: row.description || null,
    enabled: Boolean(row.enabled),
    mode: effectiveMode,
    instructions: row.instructions || null,
    account_details_json: stripSensitiveDeep(parseJsonSafe(row.account_details_json)) || {},
    display_order: Number(row.display_order || 0),
    gateway_connected: gatewayConnected,
  };
}

export function issueGuestProofUploadToken(paymentId: string, orderId: string): string {
  const { accessSecret } = requireJwtConfig();
  return jwt.sign(
    { purpose: 'payment_proof_upload', paymentId, orderId },
    accessSecret,
    { expiresIn: '15m' }
  );
}

export function verifyGuestProofUploadToken(token: string, expectedPaymentId: string): boolean {
  try {
    const { accessSecret } = requireJwtConfig();
    const decoded = jwt.verify(token, accessSecret) as any;
    return decoded?.purpose === 'payment_proof_upload' && decoded?.paymentId === expectedPaymentId;
  } catch {
    return false;
  }
}

export function detectProofMagicType(buffer: Buffer): { ext: string; mime: string } | null {
  if (!buffer || buffer.length < 5) return null;

  // PDF: %PDF-
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { ext: 'pdf', mime: 'application/pdf' };
  }

  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

export async function recordTransactionInTx(
  conn: PoolConnection,
  input: {
    paymentId: string;
    orderId: string;
    provider: string;
    type: 'AUTHORIZE' | 'CAPTURE' | 'PAYMENT' | 'VERIFICATION' | 'REFUND' | 'WEBHOOK' | 'MANUAL_REVIEW' | 'STATUS_UPDATE';
    status: string;
    amount: number;
    currency?: string;
    externalTrxId?: string | null;
    idempotencyKey?: string | null;
    rawPayload?: Record<string, any> | null;
    notes?: string | null;
    createdBy?: string | null;
  }
): Promise<string> {
  const txId = `ptx-${crypto.randomUUID().slice(0, 16)}`;
  await conn.execute(
    `INSERT INTO payment_transactions
      (id, payment_id, order_id, provider, type, status, amount, currency, external_trx_id, idempotency_key, raw_payload, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      txId,
      input.paymentId,
      input.orderId,
      input.provider,
      input.type,
      input.status,
      input.amount,
      input.currency || 'BDT',
      input.externalTrxId || null,
      input.idempotencyKey || null,
      input.rawPayload ? JSON.stringify(stripSensitiveDeep(input.rawPayload)) : null,
      input.notes || null,
      input.createdBy || null,
    ]
  );
  return txId;
}

export async function recordAuditLogInTx(
  conn: PoolConnection,
  input: {
    paymentId?: string | null;
    orderId?: string | null;
    actor: PaymentActor;
    action: string;
    previousStatus?: string | null;
    newStatus?: string | null;
    reason?: string | null;
    metadata?: Record<string, any> | null;
  }
): Promise<string> {
  const logId = `pal-${crypto.randomUUID().slice(0, 16)}`;
  const primaryRole = input.actor.roles.includes('super_admin')
    ? 'super_admin'
    : input.actor.roles.includes('admin')
      ? 'admin'
      : input.actor.userId
        ? 'customer'
        : 'guest';
  await conn.execute(
    `INSERT INTO payment_audit_logs
      (id, payment_id, order_id, actor_id, actor_role, action, previous_status, new_status, reason, metadata_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      logId,
      input.paymentId || null,
      input.orderId || null,
      input.actor.userId || null,
      primaryRole,
      input.action,
      input.previousStatus || null,
      input.newStatus || null,
      input.reason || null,
      input.metadata ? JSON.stringify(stripSensitiveDeep(input.metadata)) : null,
      input.actor.ipAddress || null,
    ]
  );
  return logId;
}

function recordMockTransaction(entry: any) {
  mockRepo.paymentTransactions.unshift({
    id: `ptx-${crypto.randomUUID().slice(0, 12)}`,
    created_at: new Date().toISOString(),
    ...entry,
  });
}

function recordMockAuditLog(entry: any) {
  mockRepo.paymentAuditLogs.unshift({
    id: `pal-${crypto.randomUUID().slice(0, 12)}`,
    created_at: new Date().toISOString(),
    ...entry,
  });
}

// =============================================================
// 1. PAYMENT METHODS CONFIGURATION
// =============================================================

export async function listPaymentMethods(includeDisabled = false): Promise<PaymentMethodConfigRecord[]> {
  if (await isDbLive()) {
    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT code, name, name_bn, description, enabled, mode, instructions, account_details_json, display_order
       FROM payment_methods
       ${includeDisabled ? '' : 'WHERE enabled = 1'}
       ORDER BY display_order ASC`
    );
    if (rows.length > 0) {
      return rows.map(formatMethodRecord);
    }
    // If table exists but hasn't been seeded yet, fall back to clean defaults filtered by enabled
    const defaults = SEED_PAYMENT_METHODS.map((m) =>
      formatMethodRecord({ ...m, enabled: m.enabled ? 1 : 0, account_details_json: m.accountDetails, display_order: m.displayOrder })
    );
    return includeDisabled ? defaults : defaults.filter((m) => m.enabled);
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }

  const list = mockRepo.paymentMethods
    .filter((m) => includeDisabled || Boolean(m.enabled))
    .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0))
    .map(formatMethodRecord);
  return list;
}

export async function ensurePaymentMethodEnabledInTx(
  conn: PoolConnection,
  methodCode: PaymentMethodCode
): Promise<PaymentMethodConfigRecord> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT code, name, name_bn, description, enabled, mode, instructions, account_details_json, display_order
     FROM payment_methods WHERE code = ? LIMIT 1`,
    [methodCode]
  );

  if (rows.length === 0) {
    // Allow default seeded method fallback if payment_methods table wasn't seeded yet
    const seed = SEED_PAYMENT_METHODS.find((m) => m.code === methodCode);
    if (!seed || !seed.enabled) {
      throw new PaymentServiceError(400, 'PAYMENT_METHOD_DISABLED', `Payment method ${methodCode} is not available.`);
    }
    return formatMethodRecord({ ...seed, enabled: 1, account_details_json: seed.accountDetails, display_order: seed.displayOrder });
  }

  const formatted = formatMethodRecord(rows[0]);
  if (!formatted.enabled) {
    throw new PaymentServiceError(
      400,
      'PAYMENT_METHOD_DISABLED',
      `Payment method "${formatted.name}" is currently disabled by administrator.`
    );
  }
  return formatted;
}

export async function updatePaymentMethodSettings(
  codeRaw: string,
  updates: {
    enabled?: boolean;
    name?: string;
    name_bn?: string | null;
    description?: string | null;
    instructions?: string | null;
    account_details?: Record<string, any> | null;
    display_order?: number;
  },
  actor: PaymentActor
): Promise<PaymentMethodConfigRecord> {
  const code = resolvePaymentMethodCode(codeRaw);
  if (!code) {
    throw new PaymentServiceError(400, 'INVALID_PAYMENT_METHOD', `Unsupported payment method "${codeRaw}".`);
  }

  // Reject any secret-like keys in account_details
  if (updates.account_details) {
    for (const key of Object.keys(updates.account_details)) {
      if (SENSITIVE_SETTING_KEY_PATTERN.test(key)) {
        throw new PaymentServiceError(
          400,
          'FORBIDDEN_SECRET_FIELD',
          `Sensitive field "${key}" must not be stored in payment method settings.`
        );
      }
    }
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM payment_methods WHERE code = ? LIMIT 1 FOR UPDATE`,
        [code]
      );
      if (rows.length === 0) {
        const seed = SEED_PAYMENT_METHODS.find((m) => m.code === code)!;
        await conn.execute(
          `INSERT INTO payment_methods (code, name, name_bn, description, enabled, mode, instructions, account_details_json, display_order, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            seed.code,
            seed.name,
            seed.name_bn,
            seed.description,
            seed.enabled ? 1 : 0,
            seed.mode,
            seed.instructions,
            JSON.stringify(seed.accountDetails),
            seed.displayOrder,
            actor.userId,
          ]
        );
      }

      const [freshRows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM payment_methods WHERE code = ? LIMIT 1`,
        [code]
      );
      const current = freshRows[0];

      const nextEnabled = updates.enabled !== undefined ? (updates.enabled ? 1 : 0) : Number(current.enabled);
      const nextName = updates.name !== undefined ? updates.name : String(current.name);
      const nextNameBn = updates.name_bn !== undefined ? updates.name_bn : current.name_bn;
      const nextDesc = updates.description !== undefined ? updates.description : current.description;
      const nextInst = updates.instructions !== undefined ? updates.instructions : current.instructions;
      const currentDetails = parseJsonSafe(current.account_details_json) || {};
      const nextDetails =
        updates.account_details !== undefined
          ? stripSensitiveDeep({ ...currentDetails, ...(updates.account_details || {}) })
          : currentDetails;
      const nextOrder = updates.display_order !== undefined ? updates.display_order : Number(current.display_order || 0);

      await conn.execute(
        `UPDATE payment_methods
         SET enabled = ?, name = ?, name_bn = ?, description = ?, instructions = ?, account_details_json = ?, display_order = ?, updated_by = ?
         WHERE code = ?`,
        [nextEnabled, nextName, nextNameBn, nextDesc, nextInst, JSON.stringify(nextDetails), nextOrder, actor.userId, code]
      );

      await recordAuditLogInTx(conn, {
        actor,
        action: 'PAYMENT_METHOD_UPDATED',
        previousStatus: current.enabled ? 'ENABLED' : 'DISABLED',
        newStatus: nextEnabled ? 'ENABLED' : 'DISABLED',
        reason: `Payment method ${code} settings updated`,
        metadata: { code, enabled: Boolean(nextEnabled) },
      });

      const [updatedRows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM payment_methods WHERE code = ? LIMIT 1`,
        [code]
      );
      return formatMethodRecord(updatedRows[0]);
    });
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }

  const idx = mockRepo.paymentMethods.findIndex((m) => m.code === code);
  if (idx === -1) {
    throw new PaymentServiceError(404, 'METHOD_NOT_FOUND', `Payment method ${code} not found`);
  }
  const existing = mockRepo.paymentMethods[idx];
  const updated = {
    ...existing,
    ...(updates.enabled !== undefined ? { enabled: updates.enabled ? 1 : 0 } : {}),
    ...(updates.name !== undefined ? { name: updates.name } : {}),
    ...(updates.name_bn !== undefined ? { name_bn: updates.name_bn } : {}),
    ...(updates.description !== undefined ? { description: updates.description } : {}),
    ...(updates.instructions !== undefined ? { instructions: updates.instructions } : {}),
    ...(updates.account_details !== undefined
      ? { account_details_json: stripSensitiveDeep({ ...(existing.account_details_json || {}), ...updates.account_details }) }
      : {}),
    ...(updates.display_order !== undefined ? { display_order: updates.display_order } : {}),
    updated_at: new Date().toISOString(),
  };
  mockRepo.paymentMethods[idx] = updated;
  recordMockAuditLog({
    action: 'PAYMENT_METHOD_UPDATED',
    actor_id: actor.userId,
    previous_status: existing.enabled ? 'ENABLED' : 'DISABLED',
    new_status: updated.enabled ? 'ENABLED' : 'DISABLED',
    reason: `Payment method ${code} updated`,
  });
  return formatMethodRecord(updated);
}

// =============================================================
// 2. PAYMENT CREATION (Inside Transaction & Standalone Retry/Create)
// =============================================================

export async function createPaymentInTx(
  conn: PoolConnection,
  input: {
    orderId: string;
    orderNumber: string;
    method: PaymentMethodCode;
    authoritativeAmount: number;
    requestedAmount?: number | null;
    currency?: string;
    customerName?: string | null;
    customerEmail?: string | null;
    customerPhone?: string | null;
    senderNumber?: string | null;
    bankName?: string | null;
    senderAccount?: string | null;
    trxId?: string | null;
    idempotencyKey?: string | null;
    actor: PaymentActor;
  }
) {
  const currency = input.currency || 'BDT';
  if (!Number.isFinite(input.authoritativeAmount) || input.authoritativeAmount <= 0) {
    throw new PaymentServiceError(400, 'INVALID_PAYMENT_AMOUNT', 'Order payment amount must be greater than zero.');
  }

  if (
    input.requestedAmount !== undefined &&
    input.requestedAmount !== null &&
    Math.abs(Number(input.requestedAmount) - input.authoritativeAmount) > 0.01
  ) {
    throw new PaymentServiceError(
      400,
      'INVALID_PAYMENT_AMOUNT',
      `Requested payment amount (${input.requestedAmount}) does not match authoritative order total (${input.authoritativeAmount}).`
    );
  }

  // Idempotency key dedupe
  if (input.idempotencyKey) {
    const [existingByIdem] = await conn.execute<RowDataPacket[]>(
      `SELECT * FROM payments WHERE idempotency_key = ? LIMIT 1`,
      [input.idempotencyKey]
    );
    if (existingByIdem.length > 0) {
      return {
        payment: sanitizePaymentRecord(existingByIdem[0], false)!,
        idempotentReplay: true,
      };
    }
  }

  // Prevent duplicate active or paid payments per order
  const [existingOrderPays] = await conn.execute<RowDataPacket[]>(
    `SELECT * FROM payments WHERE order_id = ? LIMIT 1 FOR UPDATE`,
    [input.orderId]
  );

  if (existingOrderPays.length > 0) {
    const existing = existingOrderPays[0];
    const currentStatus = normalizePaymentStatus(existing.status);
    if (
      currentStatus === 'PAID' ||
      currentStatus === 'PARTIALLY_REFUNDED' ||
      currentStatus === 'REFUNDED' ||
      currentStatus === 'PENDING' ||
      currentStatus === 'PROCESSING'
    ) {
      throw new PaymentServiceError(
        409,
        'DUPLICATE_PAYMENT_PREVENTED',
        `Order already has an active or completed payment (${currentStatus}).`
      );
    }

    // Retry allowed when previous payment was FAILED or CANCELLED: update existing row cleanly
    const provider = getPaymentProvider(input.method);
    const created = await provider.createPayment({
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      amount: input.authoritativeAmount,
      currency,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      senderNumber: input.senderNumber,
      bankName: input.bankName,
      senderAccount: input.senderAccount,
      trxId: input.trxId,
      idempotencyKey: input.idempotencyKey,
    });

    const paymentId = String(existing.id);
    await conn.execute(
      `UPDATE payments
       SET method = ?, status = ?, amount = ?, currency = ?, provider = ?, gateway_connected = ?,
           sender_number = ?, bank_name = ?, sender_account = ?, trx_id = ?, transaction_id = ?,
           idempotency_key = ?, failure_reason = NULL, rejection_reason = NULL, raw_response = ?, notes = ?
       WHERE id = ?`,
      [
        input.method,
        created.status,
        input.authoritativeAmount,
        currency,
        provider.code,
        created.gatewayConnected ? 1 : 0,
        input.senderNumber || null,
        input.bankName || null,
        input.senderAccount || null,
        created.externalTrxId || input.trxId || null,
        created.externalTrxId || input.trxId || null,
        input.idempotencyKey || null,
        JSON.stringify(created.rawResponse),
        created.notes,
        paymentId,
      ]
    );

    await conn.execute(`UPDATE orders SET payment_method = ?, payment_status = ? WHERE id = ?`, [
      input.method,
      created.status,
      input.orderId,
    ]);

    await recordTransactionInTx(conn, {
      paymentId,
      orderId: input.orderId,
      provider: provider.code,
      type: 'PAYMENT',
      status: created.status,
      amount: input.authoritativeAmount,
      currency,
      externalTrxId: created.externalTrxId || input.trxId || null,
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:retry` : null,
      rawPayload: created.rawResponse,
      notes: 'Payment re-initiated after previous failed/cancelled attempt',
      createdBy: input.actor.userId,
    });

    await recordAuditLogInTx(conn, {
      paymentId,
      orderId: input.orderId,
      actor: input.actor,
      action: 'PAYMENT_REINITIATED',
      previousStatus: currentStatus,
      newStatus: created.status,
      reason: `Payment re-created via ${input.method}`,
    });

    const [fresh] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
    return {
      payment: sanitizePaymentRecord(fresh[0], false)!,
      idempotentReplay: false,
    };
  }

  const provider = getPaymentProvider(input.method);
  const created = await provider.createPayment({
    orderId: input.orderId,
    orderNumber: input.orderNumber,
    amount: input.authoritativeAmount,
    currency,
    customerName: input.customerName,
    customerEmail: input.customerEmail,
    customerPhone: input.customerPhone,
    senderNumber: input.senderNumber,
    bankName: input.bankName,
    senderAccount: input.senderAccount,
    trxId: input.trxId,
    idempotencyKey: input.idempotencyKey,
  });

  const paymentId = `pay-${crypto.randomUUID().slice(0, 16)}`;
  await conn.execute(
    `INSERT INTO payments (
      id, order_id, method, status, amount, refunded_amount, currency, provider, gateway_connected,
      sender_number, bank_name, sender_account, trx_id, transaction_id, idempotency_key,
      raw_response, notes
    ) VALUES (?, ?, ?, ?, ?, 0.00, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      paymentId,
      input.orderId,
      input.method,
      created.status,
      input.authoritativeAmount,
      currency,
      provider.code,
      created.gatewayConnected ? 1 : 0,
      input.senderNumber || null,
      input.bankName || null,
      input.senderAccount || null,
      created.externalTrxId || input.trxId || null,
      created.externalTrxId || input.trxId || null,
      input.idempotencyKey || null,
      JSON.stringify(created.rawResponse),
      created.notes,
    ]
  );

  await recordTransactionInTx(conn, {
    paymentId,
    orderId: input.orderId,
    provider: provider.code,
    type: 'PAYMENT',
    status: created.status,
    amount: input.authoritativeAmount,
    currency,
    externalTrxId: created.externalTrxId || input.trxId || null,
    idempotencyKey: input.idempotencyKey || null,
    rawPayload: created.rawResponse,
    notes: created.notes,
    createdBy: input.actor.userId,
  });

  await recordAuditLogInTx(conn, {
    paymentId,
    orderId: input.orderId,
    actor: input.actor,
    action: 'PAYMENT_CREATED',
    previousStatus: null,
    newStatus: created.status,
    reason: `Initialized ${input.method} payment (${created.gatewayConnected ? 'gateway live' : 'gateway disconnected/manual'})`,
  });

  const [inserted] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
  return {
    payment: sanitizePaymentRecord(inserted[0], false)!,
    idempotentReplay: false,
  };
}

export async function createStandalonePayment(
  input: {
    orderId: string;
    method: PaymentMethodCode;
    requestedAmount?: number | null;
    senderNumber?: string | null;
    bankName?: string | null;
    senderAccount?: string | null;
    trxId?: string | null;
    idempotencyKey?: string | null;
  },
  actor: PaymentActor
) {
  const isAdmin = actor.roles.some((r) => r === 'admin' || r === 'super_admin');

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [orderRows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM orders WHERE id = ? OR order_number = ? LIMIT 1 FOR UPDATE`,
        [input.orderId, input.orderId]
      );
      if (orderRows.length === 0) {
        throw new PaymentServiceError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }
      const order = orderRows[0];
      if (!isAdmin && (!actor.userId || order.user_id !== actor.userId)) {
        throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to create payment for this order.');
      }
      if (order.status === 'Cancelled') {
        throw new PaymentServiceError(400, 'ORDER_CANCELLED', 'Cannot initiate payment for a cancelled order.');
      }

      await ensurePaymentMethodEnabledInTx(conn, input.method);

      const res = await createPaymentInTx(conn, {
        orderId: String(order.id),
        orderNumber: String(order.order_number),
        method: input.method,
        authoritativeAmount: Number(order.total),
        requestedAmount: input.requestedAmount,
        customerName: order.shipping_name,
        customerEmail: order.shipping_email,
        customerPhone: order.shipping_phone,
        senderNumber: input.senderNumber,
        bankName: input.bankName,
        senderAccount: input.senderAccount,
        trxId: input.trxId,
        idempotencyKey: input.idempotencyKey,
        actor,
      });

      return res;
    });
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }

  const order = mockRepo.orders.find((o) => o.id === input.orderId || o.order_number === input.orderId);
  if (!order) throw new PaymentServiceError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (!isAdmin && (!actor.userId || order.user_id !== actor.userId)) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to create payment for this order.');
  }
  const authoritativeAmount = Number(order.total);
  if (input.requestedAmount !== undefined && input.requestedAmount !== null && Math.abs(Number(input.requestedAmount) - authoritativeAmount) > 0.01) {
    throw new PaymentServiceError(400, 'INVALID_PAYMENT_AMOUNT', 'Payment amount mismatch.');
  }
  if (input.idempotencyKey) {
    const existingIdem = mockRepo.payments.find((p) => p.idempotency_key === input.idempotencyKey);
    if (existingIdem) {
      return { payment: sanitizePaymentRecord(existingIdem, false)!, idempotentReplay: true };
    }
  }
  const existingPay = mockRepo.payments.find((p) => p.order_id === order.id);
  if (existingPay && ['PENDING', 'PROCESSING', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(normalizePaymentStatus(existingPay.status))) {
    throw new PaymentServiceError(409, 'DUPLICATE_PAYMENT_PREVENTED', 'Order already has an active or completed payment.');
  }
  const provider = getPaymentProvider(input.method);
  const created = await provider.createPayment({
    orderId: order.id,
    orderNumber: order.order_number,
    amount: authoritativeAmount,
    currency: 'BDT',
    senderNumber: input.senderNumber,
    bankName: input.bankName,
    senderAccount: input.senderAccount,
    trxId: input.trxId,
    idempotencyKey: input.idempotencyKey,
  });
  const paymentObj = {
    id: `pay-${crypto.randomUUID().slice(0, 12)}`,
    order_id: order.id,
    order_number: order.order_number,
    order_user_id: order.user_id,
    method: input.method,
    status: created.status,
    amount: authoritativeAmount,
    refunded_amount: 0,
    currency: 'BDT',
    provider: provider.code,
    gateway_connected: created.gatewayConnected ? 1 : 0,
    sender_number: input.senderNumber || null,
    bank_name: input.bankName || null,
    sender_account: input.senderAccount || null,
    trx_id: created.externalTrxId || input.trxId || null,
    transaction_id: created.externalTrxId || input.trxId || null,
    idempotency_key: input.idempotencyKey || null,
    raw_response: created.rawResponse,
    notes: created.notes,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  mockRepo.payments.unshift(paymentObj);
  return { payment: sanitizePaymentRecord(paymentObj, false)!, idempotentReplay: false };
}

// =============================================================
// 3. MANUAL PAYMENT PROOF SUBMISSION & PRIVATE RETRIEVAL
// =============================================================

export async function submitManualProof(input: {
  paymentId: string;
  senderNumber?: string | null;
  bankName?: string | null;
  senderAccount?: string | null;
  trxId?: string | null;
  notes?: string | null;
  clearUserCart?: boolean;
  proofFile?: ProofFilePayload | null;
  guestUploadToken?: string | null;
  actor: PaymentActor;
}) {
  const isAdmin = input.actor.roles.some((r) => r === 'admin' || r === 'super_admin');
  let validatedProof: { filename: string; mime: string; size: number; buffer: Buffer } | null = null;

  if (input.proofFile) {
    const detected = detectProofMagicType(input.proofFile.buffer);
    if (!detected) {
      throw new PaymentServiceError(
        400,
        'INVALID_PROOF_FILE',
        'Payment proof must be a valid JPG, PNG, WebP image or PDF document.'
      );
    }
    const declMime = (input.proofFile.mimetype || '').toLowerCase();
    const origName = (input.proofFile.originalname || '').toLowerCase();
    const consistent =
      (detected.mime === 'image/jpeg' && (declMime === 'image/jpeg' || declMime === 'image/jpg') && /\.jpe?g$/i.test(origName)) ||
      (detected.mime === 'image/png' && declMime === 'image/png' && /\.png$/i.test(origName)) ||
      (detected.mime === 'image/webp' && declMime === 'image/webp' && /\.webp$/i.test(origName)) ||
      (detected.mime === 'application/pdf' && declMime === 'application/pdf' && /\.pdf$/i.test(origName));

    if (!consistent) {
      throw new PaymentServiceError(
        400,
        'INVALID_PROOF_FILE',
        'Proof file content does not match declared file extension or MIME type.'
      );
    }

    validatedProof = {
      filename: (input.proofFile.originalname || `proof.${detected.ext}`).slice(0, 250),
      mime: detected.mime,
      size: input.proofFile.size || input.proofFile.buffer.length,
      buffer: input.proofFile.buffer,
    };
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT p.*, o.user_id AS order_user_id, o.status AS order_status
         FROM payments p
         JOIN orders o ON p.order_id = o.id
         WHERE p.id = ? OR p.order_id = ? LIMIT 1 FOR UPDATE`,
        [input.paymentId, input.paymentId]
      );
      if (rows.length === 0) {
        throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment record not found.');
      }

      const payment = rows[0];
      const paymentId = String(payment.id);
      const tokenAuthorized = input.guestUploadToken
        ? verifyGuestProofUploadToken(input.guestUploadToken, paymentId)
        : false;
      const ownerAuthorized = Boolean(input.actor.userId && payment.order_user_id === input.actor.userId);

      if (!isAdmin && !ownerAuthorized && !tokenAuthorized) {
        throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to submit payment proof for this payment.');
      }

      const currentStatus = normalizePaymentStatus(payment.status);
      if (currentStatus === 'PAID' || currentStatus === 'REFUNDED' || currentStatus === 'CANCELLED') {
        throw new PaymentServiceError(
          400,
          'INVALID_PAYMENT_STATE',
          `Cannot submit payment proof when payment is in ${currentStatus} status.`
        );
      }

      const nextTrx = input.trxId?.trim() || payment.trx_id || payment.transaction_id || null;
      await conn.execute(
        `UPDATE payments
         SET sender_number = COALESCE(?, sender_number),
             bank_name = COALESCE(?, bank_name),
             sender_account = COALESCE(?, sender_account),
             trx_id = COALESCE(?, trx_id),
             transaction_id = COALESCE(?, transaction_id),
             notes = COALESCE(?, notes),
             proof_filename = COALESCE(?, proof_filename),
             proof_mime = COALESCE(?, proof_mime),
             proof_size = COALESCE(?, proof_size),
             proof_data = COALESCE(?, proof_data),
             proof_uploaded_at = IF(? IS NOT NULL, NOW(), proof_uploaded_at),
             status = 'PENDING'
         WHERE id = ?`,
        [
          input.senderNumber?.trim() || null,
          input.bankName?.trim() || null,
          input.senderAccount?.trim() || null,
          nextTrx,
          nextTrx,
          input.notes?.trim() || null,
          validatedProof?.filename || null,
          validatedProof?.mime || null,
          validatedProof?.size || null,
          validatedProof?.buffer || null,
          validatedProof ? 1 : null,
          paymentId,
        ]
      );

      await recordTransactionInTx(conn, {
        paymentId,
        orderId: String(payment.order_id),
        provider: String(payment.provider || payment.method),
        type: 'MANUAL_REVIEW',
        status: 'PENDING',
        amount: Number(payment.amount),
        externalTrxId: nextTrx,
        rawPayload: {
          hasProofFile: Boolean(validatedProof),
          proofFilename: validatedProof?.filename || null,
          bankName: input.bankName || null,
        },
        notes: 'Customer submitted manual payment reference/proof for admin review',
        createdBy: input.actor.userId,
      });

      await recordAuditLogInTx(conn, {
        paymentId,
        orderId: String(payment.order_id),
        actor: input.actor,
        action: 'PROOF_SUBMITTED',
        previousStatus: currentStatus,
        newStatus: 'PENDING',
        reason: validatedProof ? 'Customer uploaded private payment proof' : 'Customer updated transaction reference',
      });

      if (input.clearUserCart && validatedProof && input.actor.userId && payment.order_user_id === input.actor.userId) {
        await conn.execute(
          `DELETE ci FROM cart_items ci JOIN carts c ON ci.cart_id = c.id WHERE c.user_id = ?`,
          [input.actor.userId]
        );
      }

      const [updated] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
      return sanitizePaymentRecord(updated[0], isAdmin);
    });
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }

  const idx = mockRepo.payments.findIndex((p) => p.id === input.paymentId || p.order_id === input.paymentId);
  if (idx === -1) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  const p = mockRepo.payments[idx];
  const order = mockRepo.orders.find((o) => o.id === p.order_id);
  const ownerAuthorized = Boolean(input.actor.userId && order?.user_id === input.actor.userId);
  const tokenAuthorized = input.guestUploadToken ? verifyGuestProofUploadToken(input.guestUploadToken, p.id) : false;
  if (!isAdmin && !ownerAuthorized && !tokenAuthorized) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to submit proof for this payment.');
  }
  mockRepo.payments[idx] = {
    ...p,
    ...(input.senderNumber ? { sender_number: input.senderNumber.trim() } : {}),
    ...(input.bankName ? { bank_name: input.bankName.trim() } : {}),
    ...(input.senderAccount ? { sender_account: input.senderAccount.trim() } : {}),
    ...(input.trxId ? { trx_id: input.trxId.trim(), transaction_id: input.trxId.trim() } : {}),
    ...(validatedProof
      ? {
          proof_filename: validatedProof.filename,
          proof_mime: validatedProof.mime,
          proof_size: validatedProof.size,
          proof_data: validatedProof.buffer,
          proof_uploaded_at: new Date().toISOString(),
        }
      : {}),
    status: 'PENDING',
    updated_at: new Date().toISOString(),
  };
  return sanitizePaymentRecord(mockRepo.payments[idx], isAdmin);
}

export async function getPrivatePaymentProof(paymentId: string, actor: PaymentActor) {
  if (!actor.userId) {
    throw new PaymentServiceError(401, 'UNAUTHORIZED', 'Authentication is required to view payment proofs.');
  }
  const isAdmin = actor.roles.some((r) => r === 'admin' || r === 'super_admin');

  if (await isDbLive()) {
    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT p.id, p.order_id, p.proof_filename, p.proof_mime, p.proof_size, p.proof_data, o.user_id AS order_user_id
       FROM payments p
       JOIN orders o ON p.order_id = o.id
       WHERE p.id = ? OR p.order_id = ? LIMIT 1`,
      [paymentId, paymentId]
    );
    if (rows.length === 0) {
      throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
    }
    const row = rows[0];
    if (!isAdmin && row.order_user_id !== actor.userId) {
      throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to access this private payment proof.');
    }
    if (!row.proof_data || !row.proof_mime) {
      throw new PaymentServiceError(404, 'PROOF_NOT_FOUND', 'No payment proof has been uploaded for this payment.');
    }
    const buf = Buffer.isBuffer(row.proof_data) ? row.proof_data : Buffer.from(row.proof_data);
    return {
      filename: String(row.proof_filename || 'proof'),
      mime: String(row.proof_mime),
      buffer: buf,
    };
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }
  const p = mockRepo.payments.find((item) => item.id === paymentId || item.order_id === paymentId);
  if (!p) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
  const order = mockRepo.orders.find((o) => o.id === p.order_id);
  if (!isAdmin && order?.user_id !== actor.userId) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to access this private payment proof.');
  }
  if (!p.proof_data || !p.proof_mime) {
    throw new PaymentServiceError(404, 'PROOF_NOT_FOUND', 'No payment proof uploaded.');
  }
  return {
    filename: String(p.proof_filename || 'proof'),
    mime: String(p.proof_mime),
    buffer: Buffer.isBuffer(p.proof_data) ? p.proof_data : Buffer.from(p.proof_data),
  };
}

// =============================================================
// 4. VERIFICATION, MANUAL APPROVAL/REJECTION & STATUS UPDATES
// =============================================================

export async function reviewManualPayment(input: {
  paymentId: string;
  action: 'approve' | 'reject';
  reason: string;
  trxId?: string | null;
  actor: PaymentActor;
}) {
  const isAdmin = input.actor.roles.some((r) => r === 'admin' || r === 'super_admin');
  if (!isAdmin) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Only administrators can approve or reject manual payments.');
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [payRows] = await conn.execute<RowDataPacket[]>(
        `SELECT p.*, o.status AS order_status, o.order_number, o.total AS order_total
         FROM payments p
         JOIN orders o ON p.order_id = o.id
         WHERE p.id = ? OR p.order_id = ? LIMIT 1 FOR UPDATE`,
        [input.paymentId, input.paymentId]
      );
      if (payRows.length === 0) {
        throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
      }

      const payment = payRows[0];
      const paymentId = String(payment.id);
      const orderId = String(payment.order_id);
      const prevStatus = normalizePaymentStatus(payment.status);

      if (payment.order_status === 'Cancelled') {
        throw new PaymentServiceError(400, 'CANNOT_REVIEW_CANCELLED_ORDER', 'Cannot review payment for a cancelled order.');
      }
      if (prevStatus === 'PAID' || prevStatus === 'REFUNDED' || prevStatus === 'PARTIALLY_REFUNDED') {
        throw new PaymentServiceError(400, 'PAYMENT_ALREADY_SETTLED', `Payment is already in ${prevStatus} status.`);
      }

      const orderTotal = Number(payment.order_total);
      if (Math.abs(Number(payment.amount) - orderTotal) > 0.01) {
        throw new PaymentServiceError(400, 'PAYMENT_AMOUNT_MISMATCH', 'Payment amount does not match authoritative order total.');
      }

      const nextStatus: PaymentStatus = input.action === 'approve' ? 'PAID' : 'FAILED';
      const effectiveTrxId = input.trxId?.trim() || payment.trx_id || payment.transaction_id || null;
      const reviewPayload = {
        reviewAction: input.action,
        reason: input.reason,
        reviewedBy: input.actor.userId,
        reviewedAt: new Date().toISOString(),
        trxId: effectiveTrxId,
      };

      await conn.execute(
        `UPDATE payments
         SET status = ?,
             trx_id = COALESCE(?, trx_id),
             transaction_id = COALESCE(?, transaction_id),
             verified_by = ?,
             verified_at = NOW(),
             rejection_reason = ?,
             failure_reason = ?,
             notes = ?,
             raw_response = ?
         WHERE id = ?`,
        [
          nextStatus,
          effectiveTrxId,
          effectiveTrxId,
          input.actor.userId,
          input.action === 'reject' ? input.reason : null,
          input.action === 'reject' ? input.reason : null,
          input.reason,
          JSON.stringify(reviewPayload),
          paymentId,
        ]
      );

      await conn.execute(`UPDATE orders SET payment_status = ? WHERE id = ?`, [nextStatus, orderId]);

      await recordTransactionInTx(conn, {
        paymentId,
        orderId,
        provider: String(payment.provider || payment.method),
        type: 'MANUAL_REVIEW',
        status: nextStatus,
        amount: Number(payment.amount),
        externalTrxId: effectiveTrxId,
        rawPayload: reviewPayload,
        notes: `Admin manual ${input.action}: ${input.reason}`,
        createdBy: input.actor.userId,
      });

      await recordAuditLogInTx(conn, {
        paymentId,
        orderId,
        actor: input.actor,
        action: input.action === 'approve' ? 'MANUAL_PAYMENT_APPROVED' : 'MANUAL_PAYMENT_REJECTED',
        previousStatus: prevStatus,
        newStatus: nextStatus,
        reason: input.reason,
        metadata: { trxId: effectiveTrxId },
      });

      const [updated] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
      return sanitizePaymentRecord(updated[0], true);
    });
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }
  const idx = mockRepo.payments.findIndex((p) => p.id === input.paymentId || p.order_id === input.paymentId);
  if (idx === -1) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  const prev = normalizePaymentStatus(mockRepo.payments[idx].status);
  const nextStatus: PaymentStatus = input.action === 'approve' ? 'PAID' : 'FAILED';
  mockRepo.payments[idx] = {
    ...mockRepo.payments[idx],
    status: nextStatus,
    verified_by: input.actor.userId,
    verified_at: new Date().toISOString(),
    rejection_reason: input.action === 'reject' ? input.reason : null,
    notes: input.reason,
    updated_at: new Date().toISOString(),
  };
  const ord = mockRepo.orders.find((o) => o.id === mockRepo.payments[idx].order_id);
  if (ord) ord.payment_status = nextStatus;
  return sanitizePaymentRecord(mockRepo.payments[idx], true);
}

export async function verifyPaymentAction(input: {
  lookupId: string;
  trxId?: string | null;
  notes?: string | null;
  verificationMode?: 'gateway' | 'manual';
  manualConfirmed?: boolean;
  actor: PaymentActor;
}) {
  const isAdmin = input.actor.roles.some((r) => r === 'admin' || r === 'super_admin');
  if (!isAdmin) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Only administrators may verify or settle payments.');
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [payRows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM payments WHERE id = ? OR order_id = ? LIMIT 1`,
        [input.lookupId, input.lookupId]
      );
      let payment = payRows[0];
      const orderLookup = payment ? String(payment.order_id) : input.lookupId;

      const [orderRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, order_number, payment_method, payment_status, status, total
         FROM orders WHERE id = ? OR order_number = ? LIMIT 1 FOR UPDATE`,
        [orderLookup, orderLookup]
      );
      if (orderRows.length === 0) {
        throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment or order not found.');
      }

      const order = orderRows[0];
      const orderId = String(order.id);
      if (!payment) {
        const [retryPay] = await conn.execute<RowDataPacket[]>(
          `SELECT * FROM payments WHERE order_id = ? LIMIT 1 FOR UPDATE`,
          [orderId]
        );
        payment = retryPay[0];
      }

      if (order.status === 'Cancelled') {
        throw new PaymentServiceError(400, 'CANNOT_VERIFY_CANCELLED_ORDER', 'Cannot verify payment for a cancelled order.');
      }

      const currentOrderPayStatus = normalizePaymentStatus(order.payment_status);
      if (currentOrderPayStatus === 'PAID') {
        throw new PaymentServiceError(400, 'PAYMENT_ALREADY_VERIFIED', 'Order payment is already marked as PAID.');
      }

      const orderTotal = Number(order.total);
      if (payment && Math.abs(Number(payment.amount) - orderTotal) > 0.01) {
        throw new PaymentServiceError(400, 'PAYMENT_AMOUNT_MISMATCH', 'Payment amount does not match authoritative order total.');
      }

      const methodCode = resolvePaymentMethodCode(String(payment?.method || order.payment_method || 'COD')) || 'COD';
      const provider = getPaymentProvider(methodCode);
      const effectiveTrxId =
        input.trxId?.trim() ||
        (payment?.trx_id ? String(payment.trx_id).trim() : '') ||
        (payment?.transaction_id ? String(payment.transaction_id).trim() : '') ||
        null;

      const verifyRes = await provider.verifyPayment({
        paymentId: payment?.id ? String(payment.id) : '',
        orderId,
        orderNumber: String(order.order_number),
        amount: orderTotal,
        trxId: effectiveTrxId,
        notes: input.notes,
        verificationMode: input.verificationMode,
        manualConfirmed: input.manualConfirmed,
        actor: input.actor,
      });

      if (!verifyRes.verified) {
        throw new PaymentServiceError(
          verifyRes.httpStatus || 400,
          verifyRes.errorCode || 'GATEWAY_NOT_CONNECTED',
          verifyRes.message
        );
      }

      let paymentId = payment?.id ? String(payment.id) : '';
      const prevStatus = payment ? normalizePaymentStatus(payment.status) : 'PENDING';
      if (!paymentId) {
        paymentId = `pay-${crypto.randomUUID().slice(0, 16)}`;
        await conn.execute(
          `INSERT INTO payments (id, order_id, method, status, amount, refunded_amount, currency, provider, gateway_connected, trx_id, transaction_id, raw_response, verified_by, verified_at, notes)
           VALUES (?, ?, ?, 'PAID', ?, 0.00, 'BDT', ?, ?, ?, ?, ?, ?, NOW(), ?)`,
          [
            paymentId,
            orderId,
            methodCode,
            orderTotal,
            provider.code,
            verifyRes.gatewayConnected ? 1 : 0,
            verifyRes.externalTrxId,
            verifyRes.externalTrxId,
            JSON.stringify(verifyRes.rawResponse),
            input.actor.userId,
            input.notes || verifyRes.message,
          ]
        );
      } else {
        await conn.execute(
          `UPDATE payments
           SET status = 'PAID',
               trx_id = COALESCE(?, trx_id),
               transaction_id = COALESCE(?, transaction_id),
               raw_response = ?,
               verified_by = ?,
               verified_at = NOW(),
               notes = COALESCE(?, notes)
           WHERE id = ?`,
          [
            verifyRes.externalTrxId,
            verifyRes.externalTrxId,
            JSON.stringify(verifyRes.rawResponse),
            input.actor.userId,
            input.notes || null,
            paymentId,
          ]
        );
      }

      await conn.execute(`UPDATE orders SET payment_status = 'PAID' WHERE id = ?`, [orderId]);

      await recordTransactionInTx(conn, {
        paymentId,
        orderId,
        provider: provider.code,
        type: 'VERIFICATION',
        status: 'PAID',
        amount: orderTotal,
        externalTrxId: verifyRes.externalTrxId,
        rawPayload: verifyRes.rawResponse,
        notes: input.notes || verifyRes.message,
        createdBy: input.actor.userId,
      });

      await recordAuditLogInTx(conn, {
        paymentId,
        orderId,
        actor: input.actor,
        action: 'PAYMENT_VERIFIED',
        previousStatus: prevStatus,
        newStatus: 'PAID',
        reason: input.notes || verifyRes.message,
        metadata: { method: methodCode, mode: input.verificationMode || 'gateway' },
      });

      const [fresh] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
      return sanitizePaymentRecord(fresh[0], true);
    });
  }

  if (!isMockDataEnabled()) {
    throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  }
  const pay = mockRepo.payments.find((p) => p.id === input.lookupId || p.order_id === input.lookupId);
  const ord = mockRepo.orders.find((o) => o.id === (pay?.order_id || input.lookupId) || o.order_number === input.lookupId);
  if (!ord) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment or order not found');
  const methodCode = resolvePaymentMethodCode(String(pay?.method || ord.payment_method || 'COD')) || 'COD';
  const provider = getPaymentProvider(methodCode);
  const verifyRes = await provider.verifyPayment({
    paymentId: pay?.id || '',
    orderId: ord.id,
    orderNumber: ord.order_number || ord.id,
    amount: Number(ord.total),
    trxId: input.trxId || pay?.trx_id || ord.payment_details?.trx_id,
    notes: input.notes,
    verificationMode: input.verificationMode,
    manualConfirmed: input.manualConfirmed,
    actor: input.actor,
  });
  if (!verifyRes.verified) {
    throw new PaymentServiceError(verifyRes.httpStatus || 400, verifyRes.errorCode || 'GATEWAY_NOT_CONNECTED', verifyRes.message);
  }
  ord.payment_status = 'PAID';
  if (pay) {
    pay.status = 'PAID';
    pay.verified_by = input.actor.userId;
    pay.verified_at = new Date().toISOString();
    return sanitizePaymentRecord(pay, true);
  }
  return { id: input.lookupId, order_id: ord.id, status: 'PAID', payment_status: 'PAID' };
}

export async function updatePaymentStatusAdmin(input: {
  paymentId: string;
  status: PaymentStatus;
  reason?: string | null;
  actor: PaymentActor;
}) {
  const isAdmin = input.actor.roles.some((r) => r === 'admin' || r === 'super_admin');
  if (!isAdmin) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Only administrators can update payment status.');
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM payments WHERE id = ? OR order_id = ? LIMIT 1 FOR UPDATE`,
        [input.paymentId, input.paymentId]
      );
      if (rows.length === 0) {
        throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
      }

      const payment = rows[0];
      const paymentId = String(payment.id);
      const orderId = String(payment.order_id);
      const prevStatus = normalizePaymentStatus(payment.status);

      if (input.status === 'REFUNDED' || input.status === 'PARTIALLY_REFUNDED') {
        throw new PaymentServiceError(400, 'USE_REFUND_ENDPOINT', 'Use the dedicated refund endpoint to process refunds.');
      }

      if (prevStatus !== input.status) {
        const allowed = ALLOWED_PAYMENT_TRANSITIONS[prevStatus] || [];
        if (!allowed.includes(input.status)) {
          throw new PaymentServiceError(
            400,
            'INVALID_STATUS_TRANSITION',
            `Cannot transition payment from ${prevStatus} to ${input.status}.`
          );
        }
      }

      const reason = input.reason?.trim() || null;
      await conn.execute(
        `UPDATE payments
         SET status = ?,
             failure_reason = CASE WHEN ? IN ('FAILED', 'CANCELLED') THEN COALESCE(?, failure_reason) ELSE failure_reason END,
             verified_by = CASE WHEN ? = 'PAID' THEN COALESCE(verified_by, ?) ELSE verified_by END,
             verified_at = CASE WHEN ? = 'PAID' THEN COALESCE(verified_at, NOW()) ELSE verified_at END,
             notes = COALESCE(?, notes)
         WHERE id = ?`,
        [input.status, input.status, reason, input.status, input.actor.userId, input.status, reason, paymentId]
      );

      await conn.execute(`UPDATE orders SET payment_status = ? WHERE id = ?`, [input.status, orderId]);

      await recordTransactionInTx(conn, {
        paymentId,
        orderId,
        provider: String(payment.provider || payment.method),
        type: 'STATUS_UPDATE',
        status: input.status,
        amount: Number(payment.amount),
        notes: reason || `Status updated from ${prevStatus} to ${input.status}`,
        createdBy: input.actor.userId,
      });

      await recordAuditLogInTx(conn, {
        paymentId,
        orderId,
        actor: input.actor,
        action: 'PAYMENT_STATUS_UPDATED',
        previousStatus: prevStatus,
        newStatus: input.status,
        reason,
      });

      const [fresh] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
      return sanitizePaymentRecord(fresh[0], true);
    });
  }

  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  const idx = mockRepo.payments.findIndex((p) => p.id === input.paymentId || p.order_id === input.paymentId);
  if (idx === -1) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  const prevStatus = normalizePaymentStatus(mockRepo.payments[idx].status);
  if (prevStatus !== input.status && !(ALLOWED_PAYMENT_TRANSITIONS[prevStatus] || []).includes(input.status)) {
    throw new PaymentServiceError(400, 'INVALID_STATUS_TRANSITION', `Cannot transition from ${prevStatus} to ${input.status}.`);
  }
  mockRepo.payments[idx].status = input.status;
  const ord = mockRepo.orders.find((o) => o.id === mockRepo.payments[idx].order_id);
  if (ord) ord.payment_status = input.status;
  return sanitizePaymentRecord(mockRepo.payments[idx], true);
}

// =============================================================
// 5. REFUND PROCESSING (Full & Partial)
// =============================================================

export async function processRefund(input: {
  paymentId: string;
  amount: number;
  reason: string;
  refundReference?: string | null;
  actor: PaymentActor;
}) {
  const isAdmin = input.actor.roles.some((r) => r === 'admin' || r === 'super_admin');
  if (!isAdmin) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Only administrators can process refunds.');
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new PaymentServiceError(400, 'INVALID_REFUND_AMOUNT', 'Refund amount must be greater than zero.');
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM payments WHERE id = ? OR order_id = ? LIMIT 1 FOR UPDATE`,
        [input.paymentId, input.paymentId]
      );
      if (rows.length === 0) {
        throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
      }

      const payment = rows[0];
      const paymentId = String(payment.id);
      const orderId = String(payment.order_id);
      const currentStatus = normalizePaymentStatus(payment.status);

      if (currentStatus !== 'PAID' && currentStatus !== 'PARTIALLY_REFUNDED') {
        throw new PaymentServiceError(
          400,
          'PAYMENT_NOT_REFUNDABLE',
          `Only PAID or PARTIALLY_REFUNDED payments can be refunded (current: ${currentStatus}).`
        );
      }

      const originalAmount = Number(payment.amount);
      const alreadyRefunded = Number(payment.refunded_amount || 0);
      const remainingRefundable = Number((originalAmount - alreadyRefunded).toFixed(2));
      const requestedRefund = Number(input.amount.toFixed(2));

      if (requestedRefund > remainingRefundable + 0.001) {
        throw new PaymentServiceError(
          400,
          'REFUND_EXCEEDS_PAID_AMOUNT',
          `Refund amount (৳${requestedRefund}) exceeds remaining refundable balance (৳${remainingRefundable}).`
        );
      }

      const methodCode = resolvePaymentMethodCode(String(payment.method)) || 'COD';
      const provider = getPaymentProvider(methodCode);
      const providerRes = await provider.refundPayment({
        paymentId,
        orderId,
        amount: requestedRefund,
        alreadyRefunded,
        originalAmount,
        reason: input.reason,
        refundReference: input.refundReference,
        actor: input.actor,
      });

      const newRefundedAmount = Number((alreadyRefunded + requestedRefund).toFixed(2));
      const refundId = `prf-${crypto.randomUUID().slice(0, 16)}`;

      await conn.execute(
        `INSERT INTO payment_refunds (id, payment_id, order_id, amount, currency, reason, status, refund_reference, processed_by, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          refundId,
          paymentId,
          orderId,
          requestedRefund,
          payment.currency || 'BDT',
          input.reason,
          providerRes.refundStatus,
          providerRes.refundReference,
          input.actor.userId,
        ]
      );

      await conn.execute(
        `UPDATE payments SET refunded_amount = ?, status = ? WHERE id = ?`,
        [newRefundedAmount, providerRes.nextPaymentStatus, paymentId]
      );

      await conn.execute(`UPDATE orders SET payment_status = ? WHERE id = ?`, [providerRes.nextPaymentStatus, orderId]);

      await recordTransactionInTx(conn, {
        paymentId,
        orderId,
        provider: provider.code,
        type: 'REFUND',
        status: providerRes.nextPaymentStatus,
        amount: requestedRefund,
        externalTrxId: providerRes.refundReference,
        rawPayload: providerRes.rawResponse,
        notes: `Refund processed: ${input.reason}`,
        createdBy: input.actor.userId,
      });

      await recordAuditLogInTx(conn, {
        paymentId,
        orderId,
        actor: input.actor,
        action: providerRes.nextPaymentStatus === 'REFUNDED' ? 'FULL_REFUND_PROCESSED' : 'PARTIAL_REFUND_PROCESSED',
        previousStatus: currentStatus,
        newStatus: providerRes.nextPaymentStatus,
        reason: input.reason,
        metadata: {
          refundId,
          amount: requestedRefund,
          totalRefunded: newRefundedAmount,
          refundReference: providerRes.refundReference,
        },
      });

      const [freshPayment] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
      const [refundRows] = await conn.execute<RowDataPacket[]>(`SELECT * FROM payment_refunds WHERE id = ? LIMIT 1`, [refundId]);
      return {
        payment: sanitizePaymentRecord(freshPayment[0], true),
        refund: refundRows[0],
      };
    });
  }

  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  const idx = mockRepo.payments.findIndex((p) => p.id === input.paymentId || p.order_id === input.paymentId);
  if (idx === -1) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  const p = mockRepo.payments[idx];
  const currentStatus = normalizePaymentStatus(p.status);
  if (currentStatus !== 'PAID' && currentStatus !== 'PARTIALLY_REFUNDED') {
    throw new PaymentServiceError(400, 'PAYMENT_NOT_REFUNDABLE', 'Payment cannot be refunded.');
  }
  const remaining = Number(p.amount) - Number(p.refunded_amount || 0);
  if (input.amount > remaining + 0.001) {
    throw new PaymentServiceError(400, 'REFUND_EXCEEDS_PAID_AMOUNT', 'Refund exceeds remaining paid amount.');
  }
  const nextRefunded = Number((Number(p.refunded_amount || 0) + input.amount).toFixed(2));
  const nextStatus = Math.abs(nextRefunded - Number(p.amount)) < 0.01 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  p.refunded_amount = nextRefunded;
  p.status = nextStatus;
  const ord = mockRepo.orders.find((o) => o.id === p.order_id);
  if (ord) ord.payment_status = nextStatus;
  const refundRecord = {
    id: `prf-${crypto.randomUUID().slice(0, 12)}`,
    payment_id: p.id,
    order_id: p.order_id,
    amount: input.amount,
    reason: input.reason,
    status: 'PROCESSED',
    created_at: new Date().toISOString(),
  };
  mockRepo.paymentRefunds.unshift(refundRecord);
  return { payment: sanitizePaymentRecord(p, true), refund: refundRecord };
}

// =============================================================
// 6. WEBHOOK / CALLBACK HANDLER (With Replay Protection)
// =============================================================

export async function handlePaymentWebhook(input: {
  providerRaw: string;
  headers: Record<string, string | string[] | undefined>;
  rawBody?: string;
  payload: Record<string, any>;
  ipAddress?: string | null;
}) {
  const methodCode = resolvePaymentMethodCode(input.providerRaw);
  if (!methodCode) {
    throw new PaymentServiceError(400, 'UNSUPPORTED_WEBHOOK_PROVIDER', `Unsupported payment provider "${input.providerRaw}".`);
  }

  const provider = getPaymentProvider(methodCode);
  const rawEventId =
    String(
      input.payload?.event_id ||
      input.payload?.eventId ||
      input.payload?.tran_id ||
      input.payload?.paymentID ||
      input.headers['x-webhook-id'] ||
      ''
    ).trim();

  if (!rawEventId) {
    throw new PaymentServiceError(400, 'MISSING_WEBHOOK_EVENT_ID', 'Webhook payload must include a unique event_id or transaction identifier.');
  }

  if (await isDbLive()) {
    return await withTransaction(async (conn) => {
      // Idempotency / replay protection check
      const [existingHooks] = await conn.execute<RowDataPacket[]>(
        `SELECT id, status FROM payment_webhooks WHERE provider = ? AND event_id = ? LIMIT 1 FOR UPDATE`,
        [provider.code, rawEventId]
      );

      if (existingHooks.length > 0) {
        await recordAuditLogInTx(conn, {
          actor: { userId: null, roles: ['webhook'], ipAddress: input.ipAddress },
          action: 'WEBHOOK_REPLAY_IGNORED',
          reason: `Duplicate webhook event ${rawEventId} ignored safely`,
          metadata: { provider: provider.code, eventId: rawEventId },
        });
        return {
          duplicate: true,
          accepted: false,
          status: 'IGNORED_DUPLICATE',
          message: 'Duplicate webhook event already received; safely ignored.',
        };
      }

      const hookResult = await provider.handleWebhook({
        provider: provider.code,
        eventId: rawEventId,
        headers: input.headers,
        rawBody: input.rawBody,
        payload: input.payload,
      });

      const hookId = `whk-${crypto.randomUUID().slice(0, 16)}`;
      await conn.execute(
        `INSERT INTO payment_webhooks (id, provider, event_id, payment_id, order_id, signature_valid, status, payload_json, error_message, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          hookId,
          provider.code,
          rawEventId,
          hookResult.targetPaymentId || null,
          hookResult.targetOrderId || null,
          hookResult.signatureValid ? 1 : 0,
          hookResult.status,
          JSON.stringify(stripSensitiveDeep(input.payload)),
          hookResult.accepted ? null : hookResult.message,
        ]
      );

      await recordAuditLogInTx(conn, {
        paymentId: hookResult.targetPaymentId || null,
        orderId: hookResult.targetOrderId || null,
        actor: { userId: null, roles: ['webhook'], ipAddress: input.ipAddress },
        action: 'WEBHOOK_RECEIVED',
        reason: hookResult.message,
        metadata: {
          provider: provider.code,
          eventId: rawEventId,
          webhookStatus: hookResult.status,
          gatewayConnected: hookResult.gatewayConnected,
        },
      });

      return {
        duplicate: false,
        accepted: hookResult.accepted,
        gatewayConnected: hookResult.gatewayConnected,
        status: hookResult.status,
        message: hookResult.message,
      };
    });
  }

  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  const dup = mockRepo.paymentWebhooks.find((w) => w.provider === provider.code && w.event_id === rawEventId);
  if (dup) {
    return {
      duplicate: true,
      accepted: false,
      status: 'IGNORED_DUPLICATE',
      message: 'Duplicate webhook event ignored.',
    };
  }
  const hookResult = await provider.handleWebhook({
    provider: provider.code,
    eventId: rawEventId,
    headers: input.headers,
    payload: input.payload,
  });
  mockRepo.paymentWebhooks.unshift({
    id: `whk-${crypto.randomUUID().slice(0, 12)}`,
    provider: provider.code,
    event_id: rawEventId,
    status: hookResult.status,
    created_at: new Date().toISOString(),
  });
  return {
    duplicate: false,
    accepted: hookResult.accepted,
    gatewayConnected: hookResult.gatewayConnected,
    status: hookResult.status,
    message: hookResult.message,
  };
}

// =============================================================
// 7. QUERIES: CUSTOMER PAYMENTS, ADMIN LIST + KPIS, DETAILS, AUDIT LOGS
// =============================================================

export async function getCustomerPayments(userId: string, page = 1, limit = 20) {
  const pageNum = Math.max(1, page);
  const limitNum = Math.max(1, Math.min(100, limit));
  const offset = (pageNum - 1) * limitNum;

  if (await isDbLive()) {
    const countRows = await dbQuery<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM payments p JOIN orders o ON p.order_id = o.id WHERE o.user_id = ?`,
      [userId]
    );
    const total = Number(countRows[0]?.total || 0);

    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT p.id, p.order_id, p.method, p.status, p.amount, p.refunded_amount, p.currency, p.provider, p.gateway_connected,
              p.sender_number, p.bank_name, p.sender_account, p.trx_id, p.transaction_id,
              p.verified_by, p.verified_at, p.rejection_reason, p.failure_reason, p.notes,
              p.proof_filename, p.proof_mime, p.proof_size, p.proof_uploaded_at, p.created_at, p.updated_at,
              o.order_number, o.status AS order_status, o.total AS order_total, o.user_id AS order_user_id
       FROM payments p
       JOIN orders o ON p.order_id = o.id
       WHERE o.user_id = ?
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`,
      [userId, limitNum, offset]
    );

    return {
      items: rows.map((r) => sanitizePaymentRecord(r, false)),
      meta: { page: pageNum, limit: limitNum, total, totalPages: Math.max(1, Math.ceil(total / limitNum)) },
    };
  }

  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  const mine = mockRepo.payments
    .filter((p) => {
      const ord = mockRepo.orders.find((o) => o.id === p.order_id);
      return ord?.user_id === userId;
    })
    .map((p) => sanitizePaymentRecord(p, false));
  return {
    items: mine.slice(offset, offset + limitNum),
    meta: { page: pageNum, limit: limitNum, total: mine.length, totalPages: Math.max(1, Math.ceil(mine.length / limitNum)) },
  };
}

export async function getPaymentByIdForActor(id: string, actor: PaymentActor) {
  if (!actor.userId) {
    throw new PaymentServiceError(401, 'UNAUTHORIZED', 'Authentication is required to view payment details.');
  }
  const isAdmin = actor.roles.some((r) => r === 'admin' || r === 'super_admin');

  if (await isDbLive()) {
    const rows = await dbQuery<RowDataPacket[]>(
      `SELECT p.id, p.order_id, p.method, p.status, p.amount, p.refunded_amount, p.currency, p.provider, p.gateway_connected,
              p.sender_number, p.bank_name, p.sender_account, p.trx_id, p.transaction_id, p.idempotency_key,
              p.verified_by, p.verified_at, p.rejection_reason, p.failure_reason, p.raw_response, p.notes,
              p.proof_filename, p.proof_mime, p.proof_size, p.proof_uploaded_at, p.created_at, p.updated_at,
              o.order_number, o.status AS order_status, o.total AS order_total, o.user_id AS order_user_id,
              o.shipping_name, o.shipping_email, o.shipping_phone
       FROM payments p
       JOIN orders o ON p.order_id = o.id
       WHERE p.id = ? OR p.order_id = ? LIMIT 1`,
      [id, id]
    );
    if (rows.length === 0) {
      throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
    }

    const paymentRow = rows[0];
    if (!isAdmin && paymentRow.order_user_id !== actor.userId) {
      throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to view this payment.');
    }

    const paymentId = String(paymentRow.id);
    const [transactions, refunds, auditLogs] = await Promise.all([
      dbQuery<RowDataPacket[]>(
        `SELECT id, payment_id, order_id, provider, type, status, amount, currency, external_trx_id, notes, created_by, created_at
         FROM payment_transactions WHERE payment_id = ? ORDER BY created_at DESC`,
        [paymentId]
      ),
      dbQuery<RowDataPacket[]>(
        `SELECT * FROM payment_refunds WHERE payment_id = ? ORDER BY created_at DESC`,
        [paymentId]
      ),
      isAdmin
        ? dbQuery<RowDataPacket[]>(
            `SELECT * FROM payment_audit_logs WHERE payment_id = ? ORDER BY created_at DESC`,
            [paymentId]
          )
        : Promise.resolve([]),
    ]);

    return {
      payment: sanitizePaymentRecord(paymentRow, isAdmin),
      transactions,
      refunds,
      auditLogs: isAdmin ? auditLogs : [],
    };
  }

  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  const p = mockRepo.payments.find((item) => item.id === id || item.order_id === id);
  if (!p) throw new PaymentServiceError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  const ord = mockRepo.orders.find((o) => o.id === p.order_id);
  if (!isAdmin && ord?.user_id !== actor.userId) {
    throw new PaymentServiceError(403, 'FORBIDDEN', 'Unauthorized to view this payment.');
  }
  return {
    payment: sanitizePaymentRecord(p, isAdmin),
    transactions: mockRepo.paymentTransactions.filter((t) => t.payment_id === p.id),
    refunds: mockRepo.paymentRefunds.filter((r) => r.payment_id === p.id),
    auditLogs: isAdmin ? mockRepo.paymentAuditLogs.filter((l) => l.payment_id === p.id) : [],
  };
}

export async function getAdminPaymentsAndKpis(filters: AdminPaymentFilters = {}) {
  const pageNum = Math.max(1, filters.page || 1);
  const limitNum = Math.max(1, Math.min(100, filters.limit || 25));
  const offset = (pageNum - 1) * limitNum;

  if (await isDbLive()) {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.status && filters.status !== 'ALL') {
      conditions.push(`p.status = ?`);
      params.push(normalizePaymentStatus(filters.status));
    }
    if (filters.method && filters.method !== 'ALL') {
      const mCode = resolvePaymentMethodCode(filters.method);
      if (mCode) {
        conditions.push(`p.method = ?`);
        params.push(mCode);
      }
    }
    const q = (filters.trxId || filters.search || '').trim();
    if (q) {
      const like = `%${q}%`;
      conditions.push(`(p.trx_id LIKE ? OR p.transaction_id LIKE ? OR p.id LIKE ? OR o.order_number LIKE ? OR o.shipping_phone LIKE ? OR o.shipping_name LIKE ?)`);
      params.push(like, like, like, like, like, like);
    }
    if (filters.dateFrom) {
      conditions.push(`p.created_at >= ?`);
      params.push(`${filters.dateFrom.slice(0, 10)} 00:00:00`);
    }
    if (filters.dateTo) {
      conditions.push(`p.created_at <= ?`);
      params.push(`${filters.dateTo.slice(0, 10)} 23:59:59`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [kpiRows, countRows, listRows] = await Promise.all([
      dbQuery<RowDataPacket[]>(
        `SELECT
          COUNT(*) AS total_count,
          COALESCE(SUM(amount), 0) AS total_volume,
          SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) AS paid_count,
          COALESCE(SUM(CASE WHEN status IN ('PAID', 'PARTIALLY_REFUNDED') THEN (amount - refunded_amount) ELSE 0 END), 0) AS net_paid_volume,
          SUM(CASE WHEN status IN ('PENDING', 'PROCESSING') THEN 1 ELSE 0 END) AS pending_count,
          COALESCE(SUM(CASE WHEN status IN ('PENDING', 'PROCESSING') THEN amount ELSE 0 END), 0) AS pending_volume,
          SUM(CASE WHEN status IN ('FAILED', 'CANCELLED') THEN 1 ELSE 0 END) AS failed_count,
          SUM(CASE WHEN status IN ('REFUNDED', 'PARTIALLY_REFUNDED') OR refunded_amount > 0 THEN 1 ELSE 0 END) AS refunded_count,
          COALESCE(SUM(refunded_amount), 0) AS refunded_volume
         FROM payments`
      ),
      dbQuery<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM payments p JOIN orders o ON p.order_id = o.id ${whereClause}`,
        params
      ),
      dbQuery<RowDataPacket[]>(
        `SELECT p.id, p.order_id, p.method, p.status, p.amount, p.refunded_amount, p.currency, p.provider, p.gateway_connected,
                p.sender_number, p.bank_name, p.sender_account, p.trx_id, p.transaction_id, p.idempotency_key,
                p.verified_by, p.verified_at, p.rejection_reason, p.failure_reason, p.notes,
                p.proof_filename, p.proof_mime, p.proof_size, p.proof_uploaded_at, p.created_at, p.updated_at,
                o.order_number, o.status AS order_status, o.total AS order_total, o.user_id AS order_user_id,
                o.shipping_name, o.shipping_email, o.shipping_phone
         FROM payments p
         JOIN orders o ON p.order_id = o.id
         ${whereClause}
         ORDER BY p.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limitNum, offset]
      ),
    ]);

    const kpi = (kpiRows[0] || {}) as Record<string, any>;
    const total = Number(countRows[0]?.total || 0);

    return {
      kpis: {
        totalPayments: Number(kpi.total_count || 0),
        totalVolume: Number(kpi.total_volume || 0),
        paidPayments: Number(kpi.paid_count || 0),
        netPaidVolume: Number(kpi.net_paid_volume || 0),
        pendingPayments: Number(kpi.pending_count || 0),
        pendingVolume: Number(kpi.pending_volume || 0),
        failedPayments: Number(kpi.failed_count || 0),
        refundedCount: Number(kpi.refunded_count || 0),
        refundedVolume: Number(kpi.refunded_volume || 0),
      },
      items: listRows.map((r) => sanitizePaymentRecord(r, true)),
      meta: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    };
  }

  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');

  const all = mockRepo.payments.map((p) => {
    const ord = mockRepo.orders.find((o) => o.id === p.order_id) || {};
    return sanitizePaymentRecord({ ...p, order_number: ord.order_number, shipping_name: ord.shipping_name, shipping_phone: ord.shipping_phone }, true)!;
  });

  const filtered = all.filter((p) => {
    if (filters.status && filters.status !== 'ALL' && p.status !== normalizePaymentStatus(filters.status)) return false;
    if (filters.method && filters.method !== 'ALL' && p.method !== filters.method) return false;
    const q = (filters.trxId || filters.search || '').trim().toLowerCase();
    if (q) {
      const hay = `${p.id} ${p.trx_id || ''} ${p.order_number || ''} ${p.customer_name || ''} ${p.customer_phone || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const paidItems = all.filter((p) => p.status === 'PAID');
  const pendingItems = all.filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING');
  const failedItems = all.filter((p) => p.status === 'FAILED' || p.status === 'CANCELLED');
  const refundItems = all.filter((p) => p.refunded_amount > 0);

  return {
    kpis: {
      totalPayments: all.length,
      totalVolume: all.reduce((s, p) => s + p.amount, 0),
      paidPayments: paidItems.length,
      netPaidVolume: all.reduce((s, p) => s + (['PAID', 'PARTIALLY_REFUNDED'].includes(p.status) ? p.amount - p.refunded_amount : 0), 0),
      pendingPayments: pendingItems.length,
      pendingVolume: pendingItems.reduce((s, p) => s + p.amount, 0),
      failedPayments: failedItems.length,
      refundedCount: refundItems.length,
      refundedVolume: all.reduce((s, p) => s + p.refunded_amount, 0),
    },
    items: filtered.slice(offset, offset + limitNum),
    meta: {
      page: pageNum,
      limit: limitNum,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / limitNum)),
    },
  };
}

export async function getPaymentAuditLogs(limit = 50, paymentId?: string) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  if (await isDbLive()) {
    const where = paymentId ? `WHERE pal.payment_id = ?` : '';
    const params = paymentId ? [paymentId, safeLimit] : [safeLimit];
    return await dbQuery<RowDataPacket[]>(
      `SELECT pal.*, u.name AS actor_name, u.email AS actor_email, o.order_number
       FROM payment_audit_logs pal
       LEFT JOIN users u ON pal.actor_id = u.id
       LEFT JOIN orders o ON pal.order_id = o.id
       ${where}
       ORDER BY pal.created_at DESC
       LIMIT ?`,
      params
    );
  }
  if (!isMockDataEnabled()) throw new PaymentServiceError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
  return mockRepo.paymentAuditLogs.filter((l) => !paymentId || l.payment_id === paymentId).slice(0, safeLimit);
}
