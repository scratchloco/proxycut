import { useEffect, useId, useRef, useState, type ClipboardEvent } from "react";
import { ImportError } from "../import/errors";
import { withName, type Deck } from "../core/deck";
import { archidektDeckId } from "../import/archidekt";
import { explainLink, importDeck } from "../import/importDeck";

interface ImportFormProps {
  /** One line for a link, in place of a box that also takes a decklist. */
  linkOnly?: boolean;
  /** The opening page has a layout of its own. */
  large?: boolean;
  /** Puts focus in the box right away. */
  takesFocus?: boolean;
  onLoad: (deck: Deck) => void;
  /** Adds a Cancel button to the box that takes a decklist. */
  onCancel?: () => void;
}

const isList = (text: string): boolean => text.trim().includes("\n");

export function ImportForm({ linkOnly = false, large = false, takesFocus = linkOnly, onLoad, onCancel }: ImportFormProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (takesFocus) input.current?.focus();
  }, [takesFocus]);

  const submit = async (pasted: string): Promise<void> => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    setProgress("Reading the deck");
    try {
      if (linkOnly && !archidektDeckId(pasted) && !isList(pasted)) {
        throw new ImportError(explainLink(pasted) ?? "Paste an Archidekt deck link, like archidekt.com/decks/123456.");
      }
      const imported = await importDeck(pasted, { signal: controller.signal, onProgress: setProgress });
      setText("");
      setName("");
      const wanted = name.trim();
      onLoad(wanted ? withName(imported, wanted) : imported);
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

  const onSubmit = (event: { preventDefault: () => void }): void => {
    event.preventDefault();
    void submit(text);
  };
  const loadButton = (
    <button type="submit" className="primary" aria-disabled={progress !== null}>
      {large ? "Get deck" : linkOnly ? "Open" : "Load deck"}
    </button>
  );
  const problem = (
    <p id={`${id}-error`} role="alert" className="error">
      {error}
    </p>
  );
  const field = {
    id: `${id}-text`,
    value: text,
    spellCheck: false,
    "aria-invalid": error !== null,
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
  };

  const link = (
    <input
      ref={input}
      {...field}
      type="text"
      inputMode="url"
      autoCapitalize="none"
      autoComplete="off"
      placeholder="archidekt.com/decks/123456"
      aria-describedby={`${id}-error`}
      onPaste={(event: ClipboardEvent) => {
        // A field with one line would run the lines of a decklist together, so it loads right away.
        const pasted = event.clipboardData.getData("text");
        if (!isList(pasted)) return;
        event.preventDefault();
        void submit(pasted);
      }}
    />
  );

  if (large) {
    return (
      <form className="import get-deck" aria-busy={progress !== null} onSubmit={onSubmit}>
        <label htmlFor={field.id} className="visually-hidden">
          Archidekt deck link
        </label>
        <div className="import-line">
          {link}
          {loadButton}
        </div>
        {/* Always takes up a line, so what is below stays where it is. */}
        <div className="get-deck-note">
          {problem}
          <p role="status">{progress}</p>
        </div>
      </form>
    );
  }

  if (linkOnly) {
    return (
      <form className="import" aria-busy={progress !== null} onSubmit={onSubmit}>
        <label htmlFor={field.id}>Archidekt link</label>
        <div className="import-line">
          {link}
          {loadButton}
        </div>
        {problem}
        <p role="status" className="hint">
          {progress}
        </p>
      </form>
    );
  }

  return (
    <form
      className="import"
      aria-busy={progress !== null}
      data-keep-open={text.trim() || name.trim() ? "your decklist is not loaded yet" : undefined}
      onSubmit={onSubmit}
    >
      <label htmlFor={`${id}-text`}>Archidekt link or decklist</label>
      <p id={`${id}-hint`} className="hint">
        Paste a link like archidekt.com/decks/123456, or a list with one card on each line, such as one copied from
        Moxfield or MTGGoldfish. Lists with set codes and collector numbers get the exact versions.
      </p>
      <textarea
        ref={input}
        {...field}
        rows={4}
        aria-describedby={`${id}-hint ${id}-error`}
      />
      <label htmlFor={`${id}-name`}>Deck name (optional)</label>
      <input id={`${id}-name`} type="text" autoComplete="off" value={name} onChange={({ target }) => setName(target.value)} />
      {problem}
      <div className="import-actions">
        {loadButton}
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
        <span role="status">{progress}</span>
      </div>
    </form>
  );
}
