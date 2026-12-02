// Tests for the public /api/v1/validate/:container endpoint.
// Drift guard: asserts the inlined ISO 6346 algorithm in the handler agrees
// with @boxlens/core's iso6346.validate on every golden case (CSQU3054383 etc.).
import { describe, it, expect } from 'vitest';
import { iso6346 } from '@boxlens/core';
import type { VercelRequest, VercelResponse } from '../_lib/vercel.js';

// Import the handler dynamically to avoid TS resolving the `[container]` path
// oddly; use a static import via the relative path.
import handler from '../v1/validate/[container].js';

function call(container: string | string[] | undefined): { status: number; body: unknown } {
  const res: VercelResponse & { _status: number; _body: unknown } = {
    _status: 200,
    _body: undefined,
    status(code: number) { (this as unknown as { _status: number })._status = code; return this; },
    setHeader(_name: string, _value: string | string[]) { return this; },
    json(body: unknown) { (this as unknown as { _body: unknown })._body = body; },
    end() {},
  } as unknown as VercelResponse & { _status: number; _body: unknown };
  const req: VercelRequest = { method: 'GET', query: { container } };
  void handler(req, res);
  return { status: res._status, body: res._body };
}

describe('GET /api/v1/validate/:container', () => {
  it('validates a correct ISO 6346 number (CSQU3054383)', () => {
    const { status, body } = call('CSQU3054383');
    expect(status).toBe(200);
    const b = body as { valid: boolean; checkDigit: number; expected: number; errors: string[] };
    expect(b.valid).toBe(true);
    expect(b.checkDigit).toBe(3);
    expect(b.expected).toBe(3);
    expect(b.errors).toEqual([]);
  });

  it('flags a wrong check digit + suggests the corrected number', () => {
    const { body } = call('MSCU6639871'); // correct check digit is 0
    const b = body as { valid: boolean; suggested: string | null; errors: string[] };
    expect(b.valid).toBe(false);
    expect(b.suggested).toBe('MSCU6639870');
    expect(b.errors.some((e) => e.includes('mismatch'))).toBe(true);
  });

  it('rejects a too-short number with a clear error', () => {
    const { body } = call('MSCU66398');
    const b = body as { valid: boolean; errors: string[] };
    expect(b.valid).toBe(false);
    expect(b.errors[0]).toMatch(/11 characters/);
  });

  it('normalises whitespace + lowercase (lowercase input → uppercase valid)', () => {
    const { body } = call(' csqu-3054383 ');
    const b = body as { container: string; valid: boolean };
    expect(b.container).toBe('CSQU3054383');
    expect(b.valid).toBe(true);
  });

  it('agrees with @boxlens/core on every golden case (drift guard)', () => {
    for (const g of iso6346.GOLDEN) {
      const { body } = call(g.id);
      const b = body as { valid: boolean };
      expect(b.valid, `endpoint vs core for ${g.id}`).toBe(g.valid);
      expect(b.valid, `endpoint vs core.validate for ${g.id}`).toBe(iso6346.validate(g.id).valid);
    }
  });

  it('sets public CORS headers so embeds on forwarder sites can call it', () => {
    const calls: string[] = [];
    const res = {
      _status: 200,
      status(code: number) { this._status = code; return this; },
      setHeader(name: string, value: string) { calls.push(`${name}: ${value}`); return this; },
      json() {},
      end() {},
    };
    void handler({ method: 'GET', query: { container: 'CSQU3054383' } }, res as unknown as VercelResponse);
    expect(calls.join('|')).toContain('Access-Control-Allow-Origin: *');
  });
});
