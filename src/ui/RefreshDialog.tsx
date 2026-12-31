import { useRef, useState } from "react";
import { cardName, printingOf, type DeckCard } from "../core/cards";
import type { DeckChange } from "../core/refresh";
import { plural } from "../import/request";
import { Modal } from "./Modal";

interface RefreshDialogProps {
  changes: readonly DeckChange[];
  onApply: (chosen: DeckChange[]) => void;
  onClose: () => void;
}

export function RefreshDialog({ changes, onApply, onClose }: RefreshDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [edited, setEdited] = useState(false);
  const [skipped, setSkipped] = useState(() => new Set(changes.filter((c) => c.changedHere).map((c) => c.id)));

  const toggle = (id: string): void => {
    setEdited(true);
    const next = new Set(skipped);
    if (!next.delete(id)) next.add(id);
    setSkipped(next);
  };
  const chosen = changes.filter((c) => !skipped.has(c.id));
  return (
    <Modal ref={dialog} className="move-dialog refresh-dialog" aria-labelledby="refresh-title" onClose={onClose}>
      <h2 id="refresh-title">{plural(changes.length, "change")} on Archidekt</h2>
      <p>New cards go at the end, and new art goes where the old art was. Everything else keeps its order.</p>
      <p>Untick anything you do not want. It will not be offered again unless it changes on Archidekt.</p>
      <ul data-keep-open={edited ? "your choices are not applied yet" : undefined}>
        {changes.map((change) => (
          <li key={change.id}>
            <label className="change">
              <input type="checkbox" checked={!skipped.has(change.id)} onChange={() => toggle(change.id)} />
              <Art card={change.previous} />
              <Art card={change.card} />
              <span>
                {describe(change)}
                {change.changedHere && (
                  <strong className="change-conflict">
                    {change.pickedHere
                      ? "You picked your own version here."
                      : `You changed this card here, to ${plural(change.here, "copy", "copies")}.`}{" "}
                    Tick to use Archidekt&apos;s.
                  </strong>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="primary" onClick={() => onApply(chosen)}>
          {chosen.length === 0 ? "Keep my deck as it is" : `Apply ${plural(chosen.length, "change")}`}
        </button>
        <button type="button" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

function Art({ card }: { card: DeckCard | null }) {
  const printing = card && printingOf(card);
  return printing && <img src={printing.faces[0].previewUrl} alt="" width={44} height={61} />;
}

function describe({ kind, card, previous, before, after }: DeckChange): string {
  const name = cardName(card);
  const copies = plural(after, "copy", "copies");
  switch (kind) {
    case "added":
      return `Add ${copies} of ${name}, ${version(card)}`;
    case "removed":
      return `Remove ${name}, ${version(card)}`;
    case "quantity":
      return `Change ${name} from ${before} to ${copies}`;
    case "version": {
      const art = `Change ${name} from ${previous ? version(previous) : "no version"} to ${version(card)}`;
      return before === after ? art : `${art}, and from ${before} to ${copies}`;
    }
  }
}

function version(card: DeckCard): string {
  const printing = printingOf(card);
  return printing ? `${printing.setCode.toUpperCase()} ${printing.collectorNumber}` : "no version found";
}
