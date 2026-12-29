import { useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from "react";
import { cardName, type DeckCard } from "../core/cards";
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
import { applyChanges, findChanges, type DeckChange } from "../core/refresh";
import { record, redo, startHistory, undo, type History } from "../core/history";
import { activePaper, withSheet, type Papers } from "../core/papers";
import { paginate, type Page, type PageRow } from "../core/pagination";
import { isSettled, picturesToUpscale } from "../core/upscale";
import { cardsPerPage, layOutSheet, sheetProblems } from "../core/sheet";
import { ImportError } from "../import/errors";
import { importDeck } from "../import/importDeck";
import { plural } from "../import/request";
import type { Library } from "../storage/library";
import { AddCustomDialog } from "./AddCustomDialog";
import { BackupPanel } from "./BackupPanel";
import { BlurryNotice } from "./BlurryNotice";
import { CardBackField } from "./CardBackField";
import { CardList } from "./CardList";
import { CompareDialog } from "./CompareDialog";
import { DeckPrintPanel } from "./DeckPrintPanel";
import { IconButton } from "./IconButton";
import { ImportForm } from "./ImportForm";
import { MoveDialog } from "./MoveDialog";
import { PaperPanel } from "./PaperPanel";
import { PagePreview } from "./PagePreview";
import { PanelDialog, SettingsSection } from "./PanelDialog";
import { RefreshDialog } from "./RefreshDialog";
import { SavedDecks } from "./SavedDecks";
import { SelectionBar, twoFaced } from "./SelectionBar";
import { SheetPanel } from "./SheetPanel";
import { TestSheetPanel } from "./TestSheetPanel";
import { TokenPicker } from "./TokenPicker";
import { lostPicturesNotice, useAutosave } from "./useAutosave";
import { UpscalePanel } from "./UpscalePanel";
import { useUpscaler } from "./useUpscaler";
import { VersionNotice } from "./VersionNotice";
import { VersionPicker } from "./VersionPicker";

/** What was saved, read once when the page opens. */
export interface Startup {
  job: PrintJob;
  /** Something about the saved deck that the person should know. */
  notice: string | null;
  /** Why nothing can be saved here. */
  problem: string | null;
}

export interface PrintJob {
  deck: Deck | null;
  papers: Papers;
}

type JobAction =
  | { type: "load"; deck: Deck }
  | { type: "deck"; action: DeckAction }
  | { type: "refresh"; latest: Deck; chosen: readonly DeckChange[] }
  | { type: "papers"; papers: Papers }
  | { type: "undo" }
  | { type: "redo" };

function changeJob(history: History<PrintJob>, action: JobAction): History<PrintJob> {
  const job = history.present;
  const capacity = cardsPerPage(activePaper(job.papers).sheet);
  switch (action.type) {
    case "load": {
      const next = { ...job, deck: action.deck };
      return job.deck ? record(history, next) : startHistory(next);
    }
    case "deck": {
      if (!job.deck) return history;
      const deck = changeDeck(job.deck, action.action, capacity);
      return deck === job.deck ? history : record(history, { ...job, deck });
    }
    case "refresh": {
      if (!job.deck) return history;
      const deck = applyChanges(job.deck, action.latest, action.chosen, capacity);
      return record(history, { ...job, deck });
    }
    case "papers":
      return record(history, { ...job, papers: action.papers });
    case "undo":
      return undo(history);
    case "redo":
      return redo(history);
  }
}

/** One card on one page, which is a row in the list. */
interface Spot {
  cardKey: string;
  page: number;
}

type MenuDialog = "decks" | "upscale" | "print" | "settings";

type RefreshState =
  | { status: "idle" | "checking" }
  | { status: "found"; latest: Deck }
  | { status: "failed"; reason: string };

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches("input:not([type=checkbox], [type=range]), textarea");

export function Editor({ library, start }: { library: Library; start: Startup }) {
  const [history, dispatch] = useReducer(changeJob, start.job, startHistory<PrintJob>);
  const { deck, papers } = history.present;
  const paper = activePaper(papers);
  const { sheet } = paper;
  /** Ids of the selected entries. Undo can bring entries back, so ids that are gone are ignored. */
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [refresh, setRefresh] = useState<RefreshState>({ status: "idle" });
  const refreshRequest = useRef<AbortController | null>(null);
  const [moving, setMoving] = useState<{ row: PageRow; page: Page } | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);
  const [picking, setPicking] = useState<{ cardKey: string; sharpOnly: boolean } | null>(null);
  const [choosingTokens, setChoosingTokens] = useState(false);
  const [message, setMessage] = useState("");
  const saving = useAutosave(library, history.present, start);
  const [dialog, setDialog] = useState<MenuDialog | null>(null);
  /** This dialog was opened from the print dialog, so closing it goes back there. */
  const [backToPrint, setBackToPrint] = useState(false);
  const lastDialog = useRef<MenuDialog | null>(null);
  /** Goes up when a backup adds decks, so the list of recent decks knows to look again. */
  const [restores, setRestores] = useState(0);
  const upscaler = useUpscaler(library.upscaled, sheet.card);
  const [comparing, setComparing] = useState<string | null>(null);
  const [showStatus, setShowStatus] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [pageWidth, setPageWidth] = useState(420);
  const listRef = useRef<HTMLElement>(null);
  /** Where keyboard focus goes after a change removes the control that had it. */
  const focusNext = useRef<Spot | "list" | null>(null);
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
    if (wanted && wanted !== "list") {
      (findRow(wanted) ?? listRef.current)?.focus();
      reveal(findPage(wanted.page));
    }
    else if (wanted) listRef.current?.focus({ preventScroll: true });
    else if (changed && document.activeElement === document.body) {
      const page = pages.find((p) => p.rows.some((r) => r.card.key === changed));
      if (page) findRow({ cardKey: changed, page: page.number })?.focus();
    }
  }, [pages]);

  useEffect(() => {
    // The browser returns focus by itself, unless one dialog opened another.
    if (!dialog && lastDialog.current && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(`[data-icon="${lastDialog.current}"]`)?.focus();
    }
    lastDialog.current = dialog;
  }, [dialog]);

  const step = useCallback(
    (direction: "undo" | "redo"): void => {
      const steps = direction === "undo" ? history.past : history.future;
      if (steps.length === 0) return;
      dispatch({ type: direction });
      setMessage(direction === "undo" ? "Change undone" : "Change redone");
    },
    [history],
  );

  const change = (action: DeckAction, announcement: string): void => {
    dispatch({ type: "deck", action });
    setMessage(announcement);
  };

  const selected = deck ? printedEntries(deck).filter((e) => selectedIds.has(e.id)) : [];

  const selectedCards = deck
    ? [...new Set(selected.map((e) => e.cardKey))].flatMap((key) => deck.cards[key] ?? [])
    : [];

  const clearSelection = (): void => {
    // The button that did this is about to go, so focus needs somewhere to be.
    if (document.activeElement?.closest(".selection-bar")) listRef.current?.focus({ preventScroll: true });
    setSelectedIds(new Set());
  };

  const removeSelected = (): void => {
    focusNext.current = "list";
    const cards = plural(new Set(selected.map((e) => e.cardKey)).size, "card");
    change({ type: "remove-entries", entryIds: selected.map((e) => e.id) }, `${cards} removed`);
    setSelectedIds(new Set());
  };

  const regroupSelected = (): void => {
    if (!deck) return;
    const action: DeckAction = { type: "regroup", entryIds: selected.map((e) => e.id) };
    const keys = new Set(selected.map((e) => e.cardKey));
    const landed = paginate(changeDeck(deck, action, capacity), capacity).filter((p) =>
      p.rows.some((r) => r.entry.ownSheet && keys.has(r.card.key)),
    );
    const first = landed[0];
    const row = first?.rows.find((r) => keys.has(r.card.key));
    if (first && row) focusNext.current = { cardKey: row.card.key, page: first.number };
    const where = landed.length === 1 ? "page" : "pages";
    change(action, `${plural(keys.size, "card")} regrouped on ${where} ${landed.map((p) => p.number).join(", ")}`);
    setSelectedIds(new Set());
  };

  const addCustom = (card: DeckCard, quantity: number): void => {
    if (!deck) return;
    setAddingCustom(false);
    const action: DeckAction = { type: "add-custom", card, quantity };
    const landed = paginate(changeDeck(deck, action, capacity), capacity).find((p) => p.rows.some((r) => r.card === card));
    if (landed) focusNext.current = { cardKey: card.key, page: landed.number };
    change(action, `${cardName(card)} added to page ${landed?.number}`);
  };

  const onSelectionKey = useEffectEvent((event: KeyboardEvent): void => {
    if (selected.length === 0 || event.altKey) return;
    const command = event.metaKey || event.ctrlKey;
    if (command && event.key.toLowerCase() === "g") regroupSelected();
    else if (!command && event.key === "Delete") removeSelected();
    else if (!command && event.key === "Escape") {
      clearSelection();
      setMessage("Selection cleared");
    } else return;
    event.preventDefault();
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
      onSelectionKey(event);
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const isRedo = (key === "z" && event.shiftKey) || (key === "y" && event.ctrlKey);
      if (!isRedo && key !== "z") return;
      event.preventDefault();
      step(isRedo ? "redo" : "undo");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step]);

  const load = (loaded: Deck): void => {
    refreshRequest.current?.abort();
    saving.setNotice(null);
    setRefresh({ status: "idle" });
    setDialog(null);
    dispatch({ type: "load", deck: loaded });
    setSelectedIds(new Set());
    focusNext.current = "list";
    const copies = countCopies(printedEntries(loaded));
    setMessage(`${loaded.name} loaded with ${plural(copies, "card")} to print`);
  };

  const checkArchidekt = async (id: string): Promise<void> => {
    if (refresh.status === "checking") return;
    const controller = new AbortController();
    refreshRequest.current = controller;
    setRefresh({ status: "checking" });
    try {
      const latest = await importDeck(`archidekt.com/decks/${id}`, { signal: controller.signal });
      if (!controller.signal.aborted) setRefresh({ status: "found", latest });
    } catch (problem) {
      if (controller.signal.aborted) return;
      if (!(problem instanceof ImportError)) console.error(problem);
      const reason = problem instanceof ImportError ? problem.message : "Something went wrong. Try again.";
      setRefresh({ status: "failed", reason: `Your deck was not changed. ${reason}` });
    }
  };

  const toggle = (row: PageRow, page: Page, from: "list" | "preview"): void => {
    const next = new Set(selected.map((e) => e.id));
    const removed = next.delete(row.entry.id);
    if (!removed) {
      next.add(row.entry.id);
      reveal(from === "list" ? findPage(page.number) : findRow({ cardKey: row.card.key, page: page.number }));
    }
    setSelectedIds(next);
    setMessage(`${plural(next.size, "card")} selected`);
  };

  const moveTo = (row: PageRow, count: number, toPage: number): void => {
    if (!deck) return;
    const action: DeckAction = { type: "move-copies", entryId: row.entry.id, count, toPage };
    const sides = pages.find((p) => p.rows.includes(row))?.sides;
    const after = paginate(changeDeck(deck, action, capacity), capacity);
    const landed = after.find((p) => p.sides === sides && p.rows.some((r) => r.card === row.card && r.entry.pinnedPage === p.index));
    const next = { cardKey: row.card.key, page: landed?.number ?? 1 };
    change(action, `${plural(count, "copy", "copies")} of ${cardName(row.card)} moved to page ${next.page}`);
    focusNext.current = next;
  };

  const openSaved = async (id: string): Promise<void> => {
    const { deck: opened, lostPictures } = await library.open(id);
    load(opened);
    saving.setNotice(lostPicturesNotice(lostPictures));
  };

  const savedDecks = (
    <SavedDecks
      library={library}
      openId={deck && saving.savedId}
      savedCount={saving.count + restores}
      onOpen={openSaved}
    />
  );

  const saveProblem = (
    <div role="alert" className="save-problem">
      {[saving.problem, saving.notice].map((text) => text && <p key={text} className="error">{text}</p>)}
    </div>
  );

  const basics = deck ? countBasicLands(deck) : 0;
  const closeDialog = (): void => {
    setDialog(backToPrint ? "print" : null);
    setBackToPrint(false);
  };
  const openFromPrint = (next: MenuDialog): void => {
    setBackToPrint(true);
    setDialog(next);
  };

  const settings = (
    <PanelDialog
      key="settings"
      title="Settings"
      message={message}
      onClose={closeDialog}
    >
      {deck && (
        <SettingsSection title="Page previews">
          <label className="field-inline">
            <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} />
            Show cut lines, bleed and marks
          </label>
          <label className="field-inline">
            <input type="checkbox" checked={showStatus} onChange={(e) => setShowStatus(e.target.checked)} />
            Show which cards are upscaled
          </label>
        </SettingsSection>
      )}
      {deck && (
        <SettingsSection title="This deck">
          {basics > 0 && (
            <label className="field-inline">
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
          <CardBackField
            cardBack={deck.cardBack}
            onChange={(face) =>
              change({ type: "card-back", face }, face ? "Card back added to every sheet" : "Card back removed")
            }
          />
        </SettingsSection>
      )}
      <SettingsSection title="Paper and sheet">
        <PaperPanel
          papers={papers}
          onChange={(next, announcement) => {
            dispatch({ type: "papers", papers: next });
            setMessage(announcement);
          }}
        />
        <SheetPanel
          sheet={sheet}
          problems={problems}
          onChange={(next) => {
            dispatch({ type: "papers", papers: withSheet(papers, next) });
            setMessage("Sheet measurements changed");
          }}
        />
        <label className="field-inline">
          <input
            type="checkbox"
            checked={sheet.labels}
            onChange={({ target: { checked: labels } }) => {
              dispatch({ type: "papers", papers: withSheet(papers, { ...sheet, labels }) });
              setMessage(labels ? "Sheet labels on" : "Sheet labels off");
            }}
          />
          Print the deck name and page number in the margin
        </label>
        <TestSheetPanel sheet={sheet} />
      </SettingsSection>
      <SettingsSection title="Backup">
        <BackupPanel
          library={library}
          papers={papers}
          onPapers={(next) => dispatch({ type: "papers", papers: next })}
          onRestored={() => setRestores((n) => n + 1)}
        />
      </SettingsSection>
    </PanelDialog>
  );

  const decksDialog = (
    <PanelDialog key="decks" title="Decks" message={message} onClose={() => setDialog(null)}>
      <SettingsSection title="Open a new deck">
        <ImportForm onLoad={load} />
      </SettingsSection>
      {savedDecks}
    </PanelDialog>
  );

  const printDialog = deck && (
    <PanelDialog key="print" title="Print this deck" message={message} onClose={() => setDialog(null)}>
      <DeckPrintPanel
        deck={deck}
        pages={pages}
        paper={paper}
        hasProblems={problems.length > 0}
        notUpscaled={
          picturesToUpscale(pages, deck.cardBack).filter(({ face }) => !isSettled(upscaler.stateOf(face))).length
        }
        findUpscaled={library.upscaled.get}
        onSettings={() => openFromPrint("settings")}
        onUpscale={() => openFromPrint("upscale")}
      />
    </PanelDialog>
  );
  const upscaleDialog = deck && (
    <PanelDialog key="upscale" title="Upscale art" message={message} onClose={closeDialog}>
      <UpscalePanel deck={deck} pages={pages} upscaler={upscaler} />
    </PanelDialog>
  );
  const dialogs = dialog && { decks: decksDialog, upscale: upscaleDialog, print: printDialog, settings }[dialog];

  const menu = (
    <nav className="menu" aria-label="Menu">
      <IconButton icon="decks" label="Decks" opensDialog onClick={() => setDialog("decks")} />
      {deck && <IconButton icon="upscale" label="Upscale art" opensDialog onClick={() => setDialog("upscale")} />}
      {deck && <IconButton icon="print" label="Print this deck" opensDialog onClick={() => setDialog("print")} />}
      <IconButton icon="settings" label="Settings" opensDialog onClick={() => setDialog("settings")} />
    </nav>
  );

  if (!deck) {
    return (
      <main className="welcome">
        <h1>ProxyMoxy</h1>
        <p>Turn a decklist into sheets you can print and cut.</p>
        {saveProblem}
        <div>
          <button type="button" className="primary" aria-haspopup="dialog" onClick={() => setDialog("decks")}>
            Open a deck
          </button>
        </div>
        {menu}
        {dialogs}
      </main>
    );
  }

  /** Moves focus to a card's row once a change is made. */
  const focusCard = (action: DeckAction, cardKey: string): void => {
    const page = paginate(changeDeck(deck, action, capacity), capacity).find((p) => p.rows.some((r) => r.card.key === cardKey));
    focusNext.current = page ? { cardKey, page: page.number } : "list";
  };

  const comparedCard = comparing && deck.cards[comparing];
  const pickingCard = picking && deck.cards[picking.cardKey];
  const copies = countCopies(printedEntries(deck));
  const { source } = deck;
  const latest = refresh.status === "found" ? refresh.latest : null;
  const changes = latest ? findChanges(deck, latest) : [];
  const refreshNote = {
    idle: "",
    checking: "Checking Archidekt",
    found: changes.length === 0 ? "Up to date" : "",
    failed: "",
  }[refresh.status];
  return (
    <div className="app">
      <header className="toolbar">
        <div className="toolbar-title">
          <h1>ProxyMoxy</h1>
          <p>
            <strong>{deck.name}</strong>
          </p>
          {source && (
            <IconButton
              icon="refresh"
              label="Refresh from Archidekt"
              busy={refresh.status === "checking"}
              onClick={() => void checkArchidekt(source.archidektId)}
            />
          )}
          <p>
            {plural(copies, "card")} on {plural(pages.length, "page")}
          </p>
          <p className="hint">{saving.problem ? "Not saved" : saving.savedId ? "Saved" : "Saving"}</p>
          {upscaler.progress && (
            <p className="hint">
              Upscaling, {upscaler.progress.done} of {upscaler.progress.total} done
            </p>
          )}
          <p role="status" className="hint">
            {refreshNote}
          </p>
          <p role="alert" className="error">
            {refresh.status === "failed" && refresh.reason}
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
          <button type="button" aria-disabled={history.past.length === 0} onClick={() => step("undo")}>
            Undo
          </button>
          <button type="button" aria-disabled={history.future.length === 0} onClick={() => step("redo")}>
            Redo
          </button>
        </div>
        {menu}
      </header>

      <div className="workspace">
        <aside className="sidebar" aria-label="Deck">
          {saveProblem}
          {problems.length > 0 && (
            <p className="needs-version">The sheet measurements do not work. Fix them in Settings.</p>
          )}
          {deck.notes.length > 0 && (
            <ul className="notes" aria-label="About this deck">
              {deck.notes.map((note) => (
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
          <BlurryNotice deck={deck} onPick={(card) => setPicking({ cardKey: card.key, sharpOnly: true })} />
          {basics > 0 && !deck.includeBasicLands && (
            <p className="hint">{plural(basics, "basic land")} left out. You can print them from Settings.</p>
          )}
          <CardList
            ref={listRef}
            pages={pages}
            capacity={capacity}
            selected={selectedIds}
            onToggle={(row, page) => toggle(row, page, "list")}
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
            onAddCustom={() => setAddingCustom(true)}
            onTokens={() => setChoosingTokens(true)}
            onPickVersion={(row) => setPicking({ cardKey: row.card.key, sharpOnly: false })}
            stateOf={upscaler.stateOf}
            onCompare={(row) => setComparing(row.card.key)}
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
              cardBack={deck.cardBack}
              showGuides={showGuides}
              stateOf={showStatus ? upscaler.stateOf : null}
              selected={selectedIds}
              onToggle={(row, from) => toggle(row, from, "preview")}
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

      {selected.length > 0 && (
        <SelectionBar
          entries={selected}
          cards={selectedCards}
          onCheckCards={(on) => {
            const cardKeys = twoFaced(selectedCards).map((c) => c.key);
            const cards = plural(cardKeys.length, "card");
            change({ type: "check-cards", cardKeys, on }, on ? `${cards} set to print as check cards` : `${cards} set to print two-sided`);
          }}
          onBleedStyle={(style) =>
            change({ type: "bleed-style", cardKeys: selectedCards.map((c) => c.key), style }, "Bleed changed")
          }
          onRegroup={regroupSelected}
          onPickVersion={(card) => setPicking({ cardKey: card.key, sharpOnly: false })}
          onRemove={removeSelected}
          onClear={clearSelection}
        />
      )}
      {dialogs}
      {latest && changes.length > 0 && (
        <RefreshDialog
          changes={changes}
          onClose={() => setRefresh({ status: "idle" })}
          onApply={(chosen) => {
            focusNext.current = "list";
            dispatch({ type: "refresh", latest, chosen });
            setRefresh({ status: "idle" });
            setMessage(`${plural(chosen.length, "change")} applied from Archidekt`);
          }}
        />
      )}
      {pickingCard && (
        <VersionPicker
          key={pickingCard.key}
          card={pickingCard}
          sharpOnly={picking?.sharpOnly ?? false}
          onClose={() => setPicking(null)}
          onPick={(printing) => {
            setPicking(null);
            const action: DeckAction = { type: "pick-version", cardKey: pickingCard.key, printing };
            focusCard(action, pickingCard.key);
            const version = `${printing.setName} ${printing.collectorNumber}`;
            change(action, `${cardName(pickingCard)} now uses ${version}`);
          }}
        />
      )}
      {comparedCard && (
        <CompareDialog
          card={comparedCard}
          upscaler={upscaler}
          store={library.upscaled}
          onKeepOriginal={(on) => {
            const name = cardName(comparedCard);
            change(
              { type: "keep-original", cardKey: comparedCard.key, on },
              on ? `${name} prints its original art` : `${name} prints its upscaled art`,
            );
          }}
          onClose={() => setComparing(null)}
        />
      )}
      {choosingTokens && (
        <TokenPicker
          deck={deck}
          onClose={() => setChoosingTokens(false)}
          onApply={(tokens) => {
            setChoosingTokens(false);
            if (tokens.length === 0) return;
            const action: DeckAction = { type: "set-tokens", tokens };
            const added = tokens.find((t) => t.copies > 0);
            if (added) focusCard(action, added.card.key);
            change(action, "Tokens updated");
          }}
        />
      )}
      {addingCustom && <AddCustomDialog sheet={sheet} onAdd={addCustom} onClose={() => setAddingCustom(false)} />}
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

/**
 * Shows something in the other half of the screen. On a phone the two halves are one long page, so
 * this does nothing there: it would carry the person away from what they just tapped.
 */
function reveal(target: Element | null | undefined): void {
  const pane = target?.closest(".pages, .sidebar");
  if (pane && getComputedStyle(pane).overflowY === "auto") target?.scrollIntoView({ block: "nearest" });
}

const findPage = (page: number): Element | null => document.querySelector(`[data-page="${page}"]`);

const findRow = ({ cardKey, page }: Spot): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("[data-row]")].find((row) => row.dataset["row"] === `${page}:${cardKey}`);
