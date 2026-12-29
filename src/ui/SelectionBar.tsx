import { countCopies, type Entry } from "../core/deck";
import { plural } from "../import/request";

interface SelectionBarProps {
  entries: readonly Entry[];
  onRegroup: () => void;
  onRemove: () => void;
  onClear: () => void;
}

/** What can be done with the selected cards. Keyboard shortcuts save a long trip from the list. */
export function SelectionBar({ entries, onRegroup, onRemove, onClear }: SelectionBarProps) {
  const cards = new Set(entries.map((e) => e.cardKey)).size;
  const copies = countCopies(entries);
  return (
    <section className="selection-bar" aria-label="Selected cards">
      <p>
        <strong>{plural(cards, "card")} selected</strong>
        {copies > cards && `, ${plural(copies, "copy", "copies")}`}
      </p>
      <button type="button" aria-keyshortcuts="Control+G Meta+G" title="Ctrl+G or Cmd+G" onClick={onRegroup}>
        Regroup into {cards === 1 ? "its" : "their"} own sheet
      </button>
      <button type="button" aria-keyshortcuts="Delete" title="Delete" onClick={onRemove}>
        Remove
      </button>
      <button type="button" aria-keyshortcuts="Escape" title="Esc" onClick={onClear}>
        Clear selection
      </button>
    </section>
  );
}
