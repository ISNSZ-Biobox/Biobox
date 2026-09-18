export const KINDS = ['molecule', 'concept', 'case', 'resource', 'help'] as const;
export type Kind = (typeof KINDS)[number];

export const LEVELS = ['SL', 'HL', 'BOTH'] as const;
export type Level = (typeof LEVELS)[number];

export const RESOURCE_KINDS = ['book', 'practice', 'article'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const FILE_KINDS = ['molecule', 'concept', 'case', 'resource', 'help'] as const;

export const COMMON_FIELDS = ['title', 'slug', 'kind', 'author', 'updatedAt', 'sample'] as const;
export const TERM_FIELDS = [
  'units',
  'level',
  'tags',
  'sources',
  'exampleQ',
  'image',
  'imageAlt',
  'caption',
] as const;

export const ALLOWED_FIELDS: Record<Kind, readonly string[]> = {
  molecule: [...COMMON_FIELDS, ...TERM_FIELDS, 'type', 'functions', 'subtype'],
  concept: [...COMMON_FIELDS, ...TERM_FIELDS, 'category'],
  case: [...COMMON_FIELDS, ...TERM_FIELDS],
  resource: [...COMMON_FIELDS, 'resourceKind', 'url', 'why'],
  help: [...COMMON_FIELDS, 'order'],
};

export const BODY_BLOCKS: Record<Kind, readonly string[]> = {
  molecule: ['Definition', 'Diagram'],
  concept: ['Definition', 'Diagram'],
  case: ['Definition', 'Diagram', 'Background', 'Mechanism', 'Evidence'],
  resource: [],
  help: ['Answer'],
};

export const TERM_KINDS: readonly Kind[] = ['molecule', 'concept', 'case'];

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MAX_LENGTH = 60;
export const TITLE_MAX_LENGTH = 120;
export const SOURCE_LABEL_MAX_LENGTH = 200;
export const WHY_MAX_LENGTH = 200;
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'] as const;
export const SAMPLE_SLUG_PREFIX = 'sample-';
export const SAMPLE_MAX_COUNT = 10;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface Source {
  label: string;
  url?: string;
}

export interface ExampleQ {
  question: string;
  answer: string;
}

export interface TaxonomyUnit {
  slug: string;
  title: string;
  order: number;
  overview: string;
}

export interface TaxonomyMoleculeType {
  key: string;
  subtypes: string[];
}

export interface Taxonomy {
  units: TaxonomyUnit[];
  moleculeTypes: TaxonomyMoleculeType[];
  functions: string[];
  conceptCategories: string[];
  tags: string[];
  levels: string[];
  resourceKinds: string[];
  classes: unknown[];
  isEmpty: boolean;
}

export interface Entry {
  path: string;
  kind: Kind;
  slug: string;
  title: string;
  author: string;
  updatedAt: string;
  sample: boolean;
  units: string[];
  level: Level | null;
  tags: string[];
  sources: Source[];
  exampleQ: ExampleQ | null;
  image: string | null;
  imageAlt: string | null;
  caption: string | null;
  type: string | null;
  subtype: string | null;
  functions: string[];
  category: string | null;
  resourceKind: ResourceKind | null;
  url: string | null;
  why: string | null;
  order: number | null;
  blocks: Record<string, string>;
  definition: string;
}
