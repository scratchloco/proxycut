import { useEffect, useId, useState, type ClipboardEvent, type ReactNode } from "react";
import { ImportError } from "../import/errors";
import type { Deck } from "../core/deck";
import { readDeckLink, SITE_NAMES, SITES, type DeckLink } from "../core/sites";
import { importDeck } from "../import/importDeck";
import { useImport } from "./useImport";

interface ImportFormProps {
  /** One line for a link, in place of a box that also takes a decklist. */
  linkOnly?: boolean;
  /** Goes beside the button on the opening page, which has a layout of its own. */
  beside?: ReactNode;
  onLoad: (deck: Deck) => void;
  /** Shows how to copy a deck from a site that ProxyMoxy may not fetch from. */
  onCopy: (link: DeckLink) => void;
}

const isList = (text: string): boolean => text.trim().includes("\n");

export function ImportForm({ linkOnly = false, beside, onLoad, onCopy }: ImportFormProps) {
  const id = useId();
  const [text, setText] = useState("");
  const { progress, error, input, run } = useImport();

  useEffect(() => {
    if (linkOnly) input.current?.focus();
  }, [linkOnly, input]);

  const submit = (pasted: string): Promise<void> =>
    run(async (options) => {
      const deckLink = readDeckLink(pasted);
      if (linkOnly && !deckLink && !isList(pasted)) {
        throw new ImportError(`Paste a deck link from ${SITE_NAMES}.`);
      }
      if (deckLink && SITES[deckLink.site].copySteps) {
        setText("");
        onCopy(deckLink);
        return;
      }
      const imported = await importDeck(pasted, options);
      setText("");
      onLoad(imported);
    });

  const onSubmit = (event: { preventDefault: () => void }): void => {
    event.preventDefault();
    void submit(text);
  };
  const loadButton = (
    <button type="submit" className="primary" aria-disabled={progress !== null}>
      {beside ? "Get Deck" : linkOnly ? "Open" : "Load deck"}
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

  if (beside) {
    return (
      <form className="import get-deck" aria-busy={progress !== null} onSubmit={onSubmit}>
        <label htmlFor={field.id}>{SITE_NAMES} link</label>
        {link}
        {/* Always takes up a line, so the buttons stay where they are. */}
        <div className="get-deck-note">
          {problem}
          <p role="status">{progress}</p>
        </div>
        <div className="get-deck-buttons">
          {loadButton}
          {beside}
        </div>
      </form>
    );
  }

  if (linkOnly) {
    return (
      <form className="import" aria-busy={progress !== null} onSubmit={onSubmit}>
        <label htmlFor={field.id}>{SITE_NAMES} link</label>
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
      onSubmit={onSubmit}
    >
      <label htmlFor={`${id}-text`}>Deck link or decklist</label>
      <p id={`${id}-hint`} className="hint">
        Paste a link from {SITE_NAMES}, or a list with one card on each line. Lists with set codes and collector numbers
        get the exact versions.
      </p>
      <textarea
        ref={input}
        {...field}
        rows={4}
        aria-describedby={`${id}-hint ${id}-error`}
      />
      {problem}
      <div className="import-actions">
        {loadButton}
        <span role="status">{progress}</span>
      </div>
    </form>
  );
}
