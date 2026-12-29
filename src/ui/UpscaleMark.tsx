import { useId } from "react";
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

const EYE = "M2 12C4.6 7.2 8 5 12 5S19.4 7.2 22 12C19.4 16.8 16 19 12 19S4.6 16.8 2 12z";

/** Each status has its own shape, so nobody has to tell the colors apart. The eye of `none` is blurry. */
const SHAPES: Record<UpscaleStatus, string> = {
  none: EYE,
  waiting: "M7 12h.01M12 12h.01M17 12h.01",
  working: "M12 7v5l3 3",
  upscaled: EYE,
  sharp: EYE,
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
  const blur = useId();
  const isBlurry = status === "none";
  const isEye = SHAPES[status] === EYE;
  return (
    <svg className="upscale-mark" data-status={status} viewBox="0 0 24 24" aria-hidden="true" {...place}>
      {isBlurry && (
        <filter id={blur} filterUnits="userSpaceOnUse" x="-4" y="-4" width="32" height="32" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
      )}
      {!isEye && <circle cx="12" cy="12" r="11" />}
      <g filter={isBlurry ? `url(#${blur})` : undefined}>
        <path d={SHAPES[status]} />
        {isEye && <circle className="pupil" cx="12" cy="12" r={isBlurry ? 4 : 3.4} />}
      </g>
    </svg>
  );
}
