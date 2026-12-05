import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
};

const optionalTrimmedString = () =>
  z.preprocess(emptyToUndefined, z.string().trim().optional());

const optionalBooleanFlag = (defaultValue?: boolean) =>
  z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false', '1', '0'])
      .optional()
      .transform((v) => {
        if (v === undefined) return defaultValue;
        return v === 'true' || v === '1';
      })
  );

const KNOWN_PLACEHOLDER_PATTERNS = [
  /^change_?me/i,
  /^replace_?with/i,
  /^your_/i,
  /^my_/i,
  /^example/i,
  /^password$/i,
  /^password123$/i,
  /^admin1234?$/i,
  /^12345678$/i,
  /^changeme$/i,
  /^jwt_?secret$/i,
  /^secret$/i,
];

export function isPlaceholderOrWeakSecret(value: string): boolean {
  const trimmed = value.trim();
  return KNOWN_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),

    // MySQL Configuration (strictly injected via environment variables)
    DB_HOST: optionalTrimmedString(),
    DB_PORT: z.coerce.number().int().positive().default(3306),
    DB_USER: optionalTrimmedString(),
    // Distinguish unset (undefined) from explicit empty string ("") in local dev
    DB_PASSWORD: z.string().optional(),
    DB_NAME: z.preprocess(emptyToUndefined, z.string().trim().default('alpha_tech')),
    DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
    DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
    DB_SSL: optionalBooleanFlag(false).transform((v) => Boolean(v)),
    DB_SSL_REJECT_UNAUTHORIZED: optionalBooleanFlag(true).transform((v) => v !== false),
    DB_SSL_CA: optionalTrimmedString(),

    // Seed / Initial Admin Configuration (optional at normal runtime; blank values do not crash startup)
    ADMIN_INITIAL_NAME: z.preprocess(
      emptyToUndefined,
      z.string().trim().default('Alpha Tech Super Admin')
    ),
    ADMIN_INITIAL_EMAIL: z.preprocess(emptyToUndefined, z.string().trim().email().optional()),
    ADMIN_INITIAL_PASSWORD: z.preprocess(emptyToUndefined, z.string().min(8).optional()),
    SEED_DEMO_DATA: optionalBooleanFlag(false).transform((v) => Boolean(v)),

    // Prepared for upcoming JWT, Cloudinary & CORS phases
    JWT_ACCESS_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    JWT_REFRESH_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    JWT_ACCESS_EXPIRES_IN: z.preprocess(emptyToUndefined, z.string().default('15m')),
    JWT_REFRESH_EXPIRES_IN: z.preprocess(emptyToUndefined, z.string().default('7d')),

    CLOUDINARY_CLOUD_NAME: optionalTrimmedString(),
    CLOUDINARY_API_KEY: optionalTrimmedString(),
    CLOUDINARY_API_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    UPLOAD_MAX_FILE_SIZE_MB: z.preprocess(
      emptyToUndefined,
      z.coerce.number().min(0.5).max(25).default(5)
    ),

    SMTP_HOST: optionalTrimmedString(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: optionalTrimmedString(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: optionalTrimmedString(),

    CORS_ORIGIN: optionalTrimmedString(),
    APP_URL: optionalTrimmedString(),
    TRUST_PROXY: optionalBooleanFlag(undefined),
    USE_MOCK_DATA: optionalBooleanFlag(false).transform((v) => Boolean(v)),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET !== undefined) {
      if (isPlaceholderOrWeakSecret(data.JWT_ACCESS_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET cannot use a placeholder or weak value',
        });
      } else if (data.JWT_ACCESS_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET must be at least 32 characters when configured',
        });
      }
    }

    if (data.JWT_REFRESH_SECRET !== undefined) {
      if (isPlaceholderOrWeakSecret(data.JWT_REFRESH_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET cannot use a placeholder or weak value',
        });
      } else if (data.JWT_REFRESH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be at least 32 characters when configured',
        });
      }
    }
  });

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = {
  ...parsed.data,
  // Never allow mock repository mode in production
  USE_MOCK_DATA: parsed.data.NODE_ENV === 'production' ? false : parsed.data.USE_MOCK_DATA,
};

export const trustProxyEnabled =
  env.TRUST_PROXY !== undefined ? env.TRUST_PROXY : env.NODE_ENV === 'production';

const DEV_FALLBACK_JWT_ACCESS_SECRET = 'dev_fallback_alpha_tech_access_secret_do_not_use_in_production_32c';
const DEV_FALLBACK_JWT_REFRESH_SECRET = 'dev_fallback_alpha_tech_refresh_secret_do_not_use_in_production_32c';

const KNOWN_DB_PLACEHOLDERS = new Set([
  'YOUR_MYSQL_USER',
  'YOUR_MYSQL_PASSWORD',
  'MY_MYSQL_USER',
  'MY_MYSQL_PASSWORD',
]);

export function isMockDataEnabled(): boolean {
  return env.NODE_ENV === 'development' && env.USE_MOCK_DATA === true;
}

export function getMaxUploadSizeBytes(): number {
  const mb = Number(env.UPLOAD_MAX_FILE_SIZE_MB) || 5;
  return Math.round(mb * 1024 * 1024);
}

