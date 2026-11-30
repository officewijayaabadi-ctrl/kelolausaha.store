import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function isValidPassword(password) {
  return typeof password === 'string'
    && password.length >= 6
    && password.length <= 128
    && /[A-Za-z]/.test(password)
    && /\d/.test(password);
}

export async function hashPassword(password) {
  if (!isValidPassword(password)) {
    throw new Error('Password minimal 6 karakter dan harus mengandung huruf serta angka.');
  }
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return `scrypt$${salt.toString('base64url')}$${derivedKey.toString('base64url')}`;
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string' || typeof encodedHash !== 'string') return false;
  const [algorithm, encodedSalt, encodedKey, ...extra] = encodedHash.split('$');
  if (algorithm !== 'scrypt' || !encodedSalt || !encodedKey || extra.length) return false;

  let salt;
  let expectedKey;
  try {
    salt = Buffer.from(encodedSalt, 'base64url');
    expectedKey = Buffer.from(encodedKey, 'base64url');
  } catch {
    return false;
  }
  if (salt.length !== 16 || expectedKey.length !== KEY_LENGTH) return false;

  const actualKey = await scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return timingSafeEqual(actualKey, expectedKey);
}
