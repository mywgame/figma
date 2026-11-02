/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Strips accidental outer quotation marks (" or ', escaped \", curly “”, backticks),
 * and leading/trailing whitespace from environment variable values so that secrets
 * and configuration provided with or without quotes work identically and reliably
 * across all hosting environments (Railway, Cloud Run, Docker, Local, etc.).
 */
export function cleanEnv(val?: string | null): string {
  if (val === undefined || val === null) return '';
  let str = String(val).trim();

  let prev = '';
  // Repeatedly strip until no more outer quotes or escaped quotes remain
  while (str !== prev && str.length > 0) {
    prev = str;
    // Strip standard double/single quotes, backticks, and typographic curly quotes
    str = str.replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '').trim();
    // Strip literal backslash escaped quotes at boundaries (e.g. \"secret\" or \'secret\')
    str = str.replace(/^\\+["'`]|\\+["'`]$/g, '').trim();
  }

  return str;
}

export function cleanEnvOrNull(val?: string | null): string | null {
  const cleaned = cleanEnv(val);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Specifically sanitizes private keys:
 * - Strips all accidental quotes and boundary whitespace
 * - Resolves duplicated 0x prefixes (e.g., 0x0x...)
 * - Prepend 0x if a 64-character raw hex string is supplied
 */
export function cleanPrivateKey(val?: string | null): string {
  const cleaned = cleanEnv(val);
  if (!cleaned) return '';
  let key = cleaned.replace(/^0x0x/i, '0x').trim();
  if (/^[0-9a-fA-F]{64}$/.test(key)) {
    key = `0x${key}`;
  }
  return key;
}

/**
 * Sanitizes wallet or contract addresses:
 * - Strips all accidental quotes and boundary whitespace
 * - Resolves duplicated 0x prefixes
 */
export function cleanAddress(val?: string | null): string {
  const cleaned = cleanEnv(val);
  if (!cleaned) return '';
  return cleaned.replace(/^0x0x/i, '0x').trim();
}
