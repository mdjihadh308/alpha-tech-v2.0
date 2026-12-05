import type { Response } from 'express';
import { isDbConnectionError, testDbConnection } from '../config/db.ts';
import { isMockDataEnabled } from '../config/env.ts';

export async function isDbLive(): Promise<boolean> {
  const status = await testDbConnection();
  return status.ok;
}

export async function ensureDbAvailable(res: Response): Promise<boolean> {
  if (isMockDataEnabled()) {
    return true;
  }
  const health = await testDbConnection();
  if (!health.ok) {
    sendDbUnavailable(res);
    return false;
  }
  return true;
}

export function sendDbUnavailable(res: Response): void {
  res.status(503).json({
    success: false,
    message: 'Database unavailable',
    error: {
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database unavailable',
    },
  });
}

export function sanitizeInternalMessage(error: unknown, fallback = 'Internal server error'): string {
  if (process.env.NODE_ENV === 'production') {
    return fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

export function handleControllerError(
  res: Response,
  error: unknown,
  code: string,
  context: string
): void {
  console.error(`[${context}] Error:`, error);
  if (isDbConnectionError(error)) {
    sendDbUnavailable(res);
    return;
  }
  const errObj = error as { code?: unknown; status?: unknown; message?: unknown } | null;
  if (errObj?.code === 'IMAGE_LOCK_TIMEOUT') {
    const msg =
      typeof errObj.message === 'string' && errObj.message
        ? errObj.message
        : 'Image asset is busy with another concurrent operation. Please retry.';
    res.status(409).json({
      success: false,
      message: msg,
      error: {
        code: 'IMAGE_LOCK_TIMEOUT',
        message: msg,
      },
    });
    return;
  }
  if (errObj?.code === 'ORPHAN_SCAN_UNAVAILABLE') {
    const msg =
      typeof errObj.message === 'string' && errObj.message
        ? errObj.message
        : 'Storage orphan scan unavailable because database verification failed.';
    res.status(503).json({
      success: false,
      message: msg,
      error: {
        code: 'ORPHAN_SCAN_UNAVAILABLE',
        message: msg,
      },
    });
    return;
  }
  const message = sanitizeInternalMessage(error, 'Internal server error');
  res.status(500).json({
    success: false,
    message,
    error: {
      code,
      message,
    },
  });
}
