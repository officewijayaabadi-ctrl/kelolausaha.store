import { describe, expect, test } from 'vitest';
import { hashPassword, isValidPassword, verifyPassword } from './passwords.js';

describe('password hashing', () => {
  test('stores only a salted hash and verifies the matching password', async () => {
    const password = 'correct horse 123';
    const encodedHash = await hashPassword(password);

    expect(encodedHash).not.toContain(password);
    expect(await verifyPassword(password, encodedHash)).toBe(true);
    expect(await verifyPassword('incorrect password', encodedHash)).toBe(false);
    expect(await hashPassword(password)).not.toBe(encodedHash);
  });

  test('requires at least six characters including letters and numbers', () => {
    expect(isValidPassword('short')).toBe(false);
    expect(isValidPassword('abcde1')).toBe(true);
    expect(isValidPassword('abcdef')).toBe(false);
    expect(isValidPassword('123456')).toBe(false);
    expect(isValidPassword('this password is long enough 1')).toBe(true);
    expect(isValidPassword('x'.repeat(129))).toBe(false);
  });
});
