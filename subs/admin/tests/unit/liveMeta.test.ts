import { describe, expect, it } from 'vitest';
import { liveMeta } from '../../src/lib/liveMeta';

describe('liveMeta', () => {
  it('items: formatted total, neutral', () => {
    expect(liveMeta('items', { items: { total_items: 1234 } })).toEqual({ label: '1,234 items' });
  });
  it('workbench: active count, zero is real data', () => {
    expect(liveMeta('workbench', { workbench: { active: 5 } })).toEqual({ label: '5 active' });
    expect(liveMeta('workbench', { workbench: { active: 0 } })).toEqual({ label: '0 active' });
  });
  it('workbench: sums active across seasons when present', () => {
    expect(
      liveMeta('workbench', { workbench: { seasons: { off_season: { active: 0 }, halloween: { active: 1 }, christmas: { active: 2 } } } }),
    ).toEqual({ label: '3 active' });
  });
  it('maintenance: warning only when overdue > 0', () => {
    expect(liveMeta('maintenance', { maintenance: { records: { count: 3 } } })).toEqual({ label: '3 overdue', tone: 'warning' });
    expect(liveMeta('maintenance', { maintenance: { records: { count: 0 } } })).toEqual({ label: '0 overdue' });
  });
  it('inspector: danger only when open > 0', () => {
    expect(liveMeta('inspector', { inspector: { total_open: 7 } })).toEqual({ label: '7 open', tone: 'danger' });
    expect(liveMeta('inspector', { inspector: { total_open: 0 } })).toEqual({ label: '0 open' });
  });
  it('returns null when data is missing or failed', () => {
    expect(liveMeta('items', { items: null })).toBeNull();
    expect(liveMeta('workbench', {})).toBeNull();
    expect(liveMeta('maintenance', { maintenance: {} })).toBeNull();
    expect(liveMeta('inspector', { inspector: { total_open: undefined } })).toBeNull();
  });
  it('returns null for unknown or absent keys', () => {
    expect(liveMeta('ideas', {})).toBeNull();
    expect(liveMeta(undefined, {})).toBeNull();
  });
});
