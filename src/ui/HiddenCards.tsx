import type { Deck, LeftOut } from "../core/deck";
import { plural } from "../import/request";

interface HiddenCardsProps {
  deck: Deck;
  basics: number;
  /** The deck site is being asked for the cards. */
  busy: boolean;
  line: "open" | "closed" | "dismissed";
  onLine: (line: "open" | "closed" | "dismissed") => void;
  /** Only when something else on the screen can bring the line back. */
  canDismiss: boolean;
  onBasics: (show: boolean) => void;
  onLeftOut: (group: LeftOut, show: boolean) => void;
}

/** One slim line about what is not on the pages, with switches to bring it back. */
export function HiddenCards({ deck, basics, busy, line, onLine, canDismiss, onBasics, onLeftOut }: HiddenCardsProps) {
  const open = line === "open";
  const groups = deck.source?.leftOut ?? [];
  const hidden = groups.filter((group) => !group.included).map(({ name, count }) => `${count} ${name.toLowerCase()}`);
  if (basics > 0 && !deck.includeBasicLands) hidden.push(plural(basics, "basic land"));
  const notes = deck.notes.length;
  if (line === "dismissed" || (groups.length === 0 && basics === 0 && notes === 0)) return null;

  const last = hidden.pop();
  const summary =
    last !== undefined
      ? `${[hidden.join(", "), last].filter(Boolean).join(" & ")} hidden`
      : groups.length > 0 || basics > 0
        ? "All cards shown"
        : plural(notes, "note");
  return (
    <section className="hidden-cards" aria-label="Hidden cards">
      <p>
        <span>{summary}</span> <span aria-hidden="true">·</span>
        <button type="button" className="link" aria-expanded={open} onClick={() => onLine(open ? "closed" : "open")}>
          Manage
        </button>
      </p>
      {canDismiss && (
        <button
          type="button"
          className="dismiss"
          aria-label="Dismiss"
          onClick={(event) => {
            // This button is about to go, so focus needs somewhere to be.
            event.currentTarget.closest(".sidebar")?.querySelector<HTMLElement>(".card-list")?.focus();
            onLine("dismissed");
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 7l10 10M17 7L7 17" />
          </svg>
        </button>
      )}
      {open && (
        <div className="hidden-cards-options">
          {groups.map((group) => (
            <label key={group.name} className="field-inline">
              <input
                type="checkbox"
                checked={group.included}
                aria-disabled={busy}
                onChange={(event) => !busy && onLeftOut(group, event.target.checked)}
              />
              Show {group.name} ({group.count})
            </label>
          ))}
          {basics > 0 && (
            <label className="field-inline">
              <input type="checkbox" checked={deck.includeBasicLands} onChange={(event) => onBasics(event.target.checked)} />
              Show basic lands ({basics})
            </label>
          )}
          {deck.notes.map((note) => (
            <p key={note} className="hint">
              {note}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
