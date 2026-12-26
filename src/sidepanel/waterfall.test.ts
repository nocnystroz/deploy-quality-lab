import { describe, expect, it } from 'vitest';
import { matchesStatus } from './waterfall';

describe('waterfall status filter', () => {
  it('shows every request for "all" and only matching ones otherwise', () => {
    const codes = [200, 301, 404, undefined];
    expect(codes.filter(code => matchesStatus(code, 'all'))).toEqual(codes);
    expect(codes.filter(code => matchesStatus(code, 'errors'))).toEqual([404]);
    expect(codes.filter(code => matchesStatus(code, 'ok'))).toEqual([200, 301]);
  });
});
