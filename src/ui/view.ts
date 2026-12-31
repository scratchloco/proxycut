export const VIEWS = { simple: "Simple", advanced: "Advanced" } as const;
export type View = keyof typeof VIEWS;

/** Kept in this browser, like the theme. */
const KEY = "proxycut-view";

/** Null when this browser has no view yet. */
export function savedView(): View | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "simple" || saved === "advanced" ? saved : null;
  } catch {
    // Blocked storage only means that the choice is not remembered.
    return null;
  }
}

export function saveView(view: View): void {
  try {
    localStorage.setItem(KEY, view);
  } catch (problem) {
    console.error(problem);
  }
}
