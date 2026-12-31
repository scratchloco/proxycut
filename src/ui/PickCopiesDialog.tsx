import { useId, useRef, useState } from "react";
import { cardName, facesOf, isBlank } from "../core/cards";
import { hasOwnBacks, labelAfter, type Page } from "../core/pagination";
import { plural } from "../import/request";
import { Modal } from "./Modal";

interface PickCopiesDialogProps {
  title: string;
  /** The button that finishes. */
  action: string;
  deckName: string;
  /** The name to start with. */
  name: string;
  pages: readonly Page[];
  columns: number;
  /** Entries whose copies are all picked from the start. */
  picked: ReadonlySet<string>;
  /** Copies picked from each entry. */
  onPick: (name: string, copies: ReadonlyMap<string, number>) => void;
  onClose: () => void;
}

const spotKey = (page: Page, slot: number): string => `${page.number}:${slot}`;

/** Shows every sheet as it was laid out, so the copies to print again can be picked one by one. */
export function PickCopiesDialog({ title, action, deckName, name, pages, columns, picked, onPick, onClose }: PickCopiesDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spots, setSpots] = useState<ReadonlySet<string>>(
    () => new Set(pages.flatMap((page) => page.slots.flatMap((row, i) => (picked.has(row.entry.id) && !isBlank(row.card) ? [spotKey(page, i)] : [])))),
  );

  const toggle = (keys: readonly string[], on: boolean): void => {
    setError(null);
    setEdited(true);
    const next = new Set(spots);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    setSpots(next);
  };

  return (
    <Modal ref={dialog} className="move-dialog picker versions" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p>
        Pick each copy you want. They open together as a print list of their own, and {deckName} stays as it is.
      </p>
      <form
        noValidate
        data-keep-open={edited ? "the cards you picked are not saved yet" : undefined}
        onChange={() => setEdited(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const wanted = String(new FormData(event.currentTarget).get("name")).trim();
          if (spots.size === 0) return setError("Pick at least one card.");
          if (!wanted) return setError("Give the list a name.");
          const copies = new Map<string, number>();
          for (const page of pages) {
            page.slots.forEach((row, i) => {
              if (spots.has(spotKey(page, i))) copies.set(row.entry.id, (copies.get(row.entry.id) ?? 0) + 1);
            });
          }
          onPick(wanted, copies);
        }}
      >
        <div className="pick-pages">
          {pages.map((page) => {
            const keys = page.slots.flatMap((row, i) => (isBlank(row.card) ? [] : [spotKey(page, i)]));
            const all = keys.every((key) => spots.has(key));
            return (
              <div key={page.number} role="group" aria-label={`Copies on page ${page.number}`}>
                <div className="pick-heading">
                  <h3>
                    Page {page.number}
                    {hasOwnBacks(page) && ", two-sided"}
                    {labelAfter(page)}
                  </h3>
                  <button
                    type="button"
                    aria-label={`${all ? "Clear" : "Pick all of"} page ${page.number}`}
                    onClick={() => toggle(keys, !all)}
                  >
                    {all ? "Clear" : "Pick all"}
                  </button>
                </div>
                <div className="pick-sheet" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
                  {page.slots.map((row, i) => {
                    const key = spotKey(page, i);
                    // Keeps the others where they are on paper.
                    if (isBlank(row.card)) return <span key={key} />;
                    const art = facesOf(row.card)?.[0].previewUrl;
                    return (
                      <button
                        key={key}
                        type="button"
                        className="pick-copy"
                        aria-pressed={spots.has(key)}
                        aria-label={`${cardName(row.card)}, page ${page.number}, spot ${i + 1}`}
                        title={cardName(row.card)}
                        onClick={() => toggle([key], !spots.has(key))}
                      >
                        {art ? <img src={art} alt="" loading="lazy" /> : <span>{cardName(row.card)}</span>}
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M6 12l4 4 8-9" />
                        </svg>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <div className="field">
          <label htmlFor={`${id}-name`}>Name</label>
          <input id={`${id}-name`} name="name" type="text" required defaultValue={name} autoComplete="off" />
        </div>
        <p role="status">{plural(spots.size, "copy", "copies")} picked</p>
        <p role="alert" className="error">
          {error}
        </p>
        <div className="dialog-actions">
          <button type="submit" className="primary">
            {action}
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
