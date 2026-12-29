import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cardName } from "../core/cards";
import {
  cardFor,
  changeDeck,
  countBasicLands,
  countCopies,
  printedEntries,
  roomOnPage,
  type Deck,
  type DeckAction,
} from "../core/deck";
import { record, redo, startHistory, undo, type History } from "../core/history";
import { paginate, type Page, type PageRow } from "../core/pagination";
import { cardsPerPage, layOutSheet, LETTER_SHEET, sheetProblems, type SheetSettings } from "../core/sheet";
import type { ImportedDeck } from "../import/importDeck";
import { plural } from "../import/request";
import { CardList } from "./CardList";
import { ImportForm } from "./ImportForm";
import { MoveDialog } from "./MoveDialog";
import { PagePreview } from "./PagePreview";
import { SheetPanel } from "./SheetPanel";
import { TestSheetPanel } from "./TestSheetPanel";
import { VersionNotice } from "./VersionNotice";

interface PrintJob {
  deck: Deck | null;
  sheet: SheetSettings;
}

type JobAction =
  | { type: "load"; deck: Deck }
  | { type: "deck"; action: DeckAction }
  | { type: "sheet"; sheet: SheetSettings }
  | { type: "undo" }
  | { type: "redo" };

function changeJob(history: History<PrintJob>, action: JobAction): History<PrintJob> {
  const job = history.present;
  switch (action.type) {
    case "load": {
      const next = { ...job, deck: action.deck };
      return job.deck ? record(history, next) : startHistory(next);
    }
    case "deck": {
      if (!job.deck) return history;
      const deck = changeDeck(job.deck, action.action, cardsPerPage(job.sheet));
      return deck === job.deck ? history : record(history, { ...job, deck });
    }
    case "sheet":
      return record(history, { ...job, sheet: action.sheet });
    case "undo":
      return undo(history);
    case "redo":
      return redo(history);
  }
}

/** One card on one page, which is what a person points at in either the list or the preview. */
export interface Selection {
  cardKey: string;
  page: number;
}

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches("input:not([type=checkbox], [type=range]), textarea");

