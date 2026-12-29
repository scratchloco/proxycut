import { useEffect, useId, useRef, useState } from "react";
import type { Deck } from "../core/deck";
import type { DeckLink } from "../core/sites";
import type { Library } from "../storage/library";
import { ImportForm } from "./ImportForm";
import { SavedDecks } from "./SavedDecks";

interface DeckSwitcherProps {
  name: string;
  library: Library;
  openId: string | null;
  savedCount: number;
  onOpen: (id: string) => Promise<void>;
  onLoad: (deck: Deck) => void;
  /** Shows how to copy a deck from a site that ProxyMoxy may not fetch from. */
  onCopy: (link: DeckLink) => void;
  /** Opens the dialog that takes a pasted decklist. */
  onPaste: () => void;
}

/** The deck title in the header. It opens a panel to switch decks or load a new one. */
export function DeckSwitcher({ name, library, openId, savedCount, onOpen, onLoad, onCopy, onPaste }: DeckSwitcherProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLButtonElement>(null);

  const close = (): void => {
    setOpen(false);
    setAdding(false);
  };

  useEffect(() => {
    const element = root.current;
    if (!open || !element) return;
    element.querySelector<HTMLElement>(".deck-panel button")?.focus();
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && !element.contains(event.target)) close();
    };
    const onFocusOut = (event: FocusEvent): void => {
      if (event.relatedTarget instanceof Node && !element.contains(event.relatedTarget)) close();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      // Keys pressed here, such as Delete, are not meant for the selected cards.
      event.stopPropagation();
      if (event.key !== "Escape") return;
      close();
      title.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("focusout", onFocusOut);
    element.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("focusout", onFocusOut);
      element.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="deck-switcher">
      <button
        ref={title}
        type="button"
        className="deck-name"
        data-icon="decks"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${name}, switch decks`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <strong>{name}</strong>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 10l5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div id={id} className="deck-panel" role="dialog" aria-labelledby={`${id}-title`}>
          <h2 id={`${id}-title`} className="visually-hidden">
            Switch decks
          </h2>
          {adding ? (
            <ImportForm
              linkOnly
              onLoad={(deck) => {
                close();
                onLoad(deck);
              }}
              onCopy={(link) => {
                close();
                onCopy(link);
              }}
            />
          ) : (
            <button type="button" className="new-deck" onClick={() => setAdding(true)}>
              <span aria-hidden="true">+ </span>Open new deck
            </button>
          )}
          {adding && (
            <button
              type="button"
              className="link"
              onClick={() => {
                close();
                onPaste();
              }}
            >
              Paste a decklist instead
            </button>
          )}
          <SavedDecks
            library={library}
            openId={openId}
            savedCount={savedCount}
            onOpen={async (deckId) => {
              await onOpen(deckId);
              close();
            }}
          />
        </div>
      )}
    </div>
  );
}
