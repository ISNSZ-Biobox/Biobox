import type { ReferenceBundle } from '../content-engine/reference.ts';
import type { Entry } from '../content-engine/types.ts';

export interface MoleculeFilterState {
  type: string | null;
  subtype: string | null;
  unit: string | null;
  function: string | null;
}

export interface ConceptFilterState {
  unit: string | null;
  category: string | null;
}

function firstValid(url: URL, name: string, values: Set<string>): string | null {
  for (const value of url.searchParams.getAll(name)) {
    if (value !== '' && values.has(value)) return value;
  }
  return null;
}

export function parseMoleculeFilters(url: URL, reference: ReferenceBundle): MoleculeFilterState {
  const type = firstValid(url, 'type', new Set(reference.moleculeTypeSubtypes.keys()));
  const subtypeValues = type === null ? new Set<string>() : new Set(reference.moleculeTypeSubtypes.get(type) ?? []);
  const subtype = firstValid(url, 'subtype', subtypeValues);

  return {
    type,
    subtype,
    unit: firstValid(url, 'unit', reference.units),
    function: firstValid(url, 'function', reference.functions),
  };
}

export function parseConceptFilters(url: URL, reference: ReferenceBundle): ConceptFilterState {
  return {
    unit: firstValid(url, 'unit', reference.units),
    category: firstValid(url, 'category', reference.conceptCategories),
  };
}

export function filterMolecules(entries: Entry[], state: MoleculeFilterState): Entry[] {
  return entries.filter(
    (entry) =>
      (state.type === null || entry.type === state.type) &&
      (state.subtype === null || entry.subtype === state.subtype) &&
      (state.unit === null || entry.units.includes(state.unit)) &&
      (state.function === null || entry.functions.includes(state.function)),
  );
}

export function filterConcepts(entries: Entry[], state: ConceptFilterState): Entry[] {
  return entries.filter(
    (entry) =>
      (state.unit === null || entry.units.includes(state.unit)) &&
      (state.category === null || entry.category === state.category),
  );
}
