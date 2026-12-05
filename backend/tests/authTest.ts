import assert from 'node:assert';
import { registerSchema, loginSchema } from '../validators/authValidator.ts';
import { hashRefreshToken, generateSecureToken } from '../utils/crypto.ts';
import { isPlaceholderOrWeakSecret, validateAdminSeedCredentials } from '../config/env.ts';

console.log('Running Phase 2B Authentication & Security verification tests...');

// 1. Crypto & Token Hashing Tests
const token = generateSecureToken(32);
assert.strictEqual(typeof token, 'string');
assert.ok(token.length >= 64);
const h1 = hashRefreshToken(token);
const h2 = hashRefreshToken(token);
assert.strictEqual(h1, h2, 'Token hash must be deterministic for the same token');
assert.notStrictEqual(h1, token, 'Hashed token must not equal plaintext token');
console.log('✔ Crypto & Token Hashing tests passed');

// 2. Zod Register Validator Tests
const validReg = registerSchema.safeParse({
  name: 'Tanvir Hossain',
  email: 'tanvir@alphatech.com.bd',
  password: 'SecurePassword123!',
  phone: '01724715713',
});
assert.strictEqual(validReg.success, true, 'Valid registration payload must pass Zod');

const invalidEmail = registerSchema.safeParse({
  name: 'Tanvir',
  email: 'not-an-email',
  password: 'SecurePassword123!',
});
assert.strictEqual(invalidEmail.success, false, 'Invalid email must fail Zod');

const shortPassword = registerSchema.safeParse({
  name: 'Tanvir',
  email: 'tanvir@alphatech.com.bd',
  password: 'short',
});
assert.strictEqual(shortPassword.success, false, 'Short password must fail Zod');
console.log('✔ Zod Register Validator tests passed');

// 3. Zod Login Validator Tests
const validLogin = loginSchema.safeParse({
  email: 'admin@example.com',
  password: 'somepassword',
});
assert.strictEqual(validLogin.success, true);

const invalidLogin = loginSchema.safeParse({
  email: 'bad',
  password: '',
});
assert.strictEqual(invalidLogin.success, false);
console.log('✔ Zod Login Validator tests passed');

// 4. Admin Seed Password & Secret Validator Tests
assert.strictEqual(isPlaceholderOrWeakSecret('CHANGE_ME_MIN_8_CHARS'), true);
assert.strictEqual(isPlaceholderOrWeakSecret('MySuperSecurePassword99!'), false);

let adminCredError = null;
try {
  validateAdminSeedCredentials('admin@alphatech.com', 'CHANGE_ME_MIN_8_CHARS');
} catch (err: any) {
  adminCredError = err.message;
}
assert.ok(adminCredError && adminCredError.includes('placeholder'), 'Placeholder admin password must be rejected');

let adminWeakError = null;
try {
  validateAdminSeedCredentials('admin@alphatech.com', 'weak');
} catch (err: any) {
  adminWeakError = err.message;
}
assert.ok(adminWeakError, 'Short admin password must be rejected');
console.log('✔ Admin Seed Password & Secret Validator tests passed');

console.log('ALL PHASE 2B AUTHENTICATION & SECURITY TESTS PASSED SUCCESSFULLY.');
