import { useState, type Ref } from "react";
import { cardName, isBlurry, isCustom, printingOf } from "../core/cards";
import { MAX_COPIES } from "../core/deck";
import type { Page, PageRow } from "../core/pagination";
import { cardStatuses, isCardSettled, type StateOf } from "../core/upscale";
import { mainStatus, statusWords, UpscaleMark } from "./UpscaleMark";

interface CardListProps {
  ref: Ref<HTMLElement>;
  pages: readonly Page[];
  capacity: number;
  /** Ids of the selected entries. */
  selected: ReadonlySet<string>;
  onToggle: (row: PageRow, page: Page) => void;
  onQuantity: (row: PageRow, quantity: number) => void;
  onRemove: (row: PageRow) => void;
  onMove: (row: PageRow, page: Page) => void;
  onConfirm: (row: PageRow) => void;
  onAddCustom: () => void;
  onTokens: () => void;
  onPickVersion: (row: PageRow) => void;
  stateOf: StateOf;
  onCompare: (row: PageRow) => void;
}

export function CardList({ ref, pages, capacity, onAddCustom, onTokens, ...actions }: CardListProps) {
  const [onlyUnsettled, setOnlyUnsettled] = useState(false);
  const { stateOf } = actions;
  const settledOn = (page: Page): number => page.slots.filter(({ card }) => isCardSettled(card, stateOf)).length;
  const shown = onlyUnsettled ? pages.filter((page) => settledOn(page) < page.slots.length) : pages;
  return (
    <section ref={ref} className="card-list" aria-label="Cards by page" tabIndex={-1}>
      <div className="card-list-title">
        <h2>Cards by page</h2>
        <div className="saved-deck-actions">
          <button type="button" onClick={onTokens}>
            Tokens
          </button>
          <button type="button" onClick={onAddCustom}>
            Add Custom
          </button>
        </div>
      </div>
      <label className="field-inline">
        <input type="checkbox" checked={onlyUnsettled} onChange={(event) => setOnlyUnsettled(event.target.checked)} />
        Only show cards that are not upscaled
      </label>
      {onlyUnsettled && shown.length === 0 && <p>Every card is upscaled or keeps its original art.</p>}
      {shown.map((page) => (
        <section key={`${page.sides}-${page.index}`} aria-labelledby={`list-page-${page.number}`}>
          <h3 id={`list-page-${page.number}`}>
            Page {page.number}
            {page.sides === "two-sided" && ", two-sided"}
            {page.ownSheet && ", own sheet"}
            <span className="count">
              {page.slots.length} of {capacity} slots, {settledOn(page)} upscaled
            </span>
          </h3>
          <ul>
            {page.rows.filter((row) => !onlyUnsettled || !isCardSettled(row.card, stateOf)).map((row) => (
              <CardRow key={row.entry.id} row={row} page={page} {...actions} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

type CardRowProps = Omit<CardListProps, "ref" | "pages" | "capacity" | "onAddCustom" | "onTokens"> & { row: PageRow; page: Page };

function CardRow({ row, page, selected, onToggle, onQuantity, onRemove, onMove, onConfirm, onPickVersion, stateOf, onCompare }: CardRowProps) {
  const { card, entry, quantity } = row;
  const name = cardName(card);
  const printing = printingOf(card);
  const isSelected = selected.has(entry.id);
  const status = mainStatus(cardStatuses(card, stateOf));
  return (
    <li
      className="card-row"
      data-row={`${page.number}:${card.key}`}
      data-selected={isSelected}
      tabIndex={-1}
    >
      <div className="card-row-main">
        <label className="card-name">
          <input type="checkbox" checked={isSelected} onChange={() => onToggle(row, page)} />
          {name}
        </label>
        {isCustom(card) && (
          <span className="custom-icon" role="img" aria-label="Custom card" title="Custom card">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01" />
            </svg>
          </span>
        )}
        <p className="card-version">
          {printing && (
            <a href={printing.scryfallUrl} target="_blank" rel="noreferrer" title={printing.setName}>
              {printing.setCode.toUpperCase()} {printing.collectorNumber}
              <span className="visually-hidden">, {name} on Scryfall, opens in a new tab</span>
            </a>
          )}
          {!isCustom(card) && (
            <button
              type="button"
              className="link"
              aria-label={printing ? `Change art of ${name}` : `Choose a version of ${name}`}
              onClick={() => onPickVersion(row)}
            >
              {printing ? "Change art" : "Choose a version"}
            </button>
          )}
          {status && (
            <button
              type="button"
              className="link upscale-status"
              aria-label={`${statusWords(card, stateOf)}, compare art of ${name}`}
              onClick={() => onCompare(row)}
            >
              <UpscaleMark status={status} />
              {statusWords(card, stateOf)}
            </button>
          )}
          {isBlurry(card) && <span className="tag blurry">Blurry scan</span>}
          {entry.pinnedPage !== null && !page.ownSheet && !isCustom(card) && <span className="tag">Placed by hand</span>}
          {card.asCheckCard && <span className="tag">Check card</span>}
          {card.bleedStyle && (
            <span className="tag">{card.bleedStyle === "extend" ? "Border extended" : "Art mirrored"}</span>
          )}
          {quantity < entry.quantity && (
            <span className="tag">
              {quantity} of {entry.quantity} on this page
            </span>
          )}
        </p>
        {card.version.status === "missing" && <p className="needs-version">Needs a version. {card.version.reason}</p>}
        {card.version.status === "unconfirmed" && (
          <p className="needs-version">
            Version not in your list.{" "}
            <button type="button" className="link" onClick={() => onConfirm(row)}>
              Keep this one<span className="visually-hidden"> for {name}</span>
            </button>
          </p>
        )}
      </div>
      <div className="card-row-actions">
        <div className="stepper" role="group" aria-label={`Copies of ${name}`}>
          <button
            type="button"
            aria-label={`One fewer ${name}`}
            aria-disabled={entry.quantity <= 1}
            onClick={() => entry.quantity > 1 && onQuantity(row, entry.quantity - 1)}
          >
            <span aria-hidden="true">−</span>
          </button>
          <span className="quantity">{entry.quantity}</span>
          <button
            type="button"
            aria-label={`One more ${name}`}
            aria-disabled={entry.quantity >= MAX_COPIES}
            onClick={() => entry.quantity < MAX_COPIES && onQuantity(row, entry.quantity + 1)}
          >
            <span aria-hidden="true">+</span>
          </button>
        </div>
        <button type="button" aria-label={`Move ${name} to another page`} onClick={() => onMove(row, page)}>
          Move
        </button>
        <button type="button" aria-label={`Remove ${name} from page ${page.number}`} onClick={() => onRemove(row)}>
          Remove
        </button>
      </div>
    </li>
  );
}
