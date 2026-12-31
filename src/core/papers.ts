import { LETTER_SHEET, withLayout, type Cutting, type SheetSettings } from "./sheet";

/** Everything that depends on the paper: how it prints, how it cuts and how its backs line up. */
export interface Paper {
  id: string;
  name: string;
  /** The person's own reminder of their printer and blade settings. */
  notes: string;
  /** For the way of cutting in use. */
  sheet: SheetSettings;
  /** For the other way of cutting, once it has been used. */
  resting?: SheetSettings;
}

export interface Papers {
  /** Never empty. */
  list: readonly [Paper, ...Paper[]];
  activeId: string;
}

export const STARTING_PAPERS: Papers = {
  list: [
    { id: "gloss", name: "Gloss photo paper", notes: "", sheet: LETTER_SHEET },
    { id: "matte", name: "Matte paper, laminated", notes: "", sheet: LETTER_SHEET },
  ],
  activeId: "gloss",
};

export const activePaper = ({ list, activeId }: Papers): Paper => list.find((p) => p.id === activeId) ?? list[0];

/** Changes the paper in use. */
export function withPaper(papers: Papers, change: Partial<Omit<Paper, "id">>): Papers {
  const { id } = activePaper(papers);
  const update = (paper: Paper): Paper => (paper.id === id ? { ...paper, ...change } : paper);
  const [first, ...others] = papers.list;
  return { ...papers, list: [update(first), ...others.map(update)] };
}

export const withSheet = (papers: Papers, sheet: SheetSettings): Papers => withPaper(papers, { sheet });

/**
 * Switches between the Cameo and cutting by hand. Each keeps its own settings, except for what depends
 * on the printer alone, and what prints the same either way: the alignment of the backs, the label in the
 * margin, and whether there is bleed.
 */
export function withCutting(papers: Papers, cutting: Cutting): Papers {
  const { sheet, resting } = activePaper(papers);
  if (sheet.cutting === cutting) return papers;
  const { labels, printBleed, back, portraitBack } = sheet;
  const next = resting ?? withLayout(sheet, { portrait: false, touching: false });
  return withPaper(papers, { sheet: { ...next, cutting, labels, printBleed, back, portraitBack }, resting: sheet });
}

/** Copies the paper in use under a new name, and switches to the copy. */
export function addPaper(papers: Papers, id: string): Papers {
  const paper = activePaper(papers);
  const [first, ...others] = papers.list;
  return { list: [first, ...others, { ...paper, id, name: `${paper.name}, copy` }], activeId: id };
}

/** Removes the paper in use, unless it is the only one. */
export function removePaper(papers: Papers): Papers {
  const { id } = activePaper(papers);
  const [first, ...others] = papers.list.filter((p) => p.id !== id);
  return first ? { list: [first, ...others], activeId: first.id } : papers;
}

/** Adds the papers from a backup that are not here yet. Nothing here changes, unless it was never touched. */
export function mergePapers(here: Papers, backup: Papers): Papers {
  if (here === STARTING_PAPERS) return backup;
  const known = new Set(here.list.map((p) => p.id));
  const added = backup.list.filter((p) => !known.has(p.id));
  const [first, ...others] = here.list;
  return added.length === 0 ? here : { ...here, list: [first, ...others, ...added] };
}
