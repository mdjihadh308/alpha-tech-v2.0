import fs from 'node:fs';
import path from 'node:path';
import mysql, {
  Pool,
  PoolConnection,
  PoolOptions,
  ResultSetHeader,
  RowDataPacket,
} from 'mysql2/promise';
import { requireDbConfig } from './env.ts';

let pool: Pool | null = null;

function resolveSslCa(sslCa?: string): string | undefined {
  if (!sslCa) return undefined;
  const trimmed = sslCa.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  const resolvedPath = path.resolve(trimmed);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`DB_SSL_CA certificate file not found at configured path: ${trimmed}`);
  }
  return fs.readFileSync(resolvedPath, 'utf8');
}

/**
 * Returns the singleton mysql2/promise connection pool using environment variables.
 * Throws cleanly if required DB_* variables are not configured.
 */
export function getDbPool(): Pool {
  if (pool) return pool;

  const cfg = requireDbConfig();
  const options: PoolOptions = {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    connectionLimit: cfg.connectionLimit,
    connectTimeout: cfg.connectTimeoutMs,
    waitForConnections: true,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: 'utf8mb4',
    decimalNumbers: true,
    timezone: 'Z',
  };

  if (cfg.ssl) {
    const ca = resolveSslCa(cfg.sslCa);
    options.ssl = {
      rejectUnauthorized: cfg.sslRejectUnauthorized,
      ...(ca ? { ca } : {}),
    };
  }

  pool = mysql.createPool(options);
  return pool;
}

export type DbParam = string | number | boolean | Date | Buffer | null;

/**
 * Executes a parameterized SELECT query against the MySQL pool.
 */
export async function dbQuery<T extends RowDataPacket[] = RowDataPacket[]>(
  sql: string,
  params: DbParam[] = []
): Promise<T> {
  const activePool = getDbPool();
  const [rows] = await activePool.execute<T>(sql, params);
  return rows;
}

/**
 * Executes a parameterized INSERT/UPDATE/DELETE statement against the MySQL pool.
 */
export async function dbExecute(
  sql: string,
  params: DbParam[] = []
): Promise<ResultSetHeader> {
  const activePool = getDbPool();
  const [result] = await activePool.execute<ResultSetHeader>(sql, params);
  return result;
}

/**
 * Runs an operation inside an atomic MySQL transaction with automatic COMMIT/ROLLBACK.
 */
export async function withTransaction<T>(
  fn: (connection: PoolConnection) => Promise<T>
): Promise<T> {
  const activePool = getDbPool();
  const connection = await activePool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // Preserve the original failure over rollback noise
    }
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Verifies real MySQL connectivity with `SELECT 1`. Does not fake success on failure.
 */
export async function testDbConnection(): Promise<{ ok: boolean; error?: string }> {
  try {
    const activePool = getDbPool();
    await activePool.query('SELECT 1 AS ping');
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const DB_CONNECTION_ERROR_CODES = new Set([
  'EAI_AGAIN',
  'ENOTFOUND',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR',
]);

/**
 * Identifies database configuration or transient network/DNS errors (e.g. EAI_AGAIN, ECONNREFUSED)
 * so controllers and auth middleware can return clean HTTP 503 responses instead of 500 crashes.
 */
export function isDbConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; message?: unknown; cause?: unknown };
  const code = typeof err.code === 'string' ? err.code : '';
  if (DB_CONNECTION_ERROR_CODES.has(code)) {
    return true;
  }

  const msg = typeof err.message === 'string' ? err.message : '';
  if (
    msg.startsWith('Missing required MySQL environment variable') ||
    msg.startsWith('FATAL: DB_') ||
    /\b(EAI_AGAIN|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|PROTOCOL_CONNECTION_LOST)\b/.test(
      msg
    )
  ) {
    return true;
  }

  if (err.cause && err.cause !== error) {
    return isDbConnectionError(err.cause);
  }
  return false;
}

/**
 * Gracefully drains and closes the MySQL connection pool.
 */
export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * Allows automated tests to inject an in-memory or custom Pool test double.
 */
export function setDbPoolForTests(testPool: Pool | null): void {
  pool = testPool;
}
