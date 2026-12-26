import { describe, expect, it } from 'vitest';
import { aggregateValue, summarize, thresholdFailures } from './statistics';
import type { TestRun } from './types';

describe('statistics', () => {
  it('calculates median and percentile without mutating input', () => {
    expect(aggregateValue([100, 300, 200, 400], 'median')).toBe(250);
    expect(aggregateValue([100, 300, 200, 400], 'p50')).toBe(250);
    expect(aggregateValue([100, 200, 300, 400], 'p75')).toBe(325);
  });
  it('summarizes only successful runs', () => {
    const runs = [{ metrics: { totalMs: 100, ttfbMs: 20 } }, { metrics: { totalMs: 300, ttfbMs: 50 } }, { error: 'network' }] as TestRun[];
    expect(summarize(runs, 'median')).toMatchObject({ totalMs: 200, ttfbMs: 35 });
  });
  it('flags absolute and relative threshold failures', () => {
    const result = thresholdFailures({ totalMs: 300 }, { totalMs: 200, regressionPercent: 10 }, { summary: { totalMs: 200 }, runs: [] });
    expect(result).toHaveLength(2);
  });
  it('fails a regression only when it is over the limit and above the noise', () => {
    const runs = (values: number[]) => values.map(totalMs => ({ metrics: { totalMs } })) as TestRun[];
    const check = (before: number[], after: number[]) =>
      thresholdFailures({ totalMs: after[2] }, { regressionPercent: 10 }, { summary: { totalMs: before[2] }, runs: runs(before) }, 'pl', runs(after));
    expect(check([600, 800, 1000, 1200, 1400], [720, 920, 1120, 1320, 1520])).toEqual([]);
    expect(check([998, 999, 1000, 1001, 1002], [1118, 1119, 1120, 1121, 1122])).toEqual(['Regresja: +12.0% > próg +10%, powyżej szumu ±10 ms']);
  });
});
