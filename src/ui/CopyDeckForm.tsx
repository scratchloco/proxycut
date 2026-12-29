import { useId, useState } from "react";
import type { Deck } from "../core/deck";
import { SITES, type DeckLink } from "../core/sites";
import { importDeck } from "../import/importDeck";
import { useImport } from "./useImport";

interface CopyDeckFormProps {
  link: DeckLink;
  /** Compares the list with the deck that is open, instead of opening a new one. */
  resync: boolean;
  onLoad: (deck: Deck) => void;
}

/** The steps to copy a deck from a site that ProxyMoxy may not fetch from, ending with the list. */
export function CopyDeckForm({ link, resync, onLoad }: CopyDeckFormProps) {
  const id = useId();
  const [text, setText] = useState("");
  const { progress, error, input, run } = useImport();
  const { name, copySteps } = SITES[link.site];
  const steps = copySteps?.(link.id);
  if (!steps) return null;

  const load = (list: string): void => {
    void run(async (options) => onLoad(await importDeck(list, { ...options, copiedFrom: link })));
  };

  return (
    <form
      className="import"
      aria-busy={progress !== null}
      onSubmit={(event) => {
        event.preventDefault();
        load(text);
      }}
    >
      <p>{name} does not let other apps fetch its decks, so this takes one extra step.</p>
      <ol className="copy-steps">
        <li>
          <a href={steps.url} target="_blank" rel="noreferrer">
            {steps.label}
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </li>
        <li>{steps.then}</li>
        <li>{steps.isFile ? "Choose that file here, or paste the list." : "Paste the list here."}</li>
      </ol>
      {steps.isFile && (
        <>
          <label htmlFor={`${id}-file`}>File from {name}</label>
          <input
            id={`${id}-file`}
            type="file"
            accept=".txt,text/plain"
            onChange={({ currentTarget }) => {
              const file = currentTarget.files?.[0];
              if (!file || progress !== null) return;
              void file.text().then((list) => {
                setText(list);
                load(list);
              });
              // Lets the same file be chosen again.
              currentTarget.value = "";
            }}
          />
        </>
      )}
      <label htmlFor={`${id}-text`}>Decklist</label>
      <textarea
        ref={input}
        id={`${id}-text`}
        rows={6}
        spellCheck={false}
        value={text}
        aria-invalid={error !== null}
        aria-describedby={`${id}-error`}
        onChange={(event) => setText(event.target.value)}
      />
      <p id={`${id}-error`} role="alert" className="error">
        {error}
      </p>
      <div className="import-actions">
        <button type="submit" className="primary" aria-disabled={progress !== null}>
          {resync ? "Compare" : "Load deck"}
        </button>
        <span role="status">{progress}</span>
      </div>
    </form>
  );
}
