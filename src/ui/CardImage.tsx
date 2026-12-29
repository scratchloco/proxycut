import type { CardFace } from "../core/cards";
import type { Rect } from "../core/sheet";

interface CardImageProps {
  face: CardFace;
  /** The finished card, in the drawing's millimetres. */
  rect: Rect;
  clipPath?: string;
}

/** Card art inside an SVG. A custom picture's own bleed reaches past the card, and extra art is cropped evenly. */
export function CardImage({ face, rect, clipPath }: CardImageProps) {
  const bleed = face.bleed ?? 0;
  return (
    <image
      x={rect.x - bleed}
      y={rect.y - bleed}
      width={rect.width + 2 * bleed}
      height={rect.height + 2 * bleed}
      href={face.previewUrl}
      preserveAspectRatio={face.bleed === undefined ? "none" : "xMidYMid slice"}
      clipPath={clipPath}
    />
  );
}
