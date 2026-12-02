// GET /api/v1/validate/:container — public, read-only, CORS-enabled ISO 6346
// container-number validator. Free tier, no key. Returns the check-digit
// analysis so forwarder websites / embeds can verify a B/L number without
// shipping the algorithm.
//
// The ISO 6346 algorithm is inlined here (mirrors packages/core/src/iso6346.ts)
// so the endpoint is zero-dependency and cold-starts fast on Vercel. Drift is
// guarded by api/__tests__/validate.test.ts, which asserts the endpoint agrees
// with @boxlens/core on every golden case (incl. CSQU3054383).
import type { VercelRequest, VercelResponse } from '../../_lib/vercel.js';
import { jsonOk, rfc7807 } from '../../_lib/http.js';

// ---- ISO 6346 (inlined mirror of packages/core/src/iso6346.ts) ----
// Letter->value map (skips multiples of 11): A=10, B=12, ..., Z=38.
const LETTER_VALUES: Record<string, number> = (() => {
  const m: Record<string, number> = {};
  let n = 10;
  for (let c = 65; c <= 90; c++) {
    if (n % 11 === 0) n++;
    if (n % 11 === 0) n++;
    m[String.fromCharCode(c)] = n;
    n++;
  }
  return m;
})();

function normalize(num: string): string {
  return String(num ?? '').toUpperCase().replace(/[\s-]/g, '');
}

function checkDigit(id: string): number | null {
  if (!/^[A-Z]{4}\d{6}$/.test(id)) return null;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = id[i]!;
    const v = ch >= '0' && ch <= '9' ? +ch : LETTER_VALUES[ch]!;
    sum += v * Math.pow(2, i);
  }
  return (sum % 11) % 10;
}

interface ValidationResult {
  input: string;
  normalized: string;
  valid: boolean;
  checkDigit: number | null;
  expected: number | null;
  errors: string[];
}

function validate(num: string): ValidationResult {
  const id = normalize(num);
  const result: ValidationResult = {
    input: num,
    normalized: id,
    valid: false,
    checkDigit: null,
    expected: null,
    errors: [],
  };
  if (id.length !== 11) {
    result.errors.push('Must be 11 characters (4 letters + 6 digits + 1 check digit)');
    return result;
  }
  if (!/^[A-Z]{4}/.test(id)) result.errors.push('First 4 characters must be letters (owner code)');
  if (!/^\d{7}$/.test(id.slice(4))) result.errors.push('Last 7 characters must be digits');
  if (result.errors.length) return result;
  const expected = checkDigit(id.slice(0, 10));
  result.expected = expected;
  result.checkDigit = +id[10]!;
  result.valid = result.checkDigit === expected;
  if (!result.valid && expected !== null) {
    result.errors.push(`Check digit mismatch: expected ${expected}, got ${result.checkDigit}`);
  }
  return result;
}

function suggestCorrected(num: string): string | null {
  const id = normalize(num);
  const head = id.slice(0, 10);
  if (!/^[A-Z]{4}\d{6}$/.test(head)) return null;
  const cd = checkDigit(head);
  return cd === null ? null : head + cd;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  // Public read-only API: usable from any forwarder website / embed.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'public, max-age=300');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method && req.method !== 'GET') {
    rfc7807(res, 405, 'Method not allowed', 'Only GET is supported.');
    return;
  }
  // Vercel dynamic route: /api/v1/validate/[container] → req.query.container
  const raw = req.query?.container;
  const container = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  const r = validate(container);
  const suggested = r.valid ? null : suggestCorrected(container);
  jsonOk(res, {
    container: r.normalized,
    valid: r.valid,
    checkDigit: r.checkDigit,
    expected: r.expected,
    suggested,
    errors: r.errors,
    algorithm: 'ISO 6346',
    note: r.valid
      ? 'Check digit valid per ISO 6346.'
      : 'Indicative check only — confirm against the carrier’s records before relying on it.',
  });
}
