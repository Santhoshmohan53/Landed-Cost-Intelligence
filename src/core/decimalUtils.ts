import Decimal from 'decimal.js';

// Match Python decimal default precision (28 significant digits) and ROUND_HALF_UP
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export const CURRENCY_DECIMALS: Record<string, number> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  SAR: 2,
  CNY: 2,
  INR: 2,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JPY: 0,
};

export const UNIT_DECIMALS = 4;
export const INTERNAL_DECIMALS = 6;

/**
 * Strict Decimal constructor enforcing Invariant #1:
 * Floating-point inputs are prohibited in the calculation core.
 */
export function toDec(val: unknown): Decimal {
  if (val instanceof Decimal) {
    return val;
  }
  if (typeof val === 'number') {
    if (!Number.isInteger(val)) {
      throw new TypeError(
        'Float inputs are prohibited in monetary engine. Pass string, integer, or Decimal.'
      );
    }
    return new Decimal(val);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '') {
      throw new TypeError('Empty string is not a valid Decimal.');
    }
    return new Decimal(trimmed);
  }
  throw new TypeError(`Unsupported value for Decimal conversion: ${typeof val}`);
}

export function getCurrencyDecimals(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

export function roundCurr(amount: Decimal, currency: string): Decimal {
  const dp = getCurrencyDecimals(currency);
  return amount.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
}

export function formatCurrDec(amount: Decimal, currency: string): string {
  const dp = getCurrencyDecimals(currency);
  return roundCurr(amount, currency).toFixed(dp);
}

export function roundUnit(amount: Decimal): Decimal {
  return amount.toDecimalPlaces(UNIT_DECIMALS, Decimal.ROUND_HALF_UP);
}

export function formatUnitDec(amount: Decimal): string {
  return roundUnit(amount).toFixed(UNIT_DECIMALS);
}

/**
 * Formats a Decimal string with thousands separators while preserving exact fixed decimals.
 */
export function formatDisplayAmount(value: string | null | undefined, decimals?: number): string {
  if (value === null || value === undefined || value === '') return '—';
  try {
    const d = new Decimal(value);
    const fixed = decimals !== undefined ? d.toFixed(decimals) : value;
    const [intPart, fracPart] = fixed.split('.');
    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return fracPart !== undefined ? `${formattedInt}.${fracPart}` : formattedInt;
  } catch {
    return value;
  }
}

/**
 * Pure TypeScript synchronous SHA-256 implementation (FIPS 180-4)
 * Guarantees deterministic, identical hex hashes synchronously across all browsers.
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rightRotate(value: number, amount: number): number {
  return (value >>> amount) | (value << (32 - amount));
}

export function sha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rightRotate(w[i - 15], 7) ^ rightRotate(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rightRotate(w[i - 2], 17) ^ rightRotate(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((val) => val.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Deterministic canonical JSON stringify with recursively sorted keys (matching Python json.dumps(sort_keys=True))
 */
export function canonicalJsonStringify(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map((item) => canonicalJsonStringify(item)).join(', ') + ']';
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  const pairs = keys.map(
    (k) => `${JSON.stringify(k)}: ${canonicalJsonStringify((obj as Record<string, unknown>)[k])}`
  );
  return '{' + pairs.join(', ') + '}';
}

export { Decimal };
