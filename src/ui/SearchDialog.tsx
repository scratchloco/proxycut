import { useEffect, useId, useRef, useState } from "react";
import type { Printing } from "../core/cards";
import { MAX_COPIES } from "../core/deck";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { findByName } from "../import/scryfall";

interface SearchDialogProps {
  /** Adds copies and returns what happened, in words. */
  onAdd: (printing: Printing, quantity: number) => string;
  onClose: () => void;
}

interface Result {
  /** What was searched for. */
  search: string;
  found: readonly Printing[];
  more: boolean;
  error: string | null;
}

/** Scryfall allows two searches a second. Each key press starts this wait again. */
const TYPING_PAUSE = 550;
const SHORTEST = 2;

/** Looks up cards by name. It stays open, so several cards can be added one after another. */
export function SearchDialog({ onAdd, onClose }: SearchDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [added, setAdded] = useState("");
  const [attempt, setAttempt] = useState(0);
  const search = text.trim();

  useEffect(() => {
    dialog.current?.showModal();
    field.current?.focus();
  }, []);
  useEffect(() => {
    if (search.length < SHORTEST) return;
    const controller = new AbortController();
    const finish = (next: Omit<Result, "search">): void => {
      if (controller.signal.aborted) return;
      setResult({ search, ...next });
      setChosen(next.found[0]?.scryfallId ?? null);
    };
    const timer = setTimeout(() => {
      findByName(search, controller.signal).then(
        (cards) => finish({ ...cards, error: null }),
        (problem: unknown) => {
          if (controller.signal.aborted) return;
          if (!(problem instanceof ImportError)) console.error(problem);
          const error = problem instanceof ImportError ? problem.message : "The search did not work. Try again.";
          finish({ found: [], more: false, error });
        },
      );
    }, TYPING_PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, attempt]);

  const isLongEnough = search.length >= SHORTEST;
  /** Null while the search for what is in the field now is still running. */
  const current = isLongEnough && result?.search === search ? result : null;
  const shown = isLongEnough ? (result?.found ?? []) : [];
  const pick = current?.found.find((printing) => printing.scryfallId === chosen);

  const status = (): string => {
    if (!isLongEnough) return "";
    if (!current) return "Searching Scryfall";
    if (current.error) return "";
    if (current.found.length === 0) return "No card with a picture has that name.";
    if (current.more) return `The ${current.found.length} best matches are shown. Keep typing to narrow them down.`;
    return `${plural(current.found.length, "card")} found`;
  };

  return (
    <dialog ref={dialog} className="move-dialog picker versions" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>Add a card by name</h2>
      <p>Cards you add go at the end, and a refresh from Archidekt leaves them alone. You can change their art later.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!pick) return;
          setAdded(onAdd(pick, Number(new FormData(event.currentTarget).get("quantity"))));
          field.current?.focus();
          field.current?.select();
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-search`}>Card name</label>
          <input
            ref={field}
            id={`${id}-search`}
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setAdded("");
            }}
          />
        </div>
        <p role="status" className="hint">
          {status()}
        </p>
        <p role="alert" className="error">
          {current?.error}
        </p>
        {current?.error && (
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setAttempt(attempt + 1);
              field.current?.focus();
            }}
          >
            Try again
          </button>
        )}
        {shown.length > 0 && (
          <fieldset className="choices" aria-label="Cards found" aria-busy={!current}>
            {shown.map((printing) => (
              <label key={printing.scryfallId} className="choice">
                <input
                  type="radio"
                  name={`${id}-card`}
                  checked={printing.scryfallId === chosen}
                  onChange={() => setChosen(printing.scryfallId)}
                />
                <img src={printing.faces[0].previewUrl} alt="" width={146} height={204} loading="lazy" />
                <span>
                  <strong>{printing.name}</strong> {printing.setName}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="field copies">
          <label htmlFor={`${id}-quantity`}>Copies</label>
          <input id={`${id}-quantity`} name="quantity" type="number" min={1} max={MAX_COPIES} required defaultValue={1} />
        </div>
        <p role="status">{added}</p>
        <div className="dialog-actions">
          <button type="submit" className="primary" aria-disabled={!pick}>
            Add card
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
      </form>
    </dialog>
  );
}
