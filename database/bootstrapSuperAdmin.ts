import crypto from 'node:crypto';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { getDbPool, testDbConnection, withTransaction, closeDbPool } from '../backend/config/db.ts';
import { env, validateAdminSeedCredentials } from '../backend/config/env.ts';
import { SEED_ROLES } from './seedData.ts';

export interface BootstrapSuperAdminInput {
  name: string;
  email: string;
  password: string;
}

export interface BootstrapSuperAdminResult {
  id: string;
  name: string;
  email: string;
  role: 'super_admin';
  status: 'active';
}

const emailValidator = z.string().trim().email('Invalid email address format');
const nameValidator = z
  .string()
  .trim()
  .min(2, 'Full name must be at least 2 characters')
  .max(150, 'Full name cannot exceed 150 characters');

async function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function promptHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return promptLine(question);
  }

  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);

    const onData = (charBuf: Buffer) => {
      const char = charBuf.toString('utf8');
      if (char === '\r' || char === '\n' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(password);
      } else if (char === '\u0003') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        reject(new Error('Bootstrap cancelled by user.'));
      } else if (char === '\u007f' || char === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        password += char;
        stdout.write('*');
      }
    };

    let password = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

/**
 * Idempotently creates the initial Super Admin account inside a database transaction.
 * - Rejects weak/placeholder passwords and invalid emails.
 * - Blocks duplicate bootstrap if any active or existing super_admin already exists.
 * - Hashes password using bcrypt (12 rounds) and never exposes password or hash.
 */
export async function bootstrapSuperAdmin(
  input: BootstrapSuperAdminInput
): Promise<BootstrapSuperAdminResult> {
  const parsedName = nameValidator.safeParse(input.name);
  if (!parsedName.success) {
    throw new Error(parsedName.error.issues[0]?.message || 'Invalid Super Admin name.');
  }

  const parsedEmail = emailValidator.safeParse(input.email);
  if (!parsedEmail.success) {
    throw new Error(parsedEmail.error.issues[0]?.message || 'Invalid Super Admin email.');
  }

  validateAdminSeedCredentials(parsedEmail.data, input.password);

  const normalizedName = parsedName.data;
  const normalizedEmail = parsedEmail.data.toLowerCase();
  const passwordHash = await bcrypt.hash(input.password, 12);

  return withTransaction(async (conn: PoolConnection) => {
    // Ensure canonical roles exist
    for (const role of SEED_ROLES) {
      const [existingRole] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM roles WHERE id = ? OR name = ? LIMIT 1`,
        [role.id, role.name]
      );
      if (existingRole.length === 0) {
        await conn.execute(
          `INSERT INTO roles (id, name, description) VALUES (?, ?, ?)`,
          [role.id, role.name, role.description]
        );
      }
    }

    // Prevent duplicate Super Admin bootstrap
    const [existingSuperAdmins] = await conn.execute<RowDataPacket[]>(
      `SELECT u.id
       FROM users u
       JOIN user_roles ur ON u.id = ur.user_id
       JOIN roles r ON ur.role_id = r.id
       WHERE r.name = 'super_admin'
       LIMIT 1
       FOR UPDATE`
    );
    if (existingSuperAdmins.length > 0) {
      throw new Error('Super Admin already exists. Duplicate bootstrap is not allowed.');
    }

    // Prevent overwriting an existing email account
    const [existingEmail] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE`,
      [normalizedEmail]
    );
    if (existingEmail.length > 0) {
      throw new Error('An account with this email already exists.');
    }

    const [superRoleRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM roles WHERE name = 'super_admin' LIMIT 1`
    );
    const superRoleId = superRoleRows[0]?.id ? String(superRoleRows[0].id) : 'role-super-admin';

    const userId = `usr_${crypto.randomUUID()}`;
    await conn.execute(
      `INSERT INTO users (id, name, email, password_hash, provider, status, email_verified)
       VALUES (?, ?, ?, ?, 'local', 'active', 1)`,
      [userId, normalizedName, normalizedEmail, passwordHash]
    );

    await conn.execute(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)`,
      [userId, superRoleId, userId]
    );

    try {
      await conn.execute(
        `INSERT INTO staff_audit_logs
         (id, target_user_id, actor_user_id, actor_role, action, previous_role, new_role, previous_status, new_status, details_json)
         VALUES (?, ?, ?, 'cli_bootstrap', 'STAFF_SUPER_ADMIN_BOOTSTRAPPED', NULL, 'super_admin', NULL, 'active', ?)`,
        [
          `sal_${crypto.randomUUID()}`,
          userId,
          userId,
          JSON.stringify({ method: 'cli_bootstrap', email: normalizedEmail }),
        ]
      );
    } catch (auditErr: any) {
      // Allow bootstrap to succeed if migration 009 has not yet added staff_audit_logs
      if (auditErr?.code !== 'ER_NO_SUCH_TABLE') {
        throw auditErr;
      }
    }

    return {
      id: userId,
      name: normalizedName,
      email: normalizedEmail,
      role: 'super_admin',
      status: 'active',
    };
  });
}

async function runCli() {
  const connCheck = await testDbConnection();
  if (!connCheck.ok) {
    throw new Error(`Cannot connect to MySQL database: ${connCheck.error}`);
  }
  getDbPool();

  let name = env.ADMIN_INITIAL_NAME || 'Alpha Tech Super Admin';
  let email = env.ADMIN_INITIAL_EMAIL || '';
  let password = env.ADMIN_INITIAL_PASSWORD || '';

  if (!email || !password) {
    if (!process.stdin.isTTY) {
      throw new Error(
        'Set ADMIN_INITIAL_EMAIL and ADMIN_INITIAL_PASSWORD in environment variables, or run this command in an interactive terminal.'
      );
    }
    const promptedName = await promptLine(`Super Admin Full Name [${name}]: `);
    if (promptedName) name = promptedName;

    if (!email) {
      email = await promptLine('Super Admin Email: ');
    }
    if (!password) {
      password = await promptHidden('Super Admin Password (min 8 chars, letter + number/symbol): ');
      const confirm = await promptHidden('Confirm Super Admin Password: ');
      if (password !== confirm) {
        throw new Error('Passwords do not match.');
      }
    }
  }

  const created = await bootstrapSuperAdmin({ name, email, password });
  console.log('Super Admin bootstrap completed successfully:', JSON.stringify(created, null, 2));
}

const invokedScript = process.argv[1] || '';
if (
  invokedScript.endsWith('database/bootstrapSuperAdmin.ts') ||
  invokedScript.endsWith('database\\bootstrapSuperAdmin.ts')
) {
  runCli()
    .then(async () => {
      await closeDbPool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Super Admin bootstrap failed:', err instanceof Error ? err.message : String(err));
      await closeDbPool();
      process.exit(1);
    });
}
