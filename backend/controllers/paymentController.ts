import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import {
  createPaymentSchema,
  manualProofFieldsSchema,
  manualReviewSchema,
  refundPaymentSchema,
  updatePaymentMethodSchema,
  updatePaymentStatusSchema,
  verifyPaymentSchema,
} from '../validators/domainValidators.ts';
import {
  PaymentServiceError,
  createStandalonePayment,
  getAdminPaymentsAndKpis,
  getCustomerPayments,
  getPaymentAuditLogs,
  getPaymentByIdForActor,
  getPrivatePaymentProof,
  handlePaymentWebhook,
  listPaymentMethods,
  reviewManualPayment,
  processRefund,
  submitManualProof,
  updatePaymentMethodSettings,
  updatePaymentStatusAdmin,
  verifyPaymentAction,
} from '../payments/paymentService.ts';
import { PaymentActor } from '../payments/types.ts';
import { handleControllerError, sendDbUnavailable } from '../utils/controllerError.ts';

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROOF_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_PROOF_EXT = /\.(jpe?g|png|webp|pdf)$/i;

const proofUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PROOF_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const mimeOk = ALLOWED_PROOF_MIMES.has(file.mimetype.toLowerCase());
    const extOk = ALLOWED_PROOF_EXT.test(file.originalname || '');
    if (!mimeOk || !extOk) {
      return cb(new Error('Only JPG, PNG, WebP images or PDF receipts up to 5 MB are allowed.'));
    }
    cb(null, true);
  },
});

export function uploadProofMiddleware(req: Request, res: Response, next: NextFunction) {
  proofUpload.single('file')(req, res, (err: any) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          error: { code: 'FILE_TOO_LARGE', message: 'Payment proof must not exceed 5 MB.' },
        });
      }
      return res.status(400).json({
        success: false,
        error: { code: 'UPLOAD_ERROR', message: err.message },
      });
    }
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_FILE_TYPE', message: err.message || 'Invalid proof file.' },
    });
  });
}

function actorFromRequest(req: Request): PaymentActor {
  return {
    userId: req.user?.userId || null,
    email: req.user?.email || null,
    roles: req.user?.roles || [],
    ipAddress: req.ip || null,
  };
}

function handlePaymentError(res: Response, error: unknown, fallbackCode: string, context: string) {
  if (error instanceof PaymentServiceError) {
    if (error.status === 503 && error.code === 'SERVICE_UNAVAILABLE') {
      return sendDbUnavailable(res);
    }
    return res.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }
  return handleControllerError(res, error, fallbackCode, context);
}

// =============================================================
// PUBLIC / CUSTOMER ENDPOINTS
// =============================================================

export async function getPublicPaymentMethods(_req: Request, res: Response) {
  try {
    const methods = await listPaymentMethods(false);
    return res.json({ success: true, data: methods });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_METHODS_ERROR', 'Payment:getPublicPaymentMethods');
  }
}

export async function createPayment(req: Request, res: Response) {
  try {
    const parsed = createPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid payment payload.' },
      });
    }
    const headerIdem = req.headers['idempotency-key'];
    const idempotencyKey =
      parsed.data.idempotency_key ||
      (typeof headerIdem === 'string' && headerIdem.trim() ? headerIdem.trim() : null);

    const result = await createStandalonePayment(
      {
        orderId: parsed.data.order_id,
        method: parsed.data.method,
        requestedAmount: parsed.data.amount ?? null,
        senderNumber: parsed.data.sender_number || null,
        bankName: parsed.data.bank_name || null,
        senderAccount: parsed.data.sender_account || null,
        trxId: parsed.data.trx_id || parsed.data.transaction_id || null,
        idempotencyKey,
      },
      actorFromRequest(req)
    );

    return res.status(result.idempotentReplay ? 200 : 201).json({
      success: true,
      data: result.payment,
      meta: { idempotentReplay: result.idempotentReplay },
    });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_CREATE_ERROR', 'Payment:createPayment');
  }
}

