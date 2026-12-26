import { describe, expect, it } from 'vitest';
import { artifactByKind, historyCsv } from './export';
import { comparisonTone, noiseTolerance } from './metric-quality';
import { aggregateStatus, metricsVersionFor, sameComparisonContext, summarize } from './statistics';
import type { Series, TestRun } from './types';

const series = (metricsVersion?: number) => ({ metricsVersion, aggregate: 'p50', profileSnapshot: { urls: ['https://a.test'], engine: 'browser', runs: 1 }, runs: [] }) as unknown as Series;

describe('metrics version', () => {
  it('separates legacy series from the new browser format but not fetch series', () => {
    expect(sameComparisonContext(series(), series(2))).toBe(false);
    expect(sameComparisonContext(series(2), series(2))).toBe(true);
    expect(metricsVersionFor('browser')).toBe(2);
    expect(metricsVersionFor('fetch')).toBe(1);
  });
  it('exports the version', () => {
    const item = { ...series(2), runs: [{ url: 'https://a.test' }] } as unknown as Series;
    expect(historyCsv([item], [])).toContain('metricsVersion');
  });
});

describe('HTTP status aggregation', () => {
  it('never interpolates and does not hide errors', () => {
    expect(aggregateStatus([200, 200, 500])).toBe(500);
    expect(aggregateStatus([200, 204, 200])).toBe(200);
    expect(aggregateStatus([])).toBeUndefined();
    const runs = [200, 404].map(status => ({ url: 'u', metrics: { totalMs: 1, status } })) as TestRun[];
    expect(summarize(runs, 'p50')?.status).toBe(404);
  });
});

describe('noise tolerance', () => {
  it('keeps deltas within the spread neutral', () => {
    const before = [900, 950, 1000, 1050, 1100];
    const after = [930, 980, 1030, 1080, 1130];
    const tolerance = noiseTolerance('totalMs', before, after, 1000);
    expect(tolerance).toBe(50);
    expect(comparisonTone(1030, 1000, tolerance)).toBe('unchanged');
    expect(comparisonTone(1100, 1000, tolerance)).toBe('worse');
    expect(comparisonTone(900, 1000, tolerance)).toBe('better');
  });
  it('applies floors and a wider band for few samples', () => {
    expect(noiseTolerance('cls', [0, 0, 0, 0, 0], [0, 0, 0, 0, 0])).toBe(0.01);
    expect(noiseTolerance('totalMs', [1000], [1040], 1000)).toBe(50);
  });
});

describe('per-URL artifacts', () => {
  it('returns the artifact of the requested URL, including diagnostic traces', () => {
    const art = (kind: string, content: string) => ({ kind, content, filename: '', mimeType: '' });
    const item = { runs: [{ url: 'a', artifacts: [art('har', 'A')] }, { url: 'b', artifacts: [art('har', 'B')] }], diagnostics: [{ url: 'b', artifacts: [art('trace', 'T')] }] } as unknown as Series;
    expect(artifactByKind(item, 'har', 'b')?.content).toBe('B');
    expect(artifactByKind(item, 'trace', 'b')?.content).toBe('T');
    expect(artifactByKind(item, 'trace', 'a')).toBeUndefined();
  });
});
