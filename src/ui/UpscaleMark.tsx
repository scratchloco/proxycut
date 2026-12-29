import type { DeckCard } from "../core/cards";
import { cardStatuses, type StateOf, type UpscaleStatus } from "../core/upscale";

export const STATUS_WORDS: Record<UpscaleStatus, string> = {
  none: "Not upscaled",
  waiting: "Waiting to upscale",
  working: "Upscaling",
  upscaled: "Upscaled",
  sharp: "Already sharp",
  original: "Original kept",
  failed: "Upscaling failed",
};

/** Each status has its own shape, so nobody has to tell the colors apart. */
const SHAPES: Record<UpscaleStatus, string> = {
  none: "M7 12h10",
  waiting: "M7 12h.01M12 12h.01M17 12h.01",
  working: "M12 7v5l3 3",
  upscaled: "M7 12.5l3.5 3.5L17 9",
  sharp: "M7 12.5l3.5 3.5L17 9",
  original: "M8 7h8v10H8z",
  failed: "M12 7v6M12 16.5h.01",
};

/** The status of a whole card, in words. Names the sides when they differ. */
export function statusWords(card: DeckCard, stateOf: StateOf): string {
  const [front, back] = cardStatuses(card, stateOf);
  if (!front) return "";
  if (!back || back === front) return STATUS_WORDS[front];
  return `Front: ${STATUS_WORDS[front]}. Back: ${STATUS_WORDS[back]}`;
}

/** The status that needs attention most, for the places that only have room for one. */
export function mainStatus(statuses: readonly UpscaleStatus[]): UpscaleStatus | null {
  const order: UpscaleStatus[] = ["failed", "working", "waiting", "none", "original", "upscaled", "sharp"];
  return order.find((status) => statuses.includes(status)) ?? null;
}

interface UpscaleMarkProps {
  status: UpscaleStatus;
  /** Where to draw it inside another drawing. */
  place?: { x: number; y: number; width: number; height: number };
}

export function UpscaleMark({ status, place }: UpscaleMarkProps) {
  return (
    <svg className="upscale-mark" data-status={status} viewBox="0 0 24 24" aria-hidden="true" {...place}>
      <circle cx="12" cy="12" r="11" />
      <path d={SHAPES[status]} />
    </svg>
  );
}
