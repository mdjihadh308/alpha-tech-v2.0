import crypto from 'node:crypto';

/**
 * Computes a SHA-256 hash of a refresh token to securely store in the database
 * without ever persisting plaintext refresh tokens.
 */
export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
  * Generates a cryptographically secure random token string.
  */
export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}
