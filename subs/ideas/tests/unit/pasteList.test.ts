import { describe, expect, it } from 'vitest';
import { generateStepId, parseDurationMin, parseMaterialList, parseStepList } from '../../src/lib/pasteList';

function counter() {
  let n = 0;
  return () => `id${++n}`;
}

describe('parseDurationMin', () => {
  it.each([
    ['45m', 45],
    ['45 min', 45],
    ['1h', 60],
    ['1h30', 90],
    ['1h 30m', 90],
    ['1.5h', 90],
    ['2 hrs', 120],
  ])('%s -> %i', (text, mins) => {
    expect(parseDurationMin(text)).toBe(mins);
  });
  it('rejects non-durations', () => {
    expect(parseDurationMin('soon')).toBeNull();
    expect(parseDurationMin('3')).toBeNull();
  });
});

describe('parseStepList', () => {
  it('parses the design example', () => {
    const { rows, warnings } = parseStepList(
      'Cut\nSand\nPrime two coats Kilz \u00b7 45m \u00b7 outdoor \u00b7 cure 4h \u00b7 after 2',
      [],
      counter(),
    );
    expect(warnings).toEqual([]);
    expect(rows[2]).toMatchObject({
      title: 'Prime two coats Kilz',
      est_min: 45,
      location: 'outdoor',
      cure_hours: 4,
      depends_on: ['id2'],
    });
  });

  it('omits fields that are not stated (stay defaulted)', () => {
    const { rows } = parseStepList('Just a title', [], counter());
    expect(Object.keys(rows[0]).sort()).toEqual(['step_id', 'title']);
  });

  it('resolves ordinals against existing rows first', () => {
    const { rows } = parseStepList('Paint | after 1', ['existing-a', 'existing-b'], counter());
    expect(rows[0].depends_on).toEqual(['existing-a']);
  });

  it('after 99 is dropped with a warning', () => {
    const { rows, warnings } = parseStepList('Paint | after 99', [], counter());
    expect(rows[0].depends_on).toBeUndefined();
    expect(warnings[0]).toMatch(/after 99/);
  });

  it('after pointing at itself is dropped with a warning', () => {
    const { rows, warnings } = parseStepList('Paint | after 1', [], counter());
    expect(rows[0].depends_on).toBeUndefined();
    expect(warnings).toHaveLength(1);
  });

  it('supports several ordinals', () => {
    const { rows } = parseStepList('A\nB\nC | after 1,2', [], counter());
    expect(rows[2].depends_on).toEqual(['id1', 'id2']);
  });

  it('keeps an ambiguous token in the title and flags it', () => {
    const { rows, warnings } = parseStepList('Glue | whenever', [], counter());
    expect(rows[0].title).toBe('Glue \u00b7 whenever');
    expect(warnings).toHaveLength(1);
  });

  it('reads confidence, h-m durations and strips list markers; skips blank lines', () => {
    const { rows } = parseStepList('- Sand \u00b7 1h30 \u00b7 low\n\n2. Wipe \u00b7 either', [], counter());
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ title: 'Sand', est_min: 90, estimate_confidence: 'low' });
    expect(rows[1]).toMatchObject({ title: 'Wipe', location: 'either' });
  });

  it('generates 32-hex ids by default', () => {
    expect(generateStepId()).toMatch(/^[0-9a-f]{32}$/);
    expect(parseStepList('x').rows[0].step_id).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('parseMaterialList', () => {
  it('reads names with optional Have / To buy', () => {
    const { rows, warnings } = parseMaterialList('- Kilz primer \u00b7 to buy\nScrews | have\nGlue');
    expect(warnings).toEqual([]);
    expect(rows).toEqual([
      { name: 'Kilz primer', status: 'to_buy' },
      { name: 'Screws', status: 'have' },
      { name: 'Glue' },
    ]);
  });
});
