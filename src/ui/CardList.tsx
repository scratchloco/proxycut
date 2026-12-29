import type { Ref } from "react";
import { cardName, printingOf } from "../core/cards";
import { MAX_COPIES } from "../core/deck";
import type { Page, PageRow } from "../core/pagination";
import type { Selection } from "./App";

interface CardListProps {
  ref: Ref<HTMLElement>;
  pages: readonly Page[];
  capacity: number;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  onQuantity: (row: PageRow, quantity: number) => void;
  onRemove: (row: PageRow) => void;
  onMove: (row: PageRow, page: Page) => void;
  onConfirm: (row: PageRow) => void;
}

export function CardList({ ref, pages, capacity, ...actions }: CardListProps) {
  return (
    <section ref={ref} className="card-list" aria-label="Cards by page" tabIndex={-1}>
      <h2>Cards by page</h2>
      {pages.map((page) => (
        <section key={`${page.sides}-${page.index}`} aria-labelledby={`list-page-${page.number}`}>
          <h3 id={`list-page-${page.number}`}>
            Page {page.number}
            {page.sides === "two-sided" && ", two-sided"}
            <span className="count">
              {page.slots.length} of {capacity} slots
            </span>
          </h3>
          <ul>
            {page.rows.map((row) => (
              <CardRow key={row.entry.id} row={row} page={page} {...actions} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

type CardRowProps = Omit<CardListProps, "ref" | "pages" | "capacity"> & { row: PageRow; page: Page };

function CardRow({ row, page, selection, onSelect, onQuantity, onRemove, onMove, onConfirm }: CardRowProps) {
  const { card, entry, quantity } = row;
  const name = cardName(card);
  const printing = printingOf(card);
  const selected = selection?.cardKey === card.key && selection.page === page.number;
  return (
    <li
      className="card-row"
      data-row={`${page.number}:${card.key}`}
      data-selected={selected}
      tabIndex={-1}
    >
      <div className="card-row-main">
        <button
          type="button"
          className="card-name"
          aria-pressed={selected}
          onClick={() => onSelect({ cardKey: card.key, page: page.number })}
        >
          {name}
        </button>
        <p className="card-version">
          {printing && (
            <a href={printing.scryfallUrl} target="_blank" rel="noreferrer" title={printing.setName}>
              {printing.setCode.toUpperCase()} {printing.collectorNumber}
              <span className="visually-hidden">, {name} on Scryfall, opens in a new tab</span>
            </a>
          )}
          {entry.pinnedPage !== null && <span className="tag">Placed by hand</span>}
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
