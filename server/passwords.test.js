import { describe, expect, test } from 'vitest';
import { hashPassword, isValidPassword, verifyPassword } from './passwords.js';

describe('password hashing', () => {
  test('stores only a salted hash and verifies the matching password', async () => {
    const password = 'correct horse battery';
    const encodedHash = await hashPassword(password);

    expect(encodedHash).not.toContain(password);
    expect(await verifyPassword(password, encodedHash)).toBe(true);
    expect(await verifyPassword('incorrect password', encodedHash)).toBe(false);
    expect(await hashPassword(password)).not.toBe(encodedHash);
  });

  test('enforces password length limits', () => {
    expect(isValidPassword('short')).toBe(false);
    expect(isValidPassword('this password is long enough')).toBe(true);
    expect(isValidPassword('x'.repeat(129))).toBe(false);
  });
});
