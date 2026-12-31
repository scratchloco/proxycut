export const THEMES = { device: "Same as this device", light: "Light", dark: "Dark" } as const;
export type Theme = keyof typeof THEMES;

/** Kept apart from the decks so that it can be read before the first screen is drawn. The app's first name stays, so choices are kept. */
const KEY = "proxymoxy-theme";

export function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "device";
  } catch {
    // Blocked storage only means that the choice is not remembered.
    return "device";
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
}

export function saveTheme(theme: Theme): void {
  applyTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch (problem) {
    console.error(problem);
  }
}
