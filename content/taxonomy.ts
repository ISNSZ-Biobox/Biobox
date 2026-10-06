/**
 * The fixed vocabularies for Biobox content.
 *
 * This is the ONE file to edit when the team agrees on new units, categories,
 * molecule types, functions or case-study issues. Every entry's frontmatter is
 * checked against these lists, so a typo ("Ecolgy") fails `pnpm validate:content`
 * instead of silently creating a new, messy filter value.
 *
 * Each item: `id` is what writers type in frontmatter (kebab-case), `label` is what
 * students see.
 */

export type TaxonomyItem = { id: string; label: string };

/** Topic groups. Placeholders until the team sends the final list. */
export const UNITS = [
  { id: "ecology", label: "Ecology" },
  { id: "cell-biology", label: "Cell Biology" },
  { id: "molecular-biology", label: "Molecular Biology" },
  { id: "genetics", label: "Genetics" },
  { id: "physiology", label: "Physiology" },
  { id: "evolution", label: "Evolution" },
] as const satisfies readonly TaxonomyItem[];

/** Field of biology. Applies to every entry type. */
export const CATEGORIES = [
  { id: "biochemistry", label: "Biochemistry" },
  { id: "cell-biology", label: "Cell biology" },
  { id: "ecology", label: "Ecology" },
  { id: "physiology", label: "Physiology" },
  { id: "genetics", label: "Genetics" },
  { id: "evolution", label: "Evolution" },
  { id: "conservation", label: "Conservation" },
] as const satisfies readonly TaxonomyItem[];

/** Molecules only. */
export const MOLECULE_TYPES = [
  { id: "carbohydrate", label: "Carbohydrate" },
  { id: "protein", label: "Protein" },
  { id: "lipid", label: "Lipid" },
  { id: "nucleic-acid", label: "Nucleic acid" },
  { id: "nucleotide", label: "Nucleotide" },
  { id: "pigment", label: "Pigment" },
  { id: "inorganic", label: "Inorganic" },
] as const satisfies readonly TaxonomyItem[];

/** Molecules only, optional finer grouping. */
export const SUBTYPES = [
  { id: "enzyme", label: "Enzyme" },
  { id: "hormone", label: "Hormone" },
  { id: "receptor", label: "Receptor" },
  { id: "cytokine", label: "Cytokine" },
  { id: "transport-protein", label: "Transport protein" },
  { id: "phospholipid", label: "Phospholipid" },
  { id: "monosaccharide", label: "Monosaccharide" },
  { id: "polysaccharide", label: "Polysaccharide" },
] as const satisfies readonly TaxonomyItem[];

/** Biological role. Any entry type may list several. */
export const FUNCTIONS = [
  { id: "energy", label: "Energy" },
  { id: "signaling", label: "Signaling" },
  { id: "transport", label: "Transport" },
  { id: "structure", label: "Structure" },
  { id: "movement", label: "Movement" },
  { id: "metabolism", label: "Metabolism" },
  { id: "immune", label: "Immune" },
  { id: "information", label: "Genetic information" },
  { id: "regulation", label: "Regulation" },
] as const satisfies readonly TaxonomyItem[];

/** Case studies only. */
export const ISSUES = [
  { id: "extinction", label: "Extinction" },
  { id: "invasive-species", label: "Invasive species" },
  { id: "pollution", label: "Pollution" },
  { id: "eutrophication", label: "Eutrophication" },
  { id: "habitat-loss", label: "Habitat loss" },
  { id: "conservation", label: "Conservation success" },
  { id: "keystone-species", label: "Keystone species" },
] as const satisfies readonly TaxonomyItem[];

/**
 * Required body sections per entry type, written as `<Section name="…">`.
 * Missing sections are reported as warnings by `pnpm validate:content`.
 */
export const REQUIRED_SECTIONS = {
  concept: ["Overview", "Key terms", "Process", "Diagram", "Exam tip"],
  molecule: ["Structure", "Function", "Where found"],
  "case-study": ["Background", "Cause", "Effects", "Outcome", "Key concepts"],
} as const;

export function ids<T extends readonly TaxonomyItem[]>(list: T) {
  return list.map((item) => item.id) as unknown as [T[number]["id"], ...T[number]["id"][]];
}

export function labelOf(list: readonly TaxonomyItem[], id: string | undefined): string | undefined {
  if (!id) return undefined;
  return list.find((item) => item.id === id)?.label ?? id;
}
