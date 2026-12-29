import type { DeckCard } from "../core/cards";
import { cardStatuses, type StateOf, type UpscaleStatus } from "../core/upscale";
import { WAND } from "./IconButton";

export const STATUS_WORDS: Record<UpscaleStatus, string> = {
  none: "Not upscaled",
  waiting: "Waiting to upscale",
  working: "Upscaling",
  upscaled: "Upscaled",
  sharp: "Already sharp",
  original: "Original kept",
  failed: "Upscaling failed",
};

const CHECK = "M12.5 18l3.5 3.5 6.5-7.5";

/** Each status has its own shape, so nobody has to tell the colors apart. */
const SHAPES: Record<UpscaleStatus, string> = {
  none: "M16.5 15.5l6 6M22.5 15.5l-6 6",
  waiting: "M7 12h.01M12 12h.01M17 12h.01",
  working: "M12 7v5l3 3",
  upscaled: CHECK,
  sharp: CHECK,
  original: "M8 7h8v10H8z",
  failed: "M12 7v6M12 16.5h.01",
};

/** These go beside a wand. The others go on a disk. */
const WITH_WAND: readonly UpscaleStatus[] = ["none", "upscaled", "sharp"];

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
  const hasWand = WITH_WAND.includes(status);
  return (
    <svg className="upscale-mark" data-status={status} viewBox="0 0 24 24" aria-hidden="true" {...place}>
      {hasWand ? (
        <>
          <path className="halo" d={`${WAND}${SHAPES[status]}`} />
          <path className="wand" d={WAND} />
        </>
      ) : (
        <circle cx="12" cy="12" r="11" />
      )}
      <path className={hasWand ? "verdict" : undefined} d={SHAPES[status]} />
    </svg>
  );
}
