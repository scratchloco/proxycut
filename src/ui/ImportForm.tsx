import { useEffect, useId, useRef, useState } from "react";
import { ImportError } from "../import/errors";
import type { Deck } from "../core/deck";
import { importDeck } from "../import/importDeck";

export function ImportForm({ onLoad }: { onLoad: (deck: Deck) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const submit = async (): Promise<void> => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    setProgress("Reading the deck");
    try {
      const imported = await importDeck(text, { signal: controller.signal, onProgress: setProgress });
      setText("");
      onLoad(imported);
    } catch (problem) {
      if (controller.signal.aborted) return;
      if (!(problem instanceof ImportError)) console.error(problem);
      setError(problem instanceof ImportError ? problem.message : "Something went wrong while loading the deck. Try again.");
      input.current?.focus();
    } finally {
      request.current = null;
      setProgress(null);
    }
  };

  return (
    <form
      className="import"
      aria-busy={progress !== null}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`${id}-text`}>Archidekt link or decklist</label>
      <p id={`${id}-hint`} className="hint">
        Paste a link like archidekt.com/decks/123456, or a list with one card on each line. Lists with set codes and
        collector numbers get the exact versions.
      </p>
      <textarea
        id={`${id}-text`}
        ref={input}
        rows={4}
        value={text}
        spellCheck={false}
        aria-describedby={`${id}-hint ${id}-error`}
        aria-invalid={error !== null}
        onChange={(event) => setText(event.target.value)}
      />
      <p id={`${id}-error`} role="alert" className="error">
        {error}
      </p>
      <div className="import-actions">
        <button type="submit" className="primary" aria-disabled={progress !== null}>
          Load deck
        </button>
        <span role="status">{progress}</span>
      </div>
    </form>
  );
}
