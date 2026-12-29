import { useId, useRef, useState } from "react";
import type { CardFace } from "../core/cards";
import { readPicture } from "./readPicture";

interface CardBackFieldProps {
  cardBack: CardFace | null;
  onChange: (face: CardFace | null) => void;
}

export function CardBackField({ cardBack, onChange }: CardBackFieldProps) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const choose = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setError(null);
    const picture = await readPicture(file);
    if (picture) onChange({ name: "your card back", previewUrl: picture.url, printUrl: picture.url, bleed: 0 });
    else setError(`${file.name} could not be opened as an image. Try a PNG or JPEG.`);
    // Lets the same file be chosen again after it is removed.
    if (input.current) input.current.value = "";
  };

  return (
    <>
      <div className="field">
        <label htmlFor={id} className="visually-hidden">
          Card back image (optional)
        </label>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/*"
          aria-describedby={`${id}-hint ${id}-error`}
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        <p id={`${id}-hint`} className="hint">
          {cardBack
            ? "Your image prints behind every card that has no back of its own."
            : "Backs are off. Adding an image makes every sheet two-sided."}
        </p>
        <p id={`${id}-error`} role="alert" className="error">
          {error}
        </p>
      </div>
      {cardBack && (
        <div>
          <button
            type="button"
            onClick={() => {
              onChange(null);
              input.current?.focus();
            }}
          >
            Remove card back
          </button>
        </div>
      )}
    </>
  );
}
