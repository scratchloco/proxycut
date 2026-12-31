import type { View } from "./view";

export interface TourStep {
  /** A selector for what this step is about. */
  target: string;
  title: string;
  text: string;
}

export const OPENING_STEPS: readonly TourStep[] = [
  {
    target: ".get-deck .import-line",
    title: "Start with a deck",
    text: "Paste the link of a public Archidekt deck here, then choose Get Deck.",
  },
  {
    target: ".welcome > button.link",
    title: "Or bring a decklist",
    text: "For a deck from anywhere else, copy its list of cards and paste it here. The tour continues when your deck opens.",
  },
];

const ADVANCED_STEPS: readonly TourStep[] = [
  {
    target: ".card-list",
    title: "Your cards",
    text: "Every card is listed under the page it prints on. Change how many you print, pick other art, or remove a card. You can undo anything.",
  },
  {
    target: ".page",
    title: "Your pages",
    text: "These are the sheets that will print. Drag a card to move it to another spot or page. On a touch screen, hold it first.",
  },
  {
    target: '.toolbar [data-icon="upscale"]',
    title: "Sharper art",
    text: "Upscaling doubles the detail of the card pictures, on your own device. This step is optional.",
  },
  {
    target: '.toolbar [data-icon="settings"]',
    title: "Set up printing and cutting",
    text: "Choose Silhouette Cameo or Hand cut under Print format. Before your first deck, print the test sheet to check your printer.",
  },
  {
    target: '.toolbar [data-icon="print"]',
    title: "Get your PDF",
    text: "This makes the file to print. Print it at 100% with borderless off, then cut.",
  },
  {
    target: '.toolbar [data-icon="help"]',
    title: "Help is always here",
    text: "Find steps for printing and cutting, fixes for common problems, and this tour.",
  },
];

/** What the steps say in the Simple view, where it differs. */
const SIMPLE_TEXTS: Readonly<Record<string, string>> = {
  ".page": "These are the sheets that will print. Choose a card on a page to change or remove it.",
  '.toolbar [data-icon="settings"]':
    "Choose Silhouette Cameo or Hand cut under Print format, and print the test sheet before your first deck. To add, move or group cards, switch to the Advanced view here.",
};

/** The steps once a deck is open. Both views have everything that these point at. */
export const deckSteps = (view: View): readonly TourStep[] =>
  view === "advanced" ? ADVANCED_STEPS : ADVANCED_STEPS.map((step) => ({ ...step, text: SIMPLE_TEXTS[step.target] ?? step.text }));

/** Kept in this browser. Someone who took or skipped the tour is not offered it again. */
const KEY = "proxycut-tour";

export function hasSeenTour(): boolean {
  try {
    return localStorage.getItem(KEY) === "seen";
  } catch {
    // Blocked storage only means that the tour is offered again next time.
    return false;
  }
}

export function saveTourSeen(): void {
  try {
    localStorage.setItem(KEY, "seen");
  } catch (problem) {
    console.error(problem);
  }
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

type Size = Pick<Box, "width" | "height">;

/** Space around the text, and between it and what it is about. */
const SPACE = 14;

/**
 * Where the text of a step goes: under what it is about, or else above, right or left of it. When there is no
 * room on any side, it goes over the bottom of the screen. Without a target, it goes in the middle.
 */
export function placeText(target: Box | null, text: Size, screen: Size): Pick<Box, "top" | "left"> {
  const within = (value: number, size: number, room: number): number => Math.max(SPACE, Math.min(value, room - size - SPACE));
  const middle = { top: (screen.height - text.height) / 2, left: (screen.width - text.width) / 2 };
  if (!target) return middle;
  const bottom = target.top + target.height;
  const right = target.left + target.width;
  const left = within(target.left + (target.width - text.width) / 2, text.width, screen.width);
  const top = within(target.top + (target.height - text.height) / 2, text.height, screen.height);
  if (bottom + SPACE * 2 + text.height <= screen.height) return { top: bottom + SPACE, left };
  if (target.top - SPACE * 2 - text.height >= 0) return { top: target.top - SPACE - text.height, left };
  if (right + SPACE * 2 + text.width <= screen.width) return { top, left: right + SPACE };
  if (target.left - SPACE * 2 - text.width >= 0) return { top, left: target.left - SPACE - text.width };
  return { top: screen.height - text.height - SPACE, left: middle.left };
}
