import { describe, expect, it } from 'vitest';
import type { Entry } from '../../src/content-engine/types.ts';
import {
  filterConcepts,
  filterMolecules,
  parseConceptFilters,
  parseMoleculeFilters,
} from '../../src/server/filters.ts';
import { reference } from '../helpers.ts';

function molecule(slug: string, values: Partial<Entry> = {}): Entry {
  return {
    kind: 'molecule',
    slug,
    title: slug,
    type: 'lipid',
    subtype: 'phospholipid',
    units: ['unit-placeholder'],
    functions: ['energy'],
    ...values,
  } as Entry;
}

function concept(slug: string, values: Partial<Entry> = {}): Entry {
  return {
    kind: 'concept',
    slug,
    title: slug,
    units: ['unit-placeholder'],
    category: 'ecology',
    ...values,
  } as Entry;
}

describe('molecule filters', () => {
  it('parses legal values from URL', () => {
    const url = new URL(
      'https://example.test/molecules?type=lipid&subtype=phospholipid&unit=unit-placeholder&function=energy',
    );

    expect(parseMoleculeFilters(url, reference())).toEqual({
      type: 'lipid',
      subtype: 'phospholipid',
      unit: 'unit-placeholder',
      function: 'energy',
    });
  });

  it('ignores unknown values and keeps other legal values', () => {
    const url = new URL('https://example.test/molecules?type=unknown&unit=unit-placeholder&subtype=phospholipid');

    expect(parseMoleculeFilters(url, reference())).toEqual({
      type: null,
      subtype: null,
      unit: 'unit-placeholder',
      function: null,
    });
  });

  it('only accepts subtype from the selected type and hides subtype for empty types', () => {
    const carbUrl = new URL('https://example.test/molecules?type=carb&subtype=phospholipid');
    const missingTypeUrl = new URL('https://example.test/molecules?subtype=phospholipid');

    expect(parseMoleculeFilters(carbUrl, reference())).toMatchObject({ type: 'carb', subtype: null });
    expect(parseMoleculeFilters(missingTypeUrl, reference())).toMatchObject({ type: null, subtype: null });
  });

  it('uses the first legal repeated value', () => {
    const url = new URL('https://example.test/molecules?type=unknown&type=lipid&type=carb');

    expect(parseMoleculeFilters(url, reference()).type).toBe('lipid');
  });

  it('applies all molecule filters with AND semantics', () => {
    const entries = [
      molecule('match'),
      molecule('wrong-subtype', { subtype: 'steroid' }),
      molecule('wrong-function', { functions: ['signaling'] }),
      molecule('wrong-type', { type: 'carb', subtype: null }),
    ];

    expect(
      filterMolecules(entries, {
        type: 'lipid',
        subtype: 'phospholipid',
        unit: 'unit-placeholder',
        function: 'energy',
      }).map((entry) => entry.slug),
    ).toEqual(['match']);
  });
});

describe('concept filters', () => {
  it('parses legal values and ignores unknown values', () => {
    const url = new URL('https://example.test/concepts?unit=unknown&category=ecology');

    expect(parseConceptFilters(url, reference())).toEqual({ unit: null, category: 'ecology' });
  });

  it('applies unit and category with AND semantics', () => {
    const entries = [
      concept('match'),
      concept('wrong-category', { category: 'physiology' }),
      concept('wrong-unit', { units: ['other-unit'] }),
    ];

    expect(
      filterConcepts(entries, { unit: 'unit-placeholder', category: 'ecology' }).map((entry) => entry.slug),
    ).toEqual(['match']);
  });
});