export interface RequiredDbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit: number;
  connectTimeoutMs: number;
  ssl: boolean;
  sslRejectUnauthorized: boolean;
  sslCa?: string;
}

/**
 * Validates that mandatory MySQL environment credentials are present before
 * establishing a database connection pool.
 */
export function requireDbConfig(): RequiredDbConfig {
  const missing: string[] = [];
  if (!env.DB_HOST) missing.push('DB_HOST');
  if (!env.DB_USER) missing.push('DB_USER');
  if (env.DB_PASSWORD === undefined) missing.push('DB_PASSWORD');
  if (!env.DB_NAME) missing.push('DB_NAME');

  if (missing.length > 0) {
    throw new Error(
      `Missing required MySQL environment variable(s): ${missing.join(', ')}. Configure them in .env before connecting to MySQL.`
    );
  }

  if (env.NODE_ENV === 'production') {
    if ((env.DB_PASSWORD ?? '').trim().length === 0) {
      throw new Error('FATAL: DB_PASSWORD cannot be empty when NODE_ENV is production.');
    }
    if (
      KNOWN_DB_PLACEHOLDERS.has((env.DB_USER ?? '').trim()) ||
      KNOWN_DB_PLACEHOLDERS.has((env.DB_PASSWORD ?? '').trim())
    ) {
      throw new Error('FATAL: DB_USER/DB_PASSWORD cannot use placeholder values in production.');
    }
  }

  return {
    host: env.DB_HOST as string,
    port: env.DB_PORT,
    user: env.DB_USER as string,
    password: env.DB_PASSWORD as string,
    database: env.DB_NAME,
    connectionLimit: env.DB_CONNECTION_LIMIT,
    connectTimeoutMs: env.DB_CONNECT_TIMEOUT_MS,
    ssl: Boolean(env.DB_SSL),
    sslRejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED,
    sslCa: env.DB_SSL_CA,
  };
}

/**
 * Validates initial admin seed password strength and rejects placeholders.
 * Called only during admin seeding when credentials are supplied.
 */
export function validateAdminSeedCredentials(email: string, password: string): void {
  if (!email.trim()) {
    throw new Error('ADMIN_INITIAL_EMAIL cannot be blank when seeding initial admin.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_INITIAL_PASSWORD must be at least 8 characters long.');
  }
  if (isPlaceholderOrWeakSecret(password)) {
    throw new Error(
      'ADMIN_INITIAL_PASSWORD cannot be a placeholder or common default password. Supply a strong password in .env.'
    );
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
  if (!hasLetter || !hasDigitOrSymbol) {
    throw new Error(
      'ADMIN_INITIAL_PASSWORD must include both letters and at least one number or symbol.'
    );
  }
}

/**
 * Validates that strong JWT secrets are configured before signing or verifying tokens.
 */
export function requireJwtConfig(): {
  accessSecret: string;
  refreshSecret: string;
  accessExpiresIn: string;
  refreshExpiresIn: string;
} {
  if (env.NODE_ENV === 'production') {
    const missing: string[] = [];
    if (!env.JWT_ACCESS_SECRET) missing.push('JWT_ACCESS_SECRET');
    if (!env.JWT_REFRESH_SECRET) missing.push('JWT_REFRESH_SECRET');
    if (missing.length > 0) {
      throw new Error(`FATAL: Missing required JWT environment variable(s) in production: ${missing.join(', ')}.`);
    }
    if (
      env.JWT_ACCESS_SECRET === DEV_FALLBACK_JWT_ACCESS_SECRET ||
      env.JWT_REFRESH_SECRET === DEV_FALLBACK_JWT_REFRESH_SECRET ||
      isPlaceholderOrWeakSecret(env.JWT_ACCESS_SECRET as string) ||
      isPlaceholderOrWeakSecret(env.JWT_REFRESH_SECRET as string)
    ) {
      throw new Error('FATAL: Production JWT secrets cannot equal fallback or placeholder secrets.');
    }
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      throw new Error('FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct secrets.');
    }
    return {
      accessSecret: env.JWT_ACCESS_SECRET as string,
      refreshSecret: env.JWT_REFRESH_SECRET as string,
      accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
    };
  }

  if (!env.JWT_ACCESS_SECRET || !env.JWT_REFRESH_SECRET) {
    console.warn(
      '⚠️  [SECURITY WARNING] Using fallback development JWT secrets because JWT_ACCESS_SECRET / JWT_REFRESH_SECRET are unset.'
    );
  }

  const accessSecret = env.JWT_ACCESS_SECRET || DEV_FALLBACK_JWT_ACCESS_SECRET;
  const refreshSecret = env.JWT_REFRESH_SECRET || DEV_FALLBACK_JWT_REFRESH_SECRET;

  if (accessSecret === refreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct secrets.');
  }

  return {
    accessSecret,
    refreshSecret,
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  };
}

if (env.NODE_ENV === 'production') {
  requireJwtConfig();
  requireDbConfig();
} else if (!env.JWT_ACCESS_SECRET || !env.JWT_REFRESH_SECRET) {
  console.warn(
    '⚠️  [SECURITY WARNING] JWT_ACCESS_SECRET and/or JWT_REFRESH_SECRET are not set in .env! Falling back to insecure default development secrets. Configure strong >=32 char secrets before deploying.'
  );
}
