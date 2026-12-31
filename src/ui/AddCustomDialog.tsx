import { useId, useRef, useState } from "react";
import { cardName, type DeckCard } from "../core/cards";
import { customCard, pictureWarnings, type Picture } from "../core/customCard";
import { MAX_COPIES } from "../core/deck";
import type { SheetSettings } from "../core/sheet";
import { CardImage } from "./CardImage";
import { readPicture } from "./readPicture";
import { Modal } from "./Modal";

interface AddCustomDialogProps {
  sheet: SheetSettings;
  /** A card in the deck that needs a picture. Without one, this adds a new card. */
  card?: DeckCard;
  /** Offers to keep the card in the person's account too. */
  canKeep: boolean;
  onAdd: (card: DeckCard, quantity: number, keep: boolean) => void;
  onClose: () => void;
}

/** An eighth of an inch, which most card printers ask for. */
const USUAL_BLEED = 3.175;

export function AddCustomDialog({ sheet, card, canKeep, onAdd, onClose }: AddCustomDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const frontInput = useRef<HTMLInputElement>(null);
  const [front, setFront] = useState<Picture | null>(null);
  const [back, setBack] = useState<Picture | null>(null);
  const [name, setName] = useState(card ? cardName(card) : "");
  const [hasBleed, setHasBleed] = useState(false);
  const [bleedSize, setBleedSize] = useState(USUAL_BLEED);
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { width, height, cornerRadius } = sheet.card;
  const bleed = hasBleed && Number.isFinite(bleedSize) ? bleedSize : 0;

  const choose = async (file: File | undefined, side: "front" | "back"): Promise<void> => {
    const set = side === "front" ? setFront : setBack;
    setError(null);
    if (!file) return set(null);
    const picture = await readPicture(file);
    set(picture);
    if (!picture) setError(`${file.name} could not be opened as an image. Try a PNG or JPEG.`);
    else if (side === "front" && !name) setName(file.name.replace(/\.[^.]+$/, ""));
  };

  return (
    <Modal ref={dialog} className="move-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{card ? `Add a picture of ${cardName(card)}` : "Add a custom card"}</h2>
      {card && <p>Every copy of this card uses it. A re-sync keeps your picture.</p>}
      <form
        className="custom-form"
        data-keep-open={edited ? "this card is not added yet" : undefined}
        onChange={() => setEdited(true)}
        onSubmit={(event) => {
          event.preventDefault();
          if (!front) {
            setError("Choose a front image first.");
            frontInput.current?.focus();
            return;
          }
          const form = new FormData(event.currentTarget);
          const made = customCard(crypto.randomUUID(), name.trim(), front, back, bleed);
          onAdd(made, Number(form.get("quantity")), form.has("keep"));
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-front`}>Front image</label>
          <input
            ref={frontInput}
            id={`${id}-front`}
            type="file"
            accept="image/*"
            aria-describedby={`${id}-error`}
            onChange={(event) => void choose(event.target.files?.[0], "front")}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-back`}>Back image (optional)</label>
          <input
            id={`${id}-back`}
            type="file"
            accept="image/*"
            aria-describedby={`${id}-error`}
            onChange={(event) => void choose(event.target.files?.[0], "back")}
          />
        </div>
        <p id={`${id}-error`} role="alert" className="error">
          {error}
        </p>
        {(front ?? back) && (
          <div className="custom-previews">
            {[front, back].map(
              (picture, i) =>
                picture && (
                  <svg key={i} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={i === 0 ? "Front, as cut" : "Back, as cut"}>
                    <clipPath id={`${id}-clip-${i}`}>
                      <rect width={width} height={height} rx={cornerRadius} />
                    </clipPath>
                    <CardImage
                      face={{ name, previewUrl: picture.url, printUrl: picture.url, bleed }}
                      rect={{ x: 0, y: 0, width, height }}
                      clipPath={`url(#${id}-clip-${i})`}
                    />
                  </svg>
                ),
            )}
          </div>
        )}
        <div role="status">
          {front && pictureWarnings(front, bleed, sheet.card).map((text) => <p key={text}>Front: {text}</p>)}
          {back && pictureWarnings(back, bleed, sheet.card).map((text) => <p key={text}>Back: {text}</p>)}
        </div>
        <div>
          <label className="field-inline">
            <input type="checkbox" checked={hasBleed} onChange={(event) => setHasBleed(event.target.checked)} />
            The image already has bleed
          </label>
          {hasBleed && (
            <div className="field">
              <label htmlFor={`${id}-bleed`}>Bleed on each side, in millimeters</label>
              <input
                id={`${id}-bleed`}
                type="number"
                min={0}
                max={10}
                step="any"
                required
                defaultValue={USUAL_BLEED}
                onChange={(event) => setBleedSize(event.target.valueAsNumber)}
              />
            </div>
          )}
        </div>
        {!card && (
          <>
            <div className="field">
              <label htmlFor={`${id}-name`}>Name</label>
              <input
                id={`${id}-name`}
                type="text"
                required
                pattern=".*\S.*"
                title="At least one letter or number"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-quantity`}>Copies</label>
              <input id={`${id}-quantity`} name="quantity" type="number" min={1} max={MAX_COPIES} required defaultValue={1} />
            </div>
          </>
        )}
        {canKeep && (
          <label className="field-inline">
            <input type="checkbox" name="keep" defaultChecked />
            Also save it to My cards, to print again without this deck
          </label>
        )}
        <div className="dialog-actions">
          <button type="submit" className="primary">
            {card ? "Use this picture" : "Add card"}
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
