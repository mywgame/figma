/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { cleanEnv } from './envUtils.ts';

const primarySecret = cleanEnv(process.env.JWT_SECRET) || 'metafirm_secure_jwt_secret_key_2026';
const rawSecret = process.env.JWT_SECRET || '';

const ENCRYPTION_KEY = crypto
  .createHash('sha256')
  .update(primarySecret)
  .digest(); // 32 bytes key

// Fallback keys in case a secret was previously encrypted with a raw/quoted string or standard defaults
const CANDIDATE_KEYS: Buffer[] = [
  ENCRYPTION_KEY,
  ...(rawSecret && rawSecret !== primarySecret
    ? [crypto.createHash('sha256').update(rawSecret).digest()]
    : []),
  crypto.createHash('sha256').update('super-secret-key-change-in-production').digest(),
  crypto.createHash('sha256').update('metafirm_secure_jwt_secret_key_2026').digest(),
];

/**
 * Encrypts plain text using AES-256-CBC
 */
export function encryptText(text: string): string {
  if (!text) return '';
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`;
}

/**
 * Decrypts cipher text using AES-256-CBC with multi-key compatibility fallback
 */
export function decryptText(encryptedText: string): string {
  if (!encryptedText) return '';
  if (!encryptedText.includes(':')) return encryptedText; // Fallback if plain

  const [ivHex, encrypted] = encryptedText.split(':');
  if (!ivHex || !encrypted) return '';

  let iv: Buffer;
  try {
    iv = Buffer.from(ivHex, 'hex');
    if (iv.length !== 16) return '';
  } catch {
    return '';
  }

  for (const key of CANDIDATE_KEYS) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      if (decrypted) {
        return decrypted;
      }
    } catch {
      // Continue to next candidate key
    }
  }

  console.error('Decryption failed for ciphertext with all candidate keys');
  return '';
}

/**
 * Hashes a string using SHA-256
 */
export function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}