export function App() {
  const [history, dispatch] = useReducer(changeJob, { deck: null, sheet: LETTER_SHEET }, startHistory<PrintJob>);
  const { deck, sheet } = history.present;
  const [notes, setNotes] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [moving, setMoving] = useState<{ row: PageRow; page: Page } | null>(null);
  const [message, setMessage] = useState("");
  const [showGuides, setShowGuides] = useState(true);
  const [pageWidth, setPageWidth] = useState(420);
  const listRef = useRef<HTMLElement>(null);
  /** Where keyboard focus goes after a change removes the control that had it. */
  const focusNext = useRef<Selection | "list" | null>(null);
  /** The card last changed, in case the change moved its row to another page and dropped focus. */
  const changedCard = useRef<string | null>(null);

  const layout = useMemo(() => layOutSheet(sheet), [sheet]);
  const problems = useMemo(() => sheetProblems(sheet), [sheet]);
  const capacity = cardsPerPage(sheet);
  const pages = useMemo(() => (deck ? paginate(deck, capacity) : []), [deck, capacity]);

  useEffect(() => {
    const wanted = focusNext.current;
    const changed = changedCard.current;
    focusNext.current = null;
    changedCard.current = null;
    if (wanted && wanted !== "list") (findRow(wanted) ?? listRef.current)?.focus();
    else if (wanted) listRef.current?.focus({ preventScroll: true });
    else if (changed && document.activeElement === document.body) {
      const page = pages.find((p) => p.rows.some((r) => r.card.key === changed));
      if (page) findRow({ cardKey: changed, page: page.number })?.focus();
    }
  }, [pages]);

  const step = useCallback(
    (direction: "undo" | "redo"): void => {
      const steps = direction === "undo" ? history.past : history.future;
      if (steps.length === 0) return;
      dispatch({ type: direction });
      setMessage(direction === "undo" ? "Change undone" : "Change redone");
    },
    [history],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      const isRedo = (key === "z" && event.shiftKey) || (key === "y" && event.ctrlKey);
      if (!isRedo && key !== "z") return;
      event.preventDefault();
      step(isRedo ? "redo" : "undo");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step]);

  const change = (action: DeckAction, announcement: string): void => {
    dispatch({ type: "deck", action });
    setMessage(announcement);
  };

  const load = ({ deck: loaded, notes: loadedNotes }: ImportedDeck): void => {
    dispatch({ type: "load", deck: loaded });
    setNotes(loadedNotes);
    setSelection(null);
    focusNext.current = "list";
    const copies = countCopies(printedEntries(loaded));
    setMessage(`${loaded.name} loaded with ${plural(copies, "card")} to print`);
  };

  const select = (next: Selection, from: "list" | "preview"): void => {
    setSelection(next);
    const target = from === "list" ? document.querySelector(`[data-page="${next.page}"]`) : findRow(next);
    target?.scrollIntoView({ block: "nearest" });
  };

  const moveTo = (row: PageRow, count: number, toPage: number): void => {
    if (!deck) return;
    const action: DeckAction = { type: "move-copies", entryId: row.entry.id, count, toPage };
    const sides = pages.find((p) => p.rows.includes(row))?.sides;
    const after = paginate(changeDeck(deck, action, capacity), capacity);
    const landed = after.find((p) => p.sides === sides && p.rows.some((r) => r.card === row.card && r.entry.pinnedPage === p.index));
    const next = { cardKey: row.card.key, page: landed?.number ?? 1 };
    change(action, `${plural(count, "copy", "copies")} of ${cardName(row.card)} moved to page ${next.page}`);
    setSelection(next);
    focusNext.current = next;
  };

  const setup = (
    <>
      <SheetPanel
        sheet={sheet}
        problems={problems}
        onChange={(next) => {
          dispatch({ type: "sheet", sheet: next });
          setMessage("Sheet measurements changed");
        }}
      />
      <TestSheetPanel sheet={sheet} />
    </>
  );

  if (!deck) {
    return (
      <main className="welcome">
        <h1>ProxyMoxy</h1>
        <p>Turn a decklist into sheets you can print and cut.</p>
        <ImportForm onLoad={load} />
        <h2>Printer and cutter setup</h2>
        {setup}
      </main>
    );
  }

  const copies = countCopies(printedEntries(deck));
  const basics = countBasicLands(deck);
  return (
    <div className="app">
      <header className="toolbar">
        <div className="toolbar-title">
          <h1>ProxyMoxy</h1>
          <p>
            <strong>{deck.name}</strong> {plural(copies, "card")} on {plural(pages.length, "page")}
          </p>
        </div>
        <div className="toolbar-actions">
          <label className="field-inline">
            Page size
            <input
              type="range"
              min={240}
              max={900}
              step={20}
              value={pageWidth}
              onChange={(e) => setPageWidth(e.target.valueAsNumber)}
            />
          </label>
          <label className="field-inline">
            <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} />
            Cut lines, bleed and marks
          </label>
          <button type="button" aria-disabled={history.past.length === 0} onClick={() => step("undo")}>
            Undo
          </button>
          <button type="button" aria-disabled={history.future.length === 0} onClick={() => step("redo")}>
            Redo
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar" aria-label="Deck">
          <details className="panel">
            <summary>Load another deck</summary>
            <ImportForm onLoad={load} />
          </details>
          {setup}
          {notes.length > 0 && (
            <ul className="notes" aria-label="About this deck">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          <VersionNotice
            deck={deck}
            onConfirm={(cardKeys) => {
              focusNext.current = "list";
              change({ type: "confirm-versions", cardKeys }, `${plural(cardKeys.length, "version")} confirmed`);
            }}
          />
          {basics > 0 && (
            <label className="field-inline basics">
              <input
                type="checkbox"
                checked={deck.includeBasicLands}
                onChange={(e) =>
                  change(
                    { type: "include-basic-lands", include: e.target.checked },
                    e.target.checked ? `${plural(basics, "basic land")} added` : `${plural(basics, "basic land")} left out`,
                  )
                }
              />
              Print basic lands ({basics})
            </label>
          )}
          <CardList
            ref={listRef}
            pages={pages}
            capacity={capacity}
            selection={selection}
            onSelect={(next) => select(next, "list")}
            onQuantity={(row, quantity) => {
              changedCard.current = row.card.key;
              change(
                { type: "set-quantity", entryId: row.entry.id, quantity },
                `${cardName(row.card)}, ${plural(quantity, "copy", "copies")}`,
              );
            }}
            onRemove={(row) => {
              focusNext.current = "list";
              change(
                { type: "remove-copies", entryId: row.entry.id, count: row.quantity },
                `${cardName(row.card)} removed`,
              );
            }}
            onMove={(row, page) => setMoving({ row, page })}
            onConfirm={(row) => {
              changedCard.current = row.card.key;
              change(
                { type: "confirm-versions", cardKeys: [row.card.key] },
                `Version of ${cardName(row.card)} confirmed`,
              );
            }}
          />
        </aside>

        <main className="pages" aria-label="Print pages" style={{ "--page-width": `${pageWidth}px` }}>
          {pages.length === 0 && <p>There are no cards to print. Undo, or load another deck.</p>}
          {pages.map((page) => (
            <PagePreview
              key={`${page.sides}-${page.index}`}
              page={page}
              layout={layout}
              columns={sheet.columns}
              showGuides={showGuides}
              selection={selection}
              onSelect={(next) => select(next, "preview")}
              canDrop={(entryId) => {
                const entry = deck.entries.find((e) => e.id === entryId);
                return (
                  entry !== undefined &&
                  entry.pinnedPage !== page.index &&
                  pages.some((p) => p.sides === page.sides && p.rows.some((r) => r.entry.id === entryId)) &&
                  roomOnPage(deck, page.sides, page.index, capacity) > 0 &&
                  cardFor(deck, entry) !== undefined
                );
              }}
              onDrop={(entryId) => {
                const row = pages.flatMap((p) => p.rows).find((r) => r.entry.id === entryId);
                if (row) moveTo(row, 1, page.index);
              }}
            />
          ))}
        </main>
      </div>

      {moving && (
        <MoveDialog
          row={moving.row}
          from={moving.page}
          pages={pages}
          roomOn={(page) => roomOnPage(deck, page.sides, page.index, capacity)}
          onClose={() => setMoving(null)}
          onMove={(toPage) => {
            setMoving(null);
            moveTo(moving.row, moving.row.quantity, toPage);
          }}
          onUnpin={() => {
            setMoving(null);
            focusNext.current = "list";
            change({ type: "unpin", entryId: moving.row.entry.id }, `${cardName(moving.row.card)} placed automatically`);
          }}
        />
      )}
      <p role="status" className="visually-hidden">
        {message}
      </p>
    </div>
  );
}

const findRow = ({ cardKey, page }: Selection): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("[data-row]")].find((row) => row.dataset["row"] === `${page}:${cardKey}`);
