/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Fixed-precision financial arithmetic using scaled BigInt micro-USDT units (1 USDT = 10^8 units).
 * Strictly avoids JavaScript IEEE-754 floating-point drift in monetary calculations.
 */

const SCALE_DECIMALS = 8;
const SCALE_FACTOR = 100_000_000n;

/**
 * Parse a decimal string or number into 10^8 scaled integer micro-units.
 */
export function toMicroUnits(value: string | number | bigint | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === 'bigint') return value * SCALE_FACTOR;

  const raw = String(value).trim();
  if (!raw) return 0n;

  const isNegative = raw.startsWith('-');
  const unsigned = isNegative || raw.startsWith('+') ? raw.slice(1) : raw;

  if (!/^\d+(\.\d+)?$/.test(unsigned)) {
    throw new Error(`Invalid decimal monetary value: "${value}"`);
  }

  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '00000000').slice(0, SCALE_DECIMALS);
  const micro = BigInt(wholePart) * SCALE_FACTOR + BigInt(paddedFrac);

  return isNegative ? -micro : micro;
}

/**
 * Format 10^8 scaled integer micro-units into an exact 8-decimal string (e.g. "100.00000000").
 */
export function fromMicroUnits(micro: bigint): string {
  const isNegative = micro < 0n;
  const absMicro = isNegative ? -micro : micro;
  const whole = absMicro / SCALE_FACTOR;
  const frac = (absMicro % SCALE_FACTOR).toString().padStart(SCALE_DECIMALS, '0');
  return `${isNegative ? '-' : ''}${whole.toString()}.${frac}`;
}

/**
 * Format micro-units as compact 2-decimal display string when needed (preserving fixed precision).
 */
export function fromMicroUnitsFixed2(micro: bigint): string {
  const roundedCents = micro / 1_000_000n;
  const isNegative = roundedCents < 0n;
  const absCents = isNegative ? -roundedCents : roundedCents;
  const whole = absCents / 100n;
  const frac = (absCents % 100n).toString().padStart(2, '0');
  return `${isNegative ? '-' : ''}${whole.toString()}.${frac}`;
}

/**
 * Calculate percentage using exact integer division (truncating sub-satoshi remainder safely).
 * `percentageStr` supports up to 4 decimals (e.g. "10.0000" -> 10%).
 */
export function percentOfMicro(amountMicro: bigint, percentageStr: string): bigint {
  const raw = String(percentageStr).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid percentage value: "${percentageStr}"`);
  }
  const [wholePart, fracPart = ''] = raw.split('.');
  const paddedFrac = (fracPart + '0000').slice(0, 4);
  // Basis points scaled by 100 (10.0000% = 100_000 / 1_000_000)
  const pctScaled = BigInt(wholePart) * 10_000n + BigInt(paddedFrac);
  return (amountMicro * pctScaled) / 1_000_000n;
}

export function minMicro(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function maxMicro(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}