export async function getMyPayments(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
    }
    const page = Number(req.query.page || 1) || 1;
    const limit = Number(req.query.limit || 20) || 20;
    const data = await getCustomerPayments(userId, page, limit);
    return res.json({ success: true, data: data.items, meta: data.meta });
  } catch (error) {
    return handlePaymentError(res, error, 'MY_PAYMENTS_ERROR', 'Payment:getMyPayments');
  }
}

export async function getPaymentDetails(req: Request, res: Response) {
  try {
    const data = await getPaymentByIdForActor(String(req.params.id || ''), actorFromRequest(req));
    return res.json({ success: true, data });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_DETAIL_ERROR', 'Payment:getPaymentDetails');
  }
}

export async function uploadPaymentProof(req: Request, res: Response) {
  try {
    const parsed = manualProofFieldsSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid proof details.' },
      });
    }

    const headerToken = req.headers['x-proof-upload-token'];
    const guestUploadToken =
      (typeof headerToken === 'string' && headerToken.trim()) ||
      (typeof req.body?.proof_upload_token === 'string' && req.body.proof_upload_token.trim()) ||
      null;

    const clearCartRaw = parsed.data.clear_cart;
    const clearUserCart = clearCartRaw === true || clearCartRaw === 'true' || clearCartRaw === '1';

    const updated = await submitManualProof({
      paymentId: String(req.params.id || ''),
      senderNumber: parsed.data.sender_number || null,
      bankName: parsed.data.bank_name || null,
      senderAccount: parsed.data.sender_account || null,
      trxId: parsed.data.trx_id || parsed.data.transaction_id || null,
      notes: parsed.data.notes || null,
      clearUserCart,
      proofFile: req.file
        ? {
            buffer: req.file.buffer,
            mimetype: req.file.mimetype,
            originalname: req.file.originalname,
            size: req.file.size,
          }
        : null,
      guestUploadToken,
      actor: actorFromRequest(req),
    });

    return res.json({ success: true, data: updated });
  } catch (error) {
    return handlePaymentError(res, error, 'PROOF_UPLOAD_ERROR', 'Payment:uploadPaymentProof');
  }
}

export async function downloadPaymentProof(req: Request, res: Response) {
  try {
    const proof = await getPrivatePaymentProof(String(req.params.id || ''), actorFromRequest(req));
    const safeName = proof.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', proof.mime);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    return res.send(proof.buffer);
  } catch (error) {
    return handlePaymentError(res, error, 'PROOF_FETCH_ERROR', 'Payment:downloadPaymentProof');
  }
}

// =============================================================
// WEBHOOK ENDPOINT
// =============================================================

export async function receivePaymentWebhook(req: Request, res: Response) {
  try {
    const rawBody = (req as any).rawBody
      ? Buffer.isBuffer((req as any).rawBody)
        ? (req as any).rawBody.toString('utf8')
        : String((req as any).rawBody)
      : undefined;

    const result = await handlePaymentWebhook({
      providerRaw: String(req.params.provider || ''),
      headers: req.headers,
      rawBody,
      payload: req.body && typeof req.body === 'object' ? req.body : {},
      ipAddress: req.ip || null,
    });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return handlePaymentError(res, error, 'WEBHOOK_ERROR', 'Payment:receivePaymentWebhook');
  }
}

// =============================================================
// ADMIN PAYMENT MANAGEMENT ENDPOINTS
// =============================================================

