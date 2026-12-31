import { facesOf, type DeckCard } from "../core/cards";
import type { UpscalerId } from "../core/upscale";
import type { Upscaler } from "./useUpscaler";

interface UpscalerInfo {
  name: string;
  hint: string;
  model: string;
  licenseUrl: string;
}

export const UPSCALERS: Readonly<Record<UpscalerId, UpscalerInfo>> = {
  general: {
    name: "Smooth art",
    hint: "Removes the printed dots from the art. Letters can get a faint pale glow.",
    model: "Real-ESRGAN",
    licenseUrl: "/upscaling-model-license.txt",
  },
  winky: {
    name: "Crisp text",
    hint: "Cleaner letters, and colors closer to the scan. The printed dots in the art stay visible.",
    model: "WinkyUpscaler 2",
    licenseUrl: "/winky-model-license.txt",
  },
};

/** The name of the upscaler that made a card's art, if it is not the chosen one. */
export function madeByOther(card: DeckCard, { id, stateOf, artOf }: Pick<Upscaler, "id" | "stateOf" | "artOf">): string | null {
  if (card.keepOriginal) return null;
  const other = facesOf(card)?.find((face) => stateOf(face) === "upscaled" && artOf(face).uses !== id);
  return other ? UPSCALERS[artOf(other).uses].name : null;
}

/** Kept in this browser, because the upscaled pictures are too. The app's first name stays, so choices are kept. */
const KEY = "proxymoxy-upscaler";

export function savedUpscaler(): UpscalerId {
  try {
    return localStorage.getItem(KEY) === "winky" ? "winky" : "general";
  } catch {
    // Blocked storage only means that the choice is not remembered.
    return "general";
  }
}

export function saveUpscaler(id: UpscalerId): void {
  try {
    localStorage.setItem(KEY, id);
  } catch (problem) {
    console.error(problem);
  }
}
