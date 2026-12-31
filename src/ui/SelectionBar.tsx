import { useState } from "react";
import type { BleedStyle } from "../core/bleed";
import { facesOf, hasVersions, isBlank, type DeckCard } from "../core/cards";
import { countCopies, type Entry } from "../core/deck";
import { plural } from "../import/request";
import { Select } from "./Select";
import { TippedButton } from "./Tipped";

const NOTHING_TO_UPSCALE = "Nothing left to upscale";
const PAGE_IS_FULL = "This page is full of cards that were placed by hand";

interface SelectionBarProps {
  entries: readonly Entry[];
  /** The cards those entries are copies of. */
  cards: readonly DeckCard[];
  /** Not one of the cards has art left to upscale, or it is all waiting already. */
  isUpscaled: boolean;
  onUpscale: () => void;
  onMove: () => void;
  onRegroup: () => void;
  onPickVersion: (card: DeckCard) => void;
  onCheckCards: (on: boolean) => void;
  /** Null lets the app decide. */
  /** Null when bleed is off. */
  onBleedStyle: ((style: BleedStyle | null) => void) | null;
  /** Null when the card's page has no room for one. */
  onAddBlank: (() => void) | null;
  onCorrect: () => void;
  onSaveList: () => void;
  onRemove: () => void;
  onClear: () => void;
}

export const twoFaced = (cards: readonly DeckCard[]): DeckCard[] => cards.filter((c) => facesOf(c)?.length === 2);

/** What can be done with the selected cards. Keyboard shortcuts save a long trip from the list. */
export function SelectionBar({
  entries,
  cards,
  isUpscaled,
  onUpscale,
  onMove,
  onRegroup,
  onPickVersion,
  onCheckCards,
  onBleedStyle,
  onAddBlank,
  onCorrect,
  onSaveList,
  onRemove,
  onClear,
}: SelectionBarProps) {
  const copies = countCopies(entries);
  const doubleFaced = twoFaced(cards);
  const allCheckCards = doubleFaced.every((c) => c.asCheckCard);
  const styles = new Set(cards.map((c) => c.bleedStyle ?? "auto"));
  const [style] = styles;
  const [only, ...others] = cards;
  const [open, setOpen] = useState(false);
  return (
    <section className="selection-bar" aria-label="Selected cards">
      <div>
        <p>
          <strong>{cards.length} selected</strong>
          {copies > cards.length && <span className="hint"> ({plural(copies, "copy", "copies")})</span>}
        </p>
        <TippedButton
          tip={isUpscaled ? NOTHING_TO_UPSCALE : ""}
          aria-disabled={isUpscaled}
          aria-description={isUpscaled ? NOTHING_TO_UPSCALE : undefined}
          onClick={() => !isUpscaled && onUpscale()}
        >
          Upscale
        </TippedButton>
        <TippedButton tip="Move to page" aria-label="Move to page" onClick={onMove}>
          Move
        </TippedButton>
        <TippedButton tip="Delete" aria-keyshortcuts="Delete" onClick={onRemove}>
          Remove
        </TippedButton>
        <TippedButton tip="Esc" aria-keyshortcuts="Escape" onClick={onClear}>
          Clear
        </TippedButton>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          More
        </button>
      </div>
      {open && (
        <div>
          <TippedButton tip="Ctrl+G or Cmd+G" aria-keyshortcuts="Control+G Meta+G" onClick={onRegroup}>
            Regroup into {cards.length === 1 ? "its" : "their"} own sheet
          </TippedButton>
          <button type="button" onClick={onCorrect}>
            Make correction set
          </button>
          <button type="button" onClick={onSaveList}>
            Save as print list
          </button>
          {only && others.length === 0 && hasVersions(only) && (
            <button type="button" onClick={() => onPickVersion(only)}>
              Change art
            </button>
          )}
          {entries.length === 1 && (
            <TippedButton
              tip={onAddBlank ? "" : PAGE_IS_FULL}
              aria-disabled={!onAddBlank}
              aria-description={onAddBlank ? undefined : PAGE_IS_FULL}
              onClick={() => onAddBlank?.()}
            >
              Leave a blank slot before it
            </TippedButton>
          )}
          {doubleFaced.length > 0 && (
            <button type="button" onClick={() => onCheckCards(!allCheckCards)}>
              {allCheckCards ? "Print two-sided" : "Print both faces on one side"}
            </button>
          )}
          {onBleedStyle && !cards.every(isBlank) && <label className="field-inline">
            Bleed
            <Select
              value={styles.size === 1 ? style : "mixed"}
              onChange={({ target: { value } }) => onBleedStyle(value === "extend" || value === "mirror" ? value : null)}
            >
              {styles.size > 1 && (
                <option value="mixed" disabled>
                  Mixed
                </option>
              )}
              <option value="auto">Automatic</option>
              <option value="extend">Extend border</option>
              <option value="mirror">Mirror art</option>
            </Select>
          </label>}
        </div>
      )}
    </section>
  );
}