export async function listAdminPayments(req: Request, res: Response) {
  try {
    const result = await getAdminPaymentsAndKpis({
      page: Number(req.query.page || 1) || 1,
      limit: Number(req.query.limit || 25) || 25,
      status: req.query.status ? String(req.query.status) : undefined,
      method: req.query.method ? String(req.query.method) : undefined,
      trxId: req.query.trx_id ? String(req.query.trx_id) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
      dateFrom: req.query.date_from ? String(req.query.date_from) : undefined,
      dateTo: req.query.date_to ? String(req.query.date_to) : undefined,
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    return handlePaymentError(res, error, 'ADMIN_PAYMENTS_LIST_ERROR', 'Payment:listAdminPayments');
  }
}

export async function getAdminPaymentMethods(_req: Request, res: Response) {
  try {
    const methods = await listPaymentMethods(true);
    return res.json({ success: true, data: methods });
  } catch (error) {
    return handlePaymentError(res, error, 'ADMIN_PAYMENT_METHODS_ERROR', 'Payment:getAdminPaymentMethods');
  }
}

export async function updateAdminPaymentMethod(req: Request, res: Response) {
  try {
    const parsed = updatePaymentMethodSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid method update payload.' },
      });
    }
    const updated = await updatePaymentMethodSettings(String(req.params.code || ''), parsed.data, actorFromRequest(req));
    return res.json({ success: true, data: updated });
  } catch (error) {
    return handlePaymentError(res, error, 'ADMIN_PAYMENT_METHOD_UPDATE_ERROR', 'Payment:updateAdminPaymentMethod');
  }
}

export async function reviewPayment(req: Request, res: Response) {
  try {
    const parsed = manualReviewSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid manual review payload.' },
      });
    }
    const updated = await reviewManualPayment({
      paymentId: String(req.params.id || ''),
      action: parsed.data.action,
      reason: parsed.data.reason,
      trxId: parsed.data.trx_id || null,
      actor: actorFromRequest(req),
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_REVIEW_ERROR', 'Payment:reviewPayment');
  }
}

export async function verifyPaymentEndpoint(req: Request, res: Response) {
  try {
    const parsed = verifyPaymentSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid verification payload.' },
      });
    }
    const lookupId = req.params.id || parsed.data.order_id;
    if (!lookupId) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Payment or order ID is required.' },
      });
    }
    const verified = await verifyPaymentAction({
      lookupId,
      trxId: parsed.data.trx_id || parsed.data.transaction_id || null,
      notes: parsed.data.notes || null,
      verificationMode: parsed.data.verification_mode,
      manualConfirmed: parsed.data.manual_confirmed,
      actor: actorFromRequest(req),
    });
    return res.json({
      success: true,
      data: {
        ...(verified || {}),
        payment_status: (verified as any)?.status || 'PAID',
      },
    });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_VERIFY_ERROR', 'Payment:verifyPaymentEndpoint');
  }
}

export async function refundPaymentEndpoint(req: Request, res: Response) {
  try {
    const parsed = refundPaymentSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid refund payload.' },
      });
    }
    const result = await processRefund({
      paymentId: String(req.params.id || ''),
      amount: parsed.data.amount,
      reason: parsed.data.reason,
      refundReference: parsed.data.refund_reference || null,
      actor: actorFromRequest(req),
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_REFUND_ERROR', 'Payment:refundPaymentEndpoint');
  }
}

export async function updatePaymentStatusEndpoint(req: Request, res: Response) {
  try {
    const parsed = updatePaymentStatusSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid payment status payload.' },
      });
    }
    const updated = await updatePaymentStatusAdmin({
      paymentId: String(req.params.id || ''),
      status: parsed.data.status,
      reason: parsed.data.reason || null,
      actor: actorFromRequest(req),
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_STATUS_UPDATE_ERROR', 'Payment:updatePaymentStatusEndpoint');
  }
}

export async function listPaymentAuditLogs(req: Request, res: Response) {
  try {
    const limit = Number(req.query.limit || 50) || 50;
    const paymentId = req.query.payment_id ? String(req.query.payment_id) : undefined;
    const logs = await getPaymentAuditLogs(limit, paymentId);
    return res.json({ success: true, data: logs });
  } catch (error) {
    return handlePaymentError(res, error, 'PAYMENT_AUDIT_LOGS_ERROR', 'Payment:listPaymentAuditLogs');
  }
}
