import type { UpscalerId } from "../core/upscale";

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

/** Kept in this browser, because the upscaled pictures are too. */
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
