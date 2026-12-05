import assert from 'node:assert';
import { setMemoryAccessToken, getMemoryAccessToken } from './apiClient.ts';

console.log('Running Phase 3A API Client & Authentication Integration tests...');

// 1. Memory Token Management Tests
setMemoryAccessToken('test_access_token_12345');
assert.strictEqual(getMemoryAccessToken(), 'test_access_token_12345');

setMemoryAccessToken(null);
assert.strictEqual(getMemoryAccessToken(), null);
console.log('✔ Memory token storage tests passed');

console.log('ALL PHASE 3A FRONTEND API CLIENT & AUTH INTEGRATION TESTS PASSED SUCCESSFULLY.');
