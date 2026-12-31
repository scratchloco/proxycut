import { useEffect, useId, useState } from "react";
import { cardName, facesOf, type CardFace, type DeckCard } from "../core/cards";
import { isSettled } from "../core/upscale";
import type { UpscaledStore } from "../storage/upscaled";
import { canUpscale } from "../upscale/engine";
import { PanelDialog } from "./PanelDialog";
import { statusWords, UpscaleMark } from "./UpscaleMark";
import { UPSCALERS } from "./upscalers";
import type { Upscaler } from "./useUpscaler";

interface CompareDialogProps {
  card: DeckCard;
  upscaler: Upscaler;
  store: UpscaledStore;
  onKeepOriginal: (on: boolean) => void;
  onClose: () => void;
}

/** Shows one card's art before and after upscaling, and lets the person choose which one prints. */
export function CompareDialog({ card, upscaler, store, onKeepOriginal, onClose }: CompareDialogProps) {
  const id = useId();
  const [side, setSide] = useState(0);
  const { id: chosen, stateOf, artOf, start } = upscaler;
  const faces = facesOf(card) ?? [];
  const face = faces[side];
  const words = statusWords(card, stateOf);
  const left = faces.filter((f) => !isSettled(stateOf(f)));
  const hasUpscaled = faces.some((f) => stateOf(f) === "upscaled");
  const toRedo = faces.filter((f) => stateOf(f) === "upscaled" && artOf(f).uses !== chosen);
  const isQueued = left.some((f) => ["waiting", "working"].includes(stateOf(f)));
  if (!face) return null;
  const state = stateOf(face);
  const { uses } = artOf(face);
  return (
    <PanelDialog title={`Art of ${cardName(card)}`} message={words} onClose={onClose}>
      <div className="settings-section">
        <p className="upscale-status">
          <UpscaleMark status={card.keepOriginal ? "original" : state} />
          {words}
        </p>
        {state === "upscaled" && <p>This picture was upscaled with {UPSCALERS[uses].name}.</p>}
        {faces.length === 2 && (
          <fieldset className="sides">
            <legend>Side</legend>
            {["Front", "Back"].map((label, i) => (
              <label key={label} className="field-inline">
                <input type="radio" name={`${id}-side`} checked={side === i} onChange={() => setSide(i)} />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        {state === "upscaled" ? (
          <Comparison key={`${uses} ${face.printUrl}`} face={face} store={store} />
        ) : (
          <img className="only-original" src={face.previewUrl} alt={`${face.name}, original art`} />
        )}
        <div className="downloads">
          {(left.length > 0 || toRedo.length > 0) && !card.keepOriginal && canUpscale() && (
            <button
              type="button"
              className={left.length > 0 ? "primary" : undefined}
              aria-disabled={isQueued}
              onClick={() => !isQueued && void start((left.length > 0 ? left : toRedo).map((f) => ({ face: f, name: f.name })))}
            >
              {left.length === 0 ? `Redo with ${UPSCALERS[chosen].name}` : stateOf(face) === "failed" ? "Try again" : "Upscale this card"}
            </button>
          )}
        </div>
        {(hasUpscaled || card.keepOriginal) && (
          <label className="field-inline">
            <input type="checkbox" checked={card.keepOriginal ?? false} onChange={(e) => onKeepOriginal(e.target.checked)} />
            Print the original art for this card
          </label>
        )}
        <p role="alert" className="error">
          {upscaler.problem}
        </p>
      </div>
    </PanelDialog>
  );
}

function Comparison({ face, store }: { face: CardFace; store: UpscaledStore }) {
  const id = useId();
  const [after, setAfter] = useState<string | null>(null);
  const [share, setShare] = useState(50);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    let current = true;
    store.get(face).then(
      (picture) => {
        if (!picture || !current) return;
        url = URL.createObjectURL(picture);
        setAfter(url);
      },
      (problem: unknown) => console.error(problem),
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [store, face]);

  return (
    <>
      {/* It scrolls when zoomed in, so the keyboard must be able to reach it. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="compare" data-zoomed={zoomed} role="region" aria-label="Original and upscaled art" tabIndex={0}>
        <div className="compare-art">
          <img src={face.printUrl} alt={`${face.name}, original art on the left`} />
          {after && <img src={after} alt="Upscaled art on the right" style={{ clipPath: `inset(0 0 0 ${share}%)` }} />}
          <div className="compare-line" style={{ left: `${share}%` }} />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-share`}>Original on the left, upscaled on the right</label>
        <input
          id={`${id}-share`}
          type="range"
          min={0}
          max={100}
          value={share}
          aria-valuetext={`${share}% original`}
          onChange={(event) => setShare(event.target.valueAsNumber)}
        />
      </div>
      <label className="field-inline">
        <input type="checkbox" checked={zoomed} onChange={(event) => setZoomed(event.target.checked)} />
        Zoom in, then scroll the picture
      </label>
    </>
  );
}
