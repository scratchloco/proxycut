import type { Rect } from "./sheet";

/** Black shapes and words, in millimetres from the top left of the page. Words are centred on x. */
export interface Drawing {
  rects: Rect[];
  /** White shapes, drawn over the art. */
  whiteRects?: Rect[];
  texts: { x: number; y: number; size: number; value: string }[];
}
