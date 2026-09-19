import { LEVELS, RESOURCE_KINDS, type Kind } from '../content-engine/types.ts';
import type { ReferenceBundle } from '../content-engine/reference.ts';

export type Control =
  | 'hidden'
  | 'readonly'
  | 'text'
  | 'textarea'
  | 'sources'
  | 'select'
  | 'radio'
  | 'checkboxGroup'
  | 'number'
  | 'exampleQ'
  | 'file';

export type OptionSource =
  | 'units'
  | 'tags'
  | 'functions'
  | 'moleculeTypes'
  | 'subtypes'
  | 'conceptCategories'
  | 'levels'
  | 'resourceKinds';

export interface FieldSpec {
  name: string;
  label: string;
  control: Control;
  required: boolean;
  lockedOnEdit?: boolean;
  optionsFrom?: OptionSource;
  maxLength?: number;
}

const COMMON: readonly FieldSpec[] = [
  { name: 'title', label: 'Title', control: 'text', required: true, maxLength: 120 },
  { name: 'slug', label: 'Slug', control: 'text', required: true, lockedOnEdit: true },
  { name: 'kind', label: 'Kind', control: 'hidden', required: true },
];

const TERM: readonly FieldSpec[] = [
  { name: 'units', label: 'Units', control: 'checkboxGroup', required: true, optionsFrom: 'units' },
  { name: 'level', label: 'Level', control: 'radio', required: true, optionsFrom: 'levels' },
  { name: 'tags', label: 'Tags', control: 'checkboxGroup', required: true, optionsFrom: 'tags' },
  { name: 'sources', label: 'Sources', control: 'sources', required: true },
  { name: 'exampleQ', label: 'Example question', control: 'exampleQ', required: true },
  { name: 'image', label: 'Image', control: 'file', required: false },
  { name: 'imageAlt', label: 'Image alt text', control: 'text', required: false },
  { name: 'caption', label: 'Caption', control: 'text', required: false },
];

export const FIELD_SCHEMA: Record<Kind, readonly FieldSpec[]> = {
  molecule: [
    ...COMMON,
    ...TERM,
    { name: 'type', label: 'Type', control: 'select', required: true, optionsFrom: 'moleculeTypes' },
    { name: 'functions', label: 'Functions', control: 'checkboxGroup', required: true, optionsFrom: 'functions' },
    { name: 'subtype', label: 'Subtype', control: 'select', required: false, optionsFrom: 'subtypes' },
  ],
  concept: [
    ...COMMON,
    ...TERM,
    { name: 'category', label: 'Category', control: 'select', required: true, optionsFrom: 'conceptCategories' },
  ],
  case: [...COMMON, ...TERM],
  resource: [
    ...COMMON,
    { name: 'resourceKind', label: 'Resource kind', control: 'select', required: true, optionsFrom: 'resourceKinds' },
    { name: 'url', label: 'URL', control: 'text', required: true },
    { name: 'why', label: 'Why', control: 'text', required: true, maxLength: 200 },
  ],
  help: [...COMMON, { name: 'order', label: 'Order', control: 'number', required: true }],
};

export interface FieldOptions {
  units: string[];
  tags: string[];
  functions: string[];
  moleculeTypes: string[];
  subtypes: string[];
  conceptCategories: string[];
  levels: readonly string[];
  resourceKinds: readonly string[];
}

export function buildOptions(
  reference: ReferenceBundle,
  selectedType: string | null,
): FieldOptions {
  return {
    units: [...reference.units],
    tags: [...reference.tags],
    functions: [...reference.functions],
    moleculeTypes: [...reference.moleculeTypeSubtypes.keys()],
    subtypes: selectedType === null ? [] : (reference.moleculeTypeSubtypes.get(selectedType) ?? []),
    conceptCategories: [...reference.conceptCategories],
    levels: LEVELS,
    resourceKinds: RESOURCE_KINDS,
  };
}
