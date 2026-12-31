import { useCallback, useEffect, useEffectEvent, useId, useMemo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { withTraits } from "../core/cardGroups";
import { ADDED, cardName, staysPut, type CardTraits, type DeckCard, type Printing } from "../core/cards";
import {
  changeDeck,
  countBasicLands,
  countCards,
  countCopies,
  pageSidesOf,
  printedEntries,
  roomOnPage,
  MAX_COPIES,
  type CardCopies,
  type Deck,
  type DeckAction,
  type DeckSource,
  type Entry,
  type LeftOut,
} from "../core/deck";
import { applyChanges, findChanges, hasNewArt, onlyMoves, type DeckChange } from "../core/refresh";
import { amend, record, redo, startHistory, undo, type History } from "../core/history";
import { activePaper, mergePapers, STARTING_PAPERS, withCutting, withSheet, type Papers } from "../core/papers";
import { paginate, type Page, type PageRow } from "../core/pagination";
import { listOfCards, makePrintList, withPrinted, type Printed } from "../core/printed";
import { placeCopies, type Spot as DropSpot } from "../core/place";
import { isSettled, picturesOf, picturesToUpscale, type DeckPicture } from "../core/upscale";
import { cardsPerPage, CUTTING, layOutSheet, sheetProblems } from "../core/sheet";
import { ImportError } from "../import/errors";
import { importDeck } from "../import/importDeck";
import { plural } from "../import/request";
import { LOG_IN, LOGGED_OUT, type Account } from "../storage/account";
import type { Library } from "../storage/library";
import { canUpscale } from "../upscale/engine";
import { AccountMenu } from "./AccountMenu";
import { AddCustomDialog } from "./AddCustomDialog";
import { BackupPanel } from "./BackupPanel";
import { BlurryNotice } from "./BlurryNotice";
import { CanvasDock, pageWidth, type Zoom } from "./CanvasDock";
import { CardBackField } from "./CardBackField";
import { CardList } from "./CardList";
import { CompareDialog } from "./CompareDialog";
import { savedCuttingAnswer } from "./cuttingAnswer";
import { CuttingQuestion } from "./CuttingQuestion";
import { DeckPrintPanel } from "./DeckPrintPanel";
import { DragLayer, type Dragged, type Landing } from "./DragLayer";
import { DecksPanel } from "./DecksPanel";
import { DeckSwitcher } from "./DeckSwitcher";
import { GroupDialog } from "./GroupDialog";
import { helpTopics } from "./helpTopics";
import { HiddenCards } from "./HiddenCards";
import { IconButton } from "./IconButton";
import { Logo } from "./Logo";
import { RecentDecks } from "./RecentDecks";
import { ImportForm } from "./ImportForm";
import { PrintFormat } from "./PrintFormat";
import { MixSidesField } from "./MixSidesField";
import { MoveDialog } from "./MoveDialog";
import { MyCardsPanel } from "./MyCardsPanel";
import { PagePreview } from "./PagePreview";
import { PickCopiesDialog } from "./PickCopiesDialog";
import { PageStrip } from "./PageStrip";
import { PanelDialog } from "./PanelDialog";
import { RefreshDialog } from "./RefreshDialog";
import { RenamePageDialog } from "./RenamePageDialog";
import { SavedPill } from "./SavedPill";
import { SearchDialog } from "./SearchDialog";
import { SelectionBar, twoFaced } from "./SelectionBar";
import { SheetFields, SheetProblems } from "./SheetFields";
import { SidebarToggle } from "./SidebarToggle";
import { testSheetTitle, TestSheetPanel } from "./TestSheetPanel";
import { TokenPicker } from "./TokenPicker";
import { TopicDialog, type SettingsTopicId, type Topic } from "./TopicDialog";
import { Tour, TourOffer } from "./Tour";
import { deckSteps, hasSeenTour, OPENING_STEPS, saveTourSeen } from "./tourSteps";
import { makeThumb } from "./thumbnail";
import { saveTheme, savedTheme, THEMES, type Theme } from "./theme";
import { lostPicturesNotice, saveProblem as problemText, useAutosave } from "./useAutosave";
import { useLinkedHover } from "./useLinkedHover";
import { UpscalePanel } from "./UpscalePanel";
import { UpscalerField } from "./UpscalerField";
import { madeByOther, savedUpscaler, saveUpscaler, UPSCALERS } from "./upscalers";
import { useSidebar } from "./useSidebar";
import { useUpscaler } from "./useUpscaler";
import { VersionNotice } from "./VersionNotice";
import { VersionPicker } from "./VersionPicker";
import { savedView, saveView, VIEWS, type View } from "./view";
import { ViewField } from "./ViewField";

/** What was saved, read once when the page opens. */
export interface Startup {
  job: PrintJob;
  /** Nothing was saved yet: no decks, and no print settings. */
  isNew: boolean;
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
  /** Presets that undo keeps, because they changed on another device or answer the question about cutting. */
  | { type: "lasting-papers"; papers: Papers }
  /** Null forgets that anything was printed. */
  | { type: "printed"; deckId: string; printed: Printed | null }
  /** What kind of cards these are, for cards saved without that. */
  | { type: "traits"; found: ReadonlyMap<string, CardTraits> }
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
    case "lasting-papers":
      return amend(history, (step) => ({ ...step, papers: action.papers }));
    case "printed":
      return amend(history, (step) => {
        if (step.deck?.id !== action.deckId) return step;
        return { ...step, deck: withPrinted(step.deck, action.printed) };
      });
    case "traits":
      return amend(history, (step) => (step.deck ? { ...step, deck: withTraits(step.deck, action.found) } : step));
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

/** One card in a page preview, counted from 0. */
interface PreviewSpot {
  slot: number;
  page: number;
}

/** Copies about to move, and the half of the screen that asked for it. */
interface Moving {
  row: PageRow;
  page: Page;
  count: number;
  from: "list" | "preview";
}

type MenuDialog = "decks" | "cards" | "upscale" | "print" | "settings" | "help";

type RefreshState =
  | { status: "idle" | "checking" }
  | { status: "found"; latest: Deck }
  | { status: "failed"; reason: string };

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches("input:not([type=checkbox], [type=range]), textarea");

export function Editor({ library, account, start }: { library: Library; account: Account; start: Startup }) {
  const [history, dispatch] = useReducer(changeJob, start.job, startHistory<PrintJob>);
  const { deck, papers } = history.present;
  const { sheet } = activePaper(papers);
  /** Ids of the selected entries. Undo can bring entries back, so ids that are gone are ignored. */
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  /** Several cards can be selected at once. Otherwise, choosing a card lets go of the one before. */
  const [selecting, setSelecting] = useState(false);
  const [refresh, setRefresh] = useState<RefreshState>({ status: "idle" });
  const refreshRequest = useRef<AbortController | null>(null);
  const [moving, setMoving] = useState<Moving | "selected" | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);
  const [searching, setSearching] = useState(false);
  /** The key of a card that has no picture, while the person looks for one. */
  const [supplying, setSupplying] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ cardKey: string; sharpOnly: boolean } | null>(null);
  /** Picking copies for a new print list, and the entries picked from the start. */
  const [picks, setPicks] = useState<{ kind: "correction" | "list"; entryIds: ReadonlySet<string>; fromPrint?: true } | null>(null);
  const [renaming, setRenaming] = useState<Page | null>(null);
  const [grouping, setGrouping] = useState(false);
  const [choosingTokens, setChoosingTokens] = useState(false);
  const [message, setMessage] = useState("");
  /** Why a card is in the deck but not in My cards. */
  const [keepProblem, setKeepProblem] = useState<string | null>(null);
  /** The person went back to the opening page. The deck stays in memory, so nothing can be lost. */
  const [atHome, setAtHome] = useState(false);
  const isEditing = deck !== null && !atHome;
  const saving = useAutosave(library, history.present, start, atHome);
  const [dialog, setDialog] = useState<MenuDialog | null>(null);
  /** The list of decks opens with the form for a new one. */
  const [addingDeck, setAddingDeck] = useState(false);
  /** The page that Settings opens on. Null is its list of topics. */
  const [settingsStart, setSettingsStart] = useState<SettingsTopicId | null>(null);
  /** This dialog was opened from the print dialog, so closing it goes back there. */
  const [backToPrint, setBackToPrint] = useState(false);
  /** "waiting" is after the steps on the opening page, until a deck opens. */
  const [tour, setTour] = useState<"opening" | "waiting" | "deck" | null>(null);
  const [tourSeen, setTourSeen] = useState(hasSeenTour);
  const [askCutting, setAskCutting] = useState(() => {
    const answer = savedCuttingAnswer();
    return answer === "unanswered" || (answer === null && start.isNew);
  });
  /** Someone who already changed their print settings has no need for the question. */
  const isAskingCutting = isEditing && askCutting && papers === STARTING_PAPERS;
  /** New people start with fewer tools. Anyone who already has decks or print settings keeps them all. */
  const [view, setView] = useState<View>(() => savedView() ?? (start.isNew ? "simple" : "advanced"));
  const isSimple = view === "simple";
  useEffect(() => {
    // Not before a deck is open, because someone who then logs in may turn out not to be new.
    if (isEditing) saveView(view);
  }, [isEditing, view]);
  const lastDialog = useRef<MenuDialog | null>(null);
  /** Goes up when a backup adds decks or one is deleted, so the list of recent decks knows to look again. */
  const [restores, setRestores] = useState(0);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const sidebar = useSidebar(zoom, setZoom);
  const sidebarId = useId();
  const [theme, setTheme] = useState<Theme>(savedTheme);
  const [upscalerId, setUpscalerId] = useState(savedUpscaler);
  const upscaler = useUpscaler(upscalerId, library.upscaled, sheet.card);
  const [comparing, setComparing] = useState<string | null>(null);
  /** Off at first, because the icons cover part of the art. */
  const [showStatus, setShowStatus] = useState(false);
  /** What the person did with the line about hidden cards. It starts over with another deck. */
  const [hiddenLine, setHiddenLine] = useState<{ deckId: string; is: "open" | "closed" | "dismissed" } | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  /** The list cannot take focus while it is hidden, so then the pages do. */
  const focusList = (options?: FocusOptions): void => {
    listRef.current?.focus(options);
    if (document.activeElement !== listRef.current) canvasRef.current?.focus({ preventScroll: true });
  };
  const workspace = useRef<HTMLDivElement>(null);
  useLinkedHover(workspace, isEditing);
  /** The deck as it is now, for work that waits on a deck site. */
  const deckNow = useRef(deck);
  useEffect(() => {
    deckNow.current = deck;
  }, [deck]);
  /** The same for the presets. */
  const jobNow = useRef(history.present);
  useEffect(() => {
    jobNow.current = history.present;
  }, [history.present]);
  /** Where keyboard focus goes after a change removes the control that had it. */
  const focusNext = useRef<Spot | PreviewSpot | "list" | null>(null);
  /** The card last changed, in case the change moved its row to another page and dropped focus. */
  const changedCard = useRef<string | null>(null);
  /** The same for a change made in a page preview, where focus stays in the preview. */
  const changedSlot = useRef<PreviewSpot | null>(null);

  const layout = useMemo(() => layOutSheet(sheet), [sheet]);
  const problems = useMemo(() => sheetProblems(sheet), [sheet]);
  const capacity = cardsPerPage(sheet);
  const pages = useMemo(() => (deck ? paginate(deck, capacity) : []), [deck, capacity]);

  useEffect(() => {
    const wanted = focusNext.current;
    const changed = changedCard.current;
    const slot = changedSlot.current;
    focusNext.current = null;
    changedCard.current = null;
    changedSlot.current = null;
    /** Focuses a card's row, or its first copy on the page while the list is hidden. */
    const focusRow = (spot: Spot): void => {
      const row = findRow(spot);
      row?.focus();
      if (row && document.activeElement === row) return;
      const slot = pages.find((p) => p.number === spot.page)?.slots.findIndex((r) => r.card.key === spot.cardKey) ?? -1;
      const preview = row && slot >= 0 ? findSlot({ slot, page: spot.page }) : undefined;
      if (preview) preview.focus();
      else focusList();
    };
    if (wanted && wanted !== "list" && "slot" in wanted) {
      const slot = findSlot(wanted);
      if (slot) slot.focus();
      else focusList();
    } else if (wanted && wanted !== "list") {
      focusRow(wanted);
      reveal(findPage(wanted.page));
    }
    else if (wanted) focusList({ preventScroll: true });
    else if (changed && document.activeElement === document.body) {
      const page = pages.find((p) => p.rows.some((r) => r.card.key === changed));
      if (page) focusRow({ cardKey: changed, page: page.number });
    } else if (slot && document.activeElement === document.body) {
      const next = findSlot(slot);
      if (next) next.focus();
      else focusList({ preventScroll: true });
    }
  }, [pages, isEditing]);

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
    if (document.activeElement?.closest(".selection-bar")) focusList({ preventScroll: true });
    setSelectedIds(new Set());
  };

  const switchSelecting = (on: boolean): void => {
    // The checkboxes are about to go, but the button that brings them back stays.
    if (!on) document.querySelector<HTMLElement>(".select-toggle")?.focus({ preventScroll: true });
    setSelecting(on);
    if (!on) setSelectedIds(new Set());
    setMessage(on ? "Selecting several cards" : "Done selecting");
  };

  const removeSelected = (): void => {
    focusNext.current = "list";
    const cards = plural(new Set(selected.map((e) => e.cardKey)).size, "card");
    change({ type: "remove-entries", entryIds: selected.map((e) => e.id) }, `${cards} removed`);
    setSelectedIds(new Set());
  };

  /** Puts cards on their own pages. Without a name for them, the announcement counts them. */
  const regroup = (entries: readonly Entry[], name?: string): void => {
    if (!deck) return;
    const action: DeckAction = { type: "regroup", entryIds: entries.map((e) => e.id), ...(name && { group: name }) };
    const keys = new Set(entries.map((e) => e.cardKey));
    const landed = paginate(changeDeck(deck, action, capacity), capacity).filter((p) =>
      p.rows.some((r) => r.entry.ownSheet && keys.has(r.card.key)),
    );
    const first = landed[0];
    const row = first?.rows.find((r) => keys.has(r.card.key));
    if (first && row) focusNext.current = { cardKey: row.card.key, page: first.number };
    const where = landed.length === 1 ? "page" : "pages";
    change(action, `${name ?? plural(keys.size, "card")} regrouped on ${where} ${landed.map((p) => p.number).join(", ")}`);
    setSelectedIds(new Set());
  };

  const myCards = account.status === "in" ? account.cards : null;

  /** Saves a card to the account in the background. The deck has it either way. */
  const keepCard = async (card: DeckCard): Promise<void> => {
    if (!myCards) return;
    const name = cardName(card);
    setKeepProblem(null);
    try {
      await myCards.add(card, (face) => makeThumb(face, sheet.card));
      setMessage(`${name} saved to My cards`);
    } catch (problem) {
      setKeepProblem(`${name} is in this deck, but not in My cards. ${problemText(problem)} To try again, open My cards and choose "Save cards from my decks".`);
    }
  };

  const addMyCards = (picked: CardCopies[]): void => {
    if (!deck) return;
    const action: DeckAction = { type: "add-my-cards", cards: picked };
    const next = changeDeck(deck, action, capacity);
    const [first] = picked;
    const page = paginate(next, capacity).find((p) => p.rows.some((r) => r.card.key === first?.card.key));
    if (first && page) focusNext.current = { cardKey: first.card.key, page: page.number };
    setDialog(null);
    change(action, `${plural(countCopies(next.entries) - countCopies(deck.entries), "copy", "copies")} added from My cards`);
  };

  const addCustom = (card: DeckCard, quantity: number, keep: boolean): void => {
    if (!deck) return;
    setAddingCustom(false);
    if (keep) void keepCard(card);
    const action: DeckAction = { type: "add-custom", card, quantity };
    const landed = paginate(changeDeck(deck, action, capacity), capacity).find((p) => p.rows.some((r) => r.card === card));
    if (landed) focusNext.current = { cardKey: card.key, page: landed.number };
    change(action, `${cardName(card)} added to page ${landed?.number}`);
  };

  /** Adds copies of a card that was looked up by name, and says where they went. */
  const addFound = (printing: Printing, quantity: number): string => {
    if (!deck) return "";
    const { name, setCode, collectorNumber } = printing;
    const card: DeckCard = {
      key: `${ADDED}${printing.scryfallId}`,
      request: { name, setCode, collectorNumber },
      version: { status: "exact", printing },
    };
    const action: DeckAction = { type: "add-card", card, quantity };
    const next = changeDeck(deck, action, capacity);
    const added = countCopies(next.entries) - countCopies(deck.entries);
    if (added === 0) return `Your deck already has ${MAX_COPIES} added copies of ${name}`;
    const landed = paginate(next, capacity).findLast((p) => p.rows.some((r) => r.card.key === card.key));
    const announcement = `${added === 1 ? name : `${added} copies of ${name}`} added to page ${landed?.number}`;
    change(action, announcement);
    return announcement;
  };

  const addBlank = (page: Page, spot: DropSpot): void =>
    change({ type: "add-blank", sides: page.sides, toPage: page.index, spot }, `Blank slot added to page ${page.number}`);

  const onSelectionKey = useEffectEvent((event: KeyboardEvent): void => {
    if ((selected.length === 0 && !selecting) || event.altKey) return;
    const command = event.metaKey || event.ctrlKey;
    if (!command && event.key === "Escape" && selecting) switchSelecting(false);
    else if (selected.length === 0) return;
    else if (command && event.key.toLowerCase() === "g" && !isSimple) regroup(selected);
    else if (!command && event.key === "Delete") removeSelected();
    else if (!command && event.key === "Escape") {
      clearSelection();
      setMessage("Selection cleared");
    } else return;
    event.preventDefault();
  });

  useEffect(() => {
    if (!isEditing) return;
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
  }, [step, isEditing]);

  const load = (loaded: Deck): void => {
    refreshRequest.current?.abort();
    saving.setNotice(null);
    setKeepProblem(null);
    setRefresh({ status: "idle" });
    setDialog(null);
    setAtHome(false);
    dispatch({ type: "load", deck: loaded });
    setSelectedIds(new Set());
    setSelecting(false);
    focusNext.current = "list";
    setMessage(`${loaded.name} loaded with ${plural(countCards(loaded), "card")} to print`);
  };

  /**
   * Asks Archidekt for the deck again. `toggled` shows or hides a group it leaves out, which happens
   * at once unless Archidekt has other changes to look over.
   */
  const checkArchidekt = async (source: DeckSource, toggled?: { group: LeftOut; show: boolean }): Promise<void> => {
    if (refresh.status === "checking") return;
    const shown = new Set((source.leftOut ?? []).filter((g) => g.included).map((g) => g.name));
    if (toggled?.show) shown.add(toggled.group.name);
    else if (toggled) shown.delete(toggled.group.name);
    const controller = new AbortController();
    refreshRequest.current = controller;
    setRefresh({ status: "checking" });
    try {
      const latest = await importDeck(`archidekt.com/decks/${source.archidektId}`, {
        signal: controller.signal,
        include: [...shown],
      });
      const here = deckNow.current;
      if (controller.signal.aborted || !here) return;
      const found = findChanges(here, latest);
      if (toggled) {
        const { group, show } = toggled;
        const count = latest.source?.leftOut?.find((g) => g.name === group.name)?.count ?? group.count;
        if (found.length === 0 || onlyMoves(found, show ? count : -group.count)) {
          dispatch({ type: "refresh", latest, chosen: found });
          setRefresh({ status: "idle" });
          setMessage(`${group.name} ${show ? "added to your pages" : "hidden"}`);
          return;
        }
      }
      if (
        found.length === 0 &&
        (hasNewArt(here, latest) || JSON.stringify(here.source?.leftOut) !== JSON.stringify(latest.source?.leftOut))
      ) {
        // Nothing to look over, but art that did not load before is here, or the counts of hidden cards are new.
        dispatch({ type: "refresh", latest, chosen: [] });
      }
      setRefresh({ status: "found", latest });
    } catch (problem) {
      if (controller.signal.aborted) return;
      if (!(problem instanceof ImportError)) console.error(problem);
      const reason = problem instanceof ImportError ? problem.message : "Something went wrong. Try again.";
      setRefresh({ status: "failed", reason: `Your deck was not changed. ${reason}` });
    }
  };

  const toggle = (row: PageRow, page: Page, from: "list" | "preview"): void => {
    const next = new Set(selected.map((e) => e.id).filter((id) => selecting || id === row.entry.id));
    const removed = next.delete(row.entry.id);
    if (!removed) {
      next.add(row.entry.id);
      reveal(from === "list" ? findPage(page.number) : findRow({ cardKey: row.card.key, page: page.number }));
    }
    setSelectedIds(next);
    setMessage(selecting ? `${plural(next.size, "card")} selected` : `${cardName(row.card)} ${removed ? "not " : ""}selected`);
  };

  const moveTo = ({ row, count, from }: Moving, toPage: number): void => {
    if (!deck) return;
    const action: DeckAction = { type: "move-copies", entryId: row.entry.id, count, toPage };
    const sides = pages.find((p) => p.rows.includes(row))?.sides;
    const after = paginate(changeDeck(deck, action, capacity), capacity);
    const landed = after.find((p) => p.sides === sides && p.rows.some((r) => r.card === row.card && r.entry.pinnedPage === p.index));
    const next = { cardKey: row.card.key, page: landed?.number ?? 1 };
    change(action, `${plural(count, "copy", "copies")} of ${cardName(row.card)} moved to page ${next.page}`);
    const slot = landed?.slots.findIndex((r) => r.card === row.card && r.entry.pinnedPage === landed.index) ?? -1;
    focusNext.current = from === "preview" && slot >= 0 ? { slot, page: next.page } : next;
  };

  const planDrop = ({ row, from, count }: Dragged, page: Page, spot: DropSpot): Landing => {
    if (!deck) return { stays: true };
    const isTarget = typeof spot === "number" ? page.slots[spot] === row : spot.beside === row.entry.id;
    if (page.number === from.number && isTarget) return { stays: true };
    if (page.sides !== from.sides) {
      const only = from.sides === "two-sided" ? "Double-faced cards only go on two-sided pages" : `Page ${page.number} is only for double-faced cards`;
      return { refused: only };
    }
    const placed = placeCopies(deck, { entryId: row.entry.id, count, toPage: page.index, spot }, capacity);
    if (placed) return { slot: placed.slot };
    const room = roomOnPage(deck, page.sides, page.index, capacity);
    return {
      refused:
        room === 0
          ? `Page ${page.number} is full of cards that were placed there by hand`
          : `Page ${page.number} only has room for ${room} more, because the rest were placed by hand`,
    };
  };

  /** Returns where the first copy landed. */
  const place = (row: PageRow, count: number, page: Page, spot: DropSpot): PreviewSpot | null => {
    if (!deck) return null;
    const placing = { entryId: row.entry.id, count, toPage: page.index, spot };
    const placed = placeCopies(deck, placing, capacity);
    if (!placed) return null;
    const landed = paginate(placed.deck, capacity).find((p) => p.sides === page.sides && p.index === page.index);
    change(
      { type: "place-copies", ...placing },
      `${cardName(row.card)} moved to page ${landed?.number}, spot ${placed.slot + 1}`,
    );
    return landed ? { slot: placed.slot, page: landed.number } : null;
  };

  /** The art of these cards that is not upscaled, and not waiting to be. */
  const toUpscale = (cards: readonly DeckCard[]): DeckPicture[] =>
    picturesOf(cards).filter(({ face }) => ["none", "failed"].includes(upscaler.stateOf(face)));

  const upscaleCards = async (cards: readonly DeckCard[]): Promise<void> => {
    // The dialog says why this browser cannot, and offers another way.
    if (!canUpscale()) return setDialog("upscale");
    const pictures = toUpscale(cards);
    setMessage(`${plural(pictures.length, "picture")} waiting to be upscaled`);
    const finished = await upscaler.start(pictures);
    if (finished !== null) setMessage(`${plural(finished, "picture")} upscaled`);
  };

  const moveSelected = (toPage: number): void => {
    focusNext.current = "list";
    change(
      { type: "move-entries", entryIds: selected.map((e) => e.id), toPage },
      `${plural(selectedCards.length, "card")} moved together`,
    );
    setSelectedIds(new Set());
  };

  const goHome = (): void => {
    clearSelection();
    setSelecting(false);
    setMessage("");
    setAtHome(true);
  };

  const goBack = (): void => {
    setDialog(null);
    focusNext.current = "list";
    setAtHome(false);
  };

  const openSaved = async (id: string): Promise<void> => {
    // This deck never closed, so its undo steps are still here.
    if (atHome && deck && id === saving.savedId && (await library.isCurrent(deck))) return goBack();
    const { deck: opened, lostPictures } = await library.open(id);
    load(opened);
    saving.setNotice(lostPicturesNotice(lostPictures, library.online));
  };

  /** Shows what another device changed while this tab was out of sight. */
  const catchUp = useEffectEvent(async (): Promise<void> => {
    if (saving.problem) return;
    try {
      const latestPapers = await library.papers();
      const isNew = JSON.stringify(latestPapers) !== JSON.stringify(jobNow.current.papers);
      if (isNew && saving.hasSavedPapers(jobNow.current.papers)) dispatch({ type: "lasting-papers", papers: latestPapers });
      const here = jobNow.current.deck;
      if (!isEditing || !here || !saving.savedId || (await library.isCurrent(here))) return;
      const { deck: opened, lostPictures } = await library.open(saving.savedId);
      // Anything the person does in the meantime comes first.
      if (jobNow.current.deck !== here || document.querySelector("dialog[open]")) return;
      load(opened);
      saving.setNotice(lostPicturesNotice(lostPictures, true));
      setMessage(`${opened.name} updated with changes from another device`);
    } catch (problem) {
      // Saving reports the same problem as soon as there is something to save.
      console.error(problem);
    }
  });

  useEffect(() => {
    if (!library.online) return;
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void catchUp();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [library]);

  const saveProblem = (
    <div role="alert" className="save-problem">
      {[saving.problem, saving.notice, keepProblem].map((text) => text && <p key={text} className="error">{text}</p>)}
      {saving.problem === LOGGED_OUT && (
        <a href={LOG_IN} target="_blank" rel="noreferrer">
          Log in (opens in a new tab)
        </a>
      )}
    </div>
  );

  const basics = deck ? countBasicLands(deck) : 0;
  const showBasics = (include: boolean): void =>
    change({ type: "include-basic-lands", include }, `${plural(basics, "basic land")} ${include ? "added" : "left out"}`);
  const changePapers = (next: Papers, announcement: string): void => {
    dispatch({ type: "papers", papers: next });
    setMessage(announcement);
  };
  const closeDialog = (): void => {
    setDialog(backToPrint ? "print" : null);
    setBackToPrint(false);
  };
  const openFromPrint = (next: MenuDialog): void => {
    setBackToPrint(true);
    setDialog(next);
  };

  const openDecks = (adding: boolean): void => {
    setAddingDeck(adding);
    setDialog("decks");
  };

  const accountMenu = (
    <AccountMenu
      account={account}
      library={library}
      openId={isEditing ? saving.savedId : null}
      changes={restores}
      onOpen={openSaved}
      onAll={() => openDecks(false)}
      onMyCards={() => setDialog("cards")}
      onCopied={(copied) => {
        const merged = mergePapers(papers, copied);
        if (merged !== papers) dispatch({ type: "papers", papers: merged });
        setRestores((n) => n + 1);
      }}
    />
  );

  const startTour = (): void => {
    setDialog(null);
    // The first step is about the list.
    if (isEditing && sidebar.isHidden) sidebar.toggle();
    setTour(isEditing ? "deck" : "opening");
  };
  const endTour = (): void => {
    setTour(null);
    setTourSeen(true);
    saveTourSeen();
  };

  const changeView = (next: View): void => {
    setView(next);
    saveView(next);
    // The Simple view has no way to act on several cards, or to let go of them.
    if (next === "simple") {
      setSelecting(false);
      setSelectedIds(new Set());
    }
    setMessage(`View: ${VIEWS[next]}`);
  };

  const settingsTopics: Topic<SettingsTopicId>[] = [
    { id: "view", title: "View", value: VIEWS[view], content: <ViewField view={view} onChange={changeView} /> },
    {
      id: "format",
      title: "Print format",
      value: CUTTING[sheet.cutting],
      // The marks for the Cameo are measured on this page.
      needsFixing: problems.length > 0 && sheet.cutting === "cameo",
      content: (
        <PrintFormat papers={papers} problems={problems} onChange={changePapers}>
          {isEditing && (
            <MixSidesField
              mixed={deck.mixSides ?? false}
              onChange={(on) => change({ type: "mix-sides", on }, on ? "Two-sided cards mixed with the rest" : "Two-sided cards on their own pages")}
            />
          )}
        </PrintFormat>
      ),
    },
    {
      id: "measurements",
      title: "Sheet measurements",
      needsFixing: problems.length > 0,
      content: (
        <>
          <SheetFields sheet={sheet} onChange={(next, announcement) => changePapers(withSheet(papers, next), announcement)} />
          <SheetProblems problems={problems} />
        </>
      ),
    },
    { id: "test-sheet", title: testSheetTitle(sheet), content: <TestSheetPanel sheet={sheet} /> },
    ...(isEditing
      ? [
          {
            id: "card-back" as const,
            title: deck.isList ? "Card back for this print list" : "Card back for this deck",
            value: deck.cardBack ? "On" : "Off",
            content: (
              <CardBackField
                cardBack={deck.cardBack}
                onChange={(face) =>
                  change({ type: "card-back", face }, face ? "Card back added to every sheet" : "Card back removed")
                }
              />
            ),
          },
        ]
      : []),
    {
      id: "upscaler",
      title: "Upscaler",
      value: UPSCALERS[upscalerId].name,
      content: (
        <UpscalerField
          upscaler={upscaler}
          deck={isEditing ? { id: deck.id, pictures: picturesToUpscale(pages, deck.cardBack) } : null}
          onMessage={setMessage}
          onChange={(next) => {
            setUpscalerId(next);
            saveUpscaler(next);
            setMessage(`Upscaler: ${UPSCALERS[next].name}`);
          }}
        />
      ),
    },
    {
      id: "theme",
      title: "Theme",
      value: THEMES[theme],
      content: (
        <>
          <label htmlFor="theme" className="visually-hidden">
            Theme
          </label>
          <select
            id="theme"
            value={theme}
            onChange={({ target }) => {
              const next = target.value as Theme;
              setTheme(next);
              saveTheme(next);
            }}
          >
            {Object.entries(THEMES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </>
      ),
    },
    {
      id: "backup",
      title: "Backup",
      content: (
        <BackupPanel
          library={library}
          papers={papers}
          onPapers={(next) => dispatch({ type: "papers", papers: next })}
          onRestored={() => setRestores((n) => n + 1)}
        />
      ),
    },
  ];
  const settings = (
    <TopicDialog key="settings" title="Settings" topics={settingsTopics} startAt={settingsStart} message={message} onClose={closeDialog} />
  );

  const helpDialog = (
    <TopicDialog
      key="help"
      title="Help"
      topics={helpTopics({
        account: account.status,
        isSimple,
        onSettings: (topic) => {
          setSettingsStart(topic);
          setDialog("settings");
        },
        onUpscale: isEditing ? () => setDialog("upscale") : null,
      })}
      startAt={null}
      intro={
        <button type="button" className="primary start-tour" onClick={startTour}>
          Take the tour
        </button>
      }
      message={message}
      onClose={() => setDialog(null)}
    />
  );

  const decksDialog = (
    <PanelDialog key="decks" title="Decks" message={message} onClose={() => setDialog(null)}>
      <DecksPanel
        startAdding={addingDeck}
        onLoad={load}
        library={library}
        openId={isEditing ? saving.savedId : null}
        savedCount={saving.count + restores}
        onOpen={openSaved}
        onChanged={() => setRestores((n) => n + 1)}
      />
    </PanelDialog>
  );

  const cardsDialog = myCards && (
    <PanelDialog key="cards" title="My cards" message={message} onClose={() => setDialog(null)}>
      <MyCardsPanel
        cards={myCards}
        sheet={sheet}
        deckName={isEditing ? deck.name : null}
        onAdd={addMyCards}
        onPrint={(picked) => {
          load(listOfCards(picked, crypto.randomUUID()));
          setDialog("print");
        }}
      />
    </PanelDialog>
  );

  const printDialog = deck && (
    <PanelDialog key="print" title="Print this deck" message={message} onClose={() => setDialog(null)}>
      <DeckPrintPanel
        deck={deck}
        pages={pages}
        sheet={sheet}
        hasProblems={problems.length > 0}
        notUpscaledOn={(shown) =>
          picturesToUpscale(shown, deck.cardBack).filter(({ face }) => !isSettled(upscaler.stateOf(face))).length
        }
        onPrinted={(printed) => dispatch({ type: "printed", deckId: deck.id, printed })}
        onCorrect={() => {
          setDialog(null);
          setPicks({ kind: "correction", entryIds: new Set(), fromPrint: true });
        }}
        findUpscaled={library.upscaled.get}
        onSettings={() => {
          setSettingsStart("format");
          openFromPrint("settings");
        }}
        onUpscale={() => openFromPrint("upscale")}
      />
    </PanelDialog>
  );
  const upscaleDialog = deck && (
    <PanelDialog key="upscale" title="Upscale art" message={message} onClose={closeDialog}>
      <UpscalePanel
        deck={deck}
        pages={pages}
        upscaler={upscaler}
        info={UPSCALERS[upscalerId]}
        onChangeUpscaler={() => {
          setSettingsStart("upscaler");
          setDialog("settings");
        }}
      />
    </PanelDialog>
  );
  const dialogs = dialog && { decks: decksDialog, cards: cardsDialog, upscale: upscaleDialog, print: printDialog, settings, help: helpDialog }[dialog];

  const openSettings = (): void => {
    setSettingsStart(null);
    setDialog("settings");
  };
  const settingsButton = <IconButton icon="settings" label="Settings" opensDialog onClick={openSettings} />;
  const helpButton = <IconButton icon="help" label="Help" opensDialog onClick={() => setDialog("help")} />;

  if (!deck || atHome) {
    return (
      <main className="welcome">
        <div className="welcome-corner">
          {helpButton}
          {settingsButton}
          {accountMenu}
        </div>
        <Logo large />
        <ImportForm linkOnly large onLoad={load} />
        <button type="button" className="link" aria-haspopup="dialog" onClick={() => openDecks(true)}>
          Paste a decklist instead
        </button>
        {!tourSeen && (
          <p>
            New here?{" "}
            <button type="button" className="link" aria-haspopup="dialog" onClick={startTour}>
              Take the tour
            </button>
          </p>
        )}
        {saveProblem}
        {deck && !saving.savedId && (
          <button type="button" onClick={goBack}>
            Go back to {deck.name}
          </button>
        )}
        {/* Someone who is logged in has them in the account menu. */}
        {account.status !== "in" && (
          <RecentDecks
            library={library}
            savedCount={saving.count + restores}
            onOpen={openSaved}
            onAll={() => openDecks(false)}
          />
        )}
        {dialogs}
        {tour === "opening" && (
          <Tour
            steps={OPENING_STEPS}
            onSkip={endTour}
            onDone={() => {
              setTour("waiting");
              document.querySelector<HTMLElement>(".get-deck input")?.focus();
            }}
          />
        )}
      </main>
    );
  }

  /** Moves focus to a card's row once a change is made. */
  const focusCard = (action: DeckAction, cardKey: string): void => {
    const page = paginate(changeDeck(deck, action, capacity), capacity).find((p) => p.rows.some((r) => r.card.key === cardKey));
    focusNext.current = page ? { cardKey, page: page.number } : "list";
  };

  const selectedSides = new Set(selectedCards.map((card) => pageSidesOf(deck, card)));
  const [firstSide] = selectedSides;
  const comparedCard = comparing && deck.cards[comparing];
  const pickingCard = picking && deck.cards[picking.cardKey];
  const suppliedCard = supplying === null ? undefined : deck.cards[supplying];
  const [onlySelected] = selected;
  const onlyPage = onlySelected && pages.find((p) => p.rows.some((r) => r.entry.id === onlySelected.id));
  const hasRoom = (page: Page): boolean => roomOnPage(deck, page.sides, page.index, capacity) > 0;
  const copies = countCards(deck);
  const { source } = deck;
  const hiddenChoice = hiddenLine?.deckId === deck.id ? hiddenLine.is : "closed";
  // A dismissed line comes back through Add Card, which the Simple view does not have.
  const hiddenIs = isSimple && hiddenChoice === "dismissed" ? "closed" : hiddenChoice;
  const latest = refresh.status === "found" ? refresh.latest : null;
  const changes = latest ? findChanges(deck, latest) : [];
  const refreshNote = {
    idle: "",
    checking: "Checking Archidekt",
    found: changes.length === 0 ? "Up to date" : "",
    failed: "",
  }[refresh.status];
  return (
    <div className="app" data-view={view}>
      <header className="toolbar">
        <div className="toolbar-title">
          <Logo onHome={goHome} />
          <DeckSwitcher
            name={deck.name}
            library={library}
            openId={saving.savedId}
            savedCount={saving.count + restores}
            onOpen={openSaved}
            onLoad={load}
            onPaste={() => openDecks(true)}
            onRename={(name) => change({ type: "rename", name }, `Renamed to ${name}`)}
            {...(!source && {
              onDuplicate: () => load({ ...withPrinted(deck, null), id: crypto.randomUUID(), name: `${deck.name} copy` }),
            })}
          />
          {source && (
            <IconButton
              icon="refresh"
              label="Re-sync from Archidekt"
              busy={refresh.status === "checking"}
              onClick={() => void checkArchidekt(source)}
            />
          )}
          <SavedPill state={saving.problem ? "Not saved" : saving.savedId ? "Saved" : "Saving"} savedAt={saving.savedAt} />
          <p role="status" className="hint">
            {refreshNote}
          </p>
        </div>
        <p className="stats">
          {plural(copies, "card")} <span aria-hidden="true">·</span> {plural(pages.length, "page")}
          {upscaler.progress && (
            <>
              {" "}
              <span aria-hidden="true">·</span> {upscaler.progress.done} of {upscaler.progress.total} upscaled
            </>
          )}
        </p>
        <div className="toolbar-actions">
          <IconButton icon="undo" label="Undo" disabled={history.past.length === 0} onClick={() => step("undo")} />
          <IconButton icon="redo" label="Redo" disabled={history.future.length === 0} onClick={() => step("redo")} />
          <IconButton icon="upscale" label="Upscale art" opensDialog onClick={() => setDialog("upscale")} />
          {helpButton}
          {settingsButton}
          <button
            type="button"
            className="primary"
            data-icon="print"
            aria-haspopup="dialog"
            onClick={() => setDialog("print")}
          >
            Print / Export PDF
          </button>
        </div>
        {accountMenu}
      </header>

      <div ref={workspace} className="workspace" data-list-hidden={sidebar.isHidden}>
        <aside id={sidebarId} className="sidebar" aria-label="Deck">
          {saveProblem}
          {!tourSeen && <TourOffer onStart={startTour} onDismiss={endTour} />}
          <p role="alert" className="error">
            {refresh.status === "failed" && refresh.reason}
          </p>
          {/* The dialogs that start this show the problem themselves. */}
          <p role="alert" className="error">
            {!dialog && !comparing && upscaler.problem}
          </p>
          {problems.length > 0 && (
            <p className="needs-version">The sheet measurements do not work. Fix them in Settings.</p>
          )}
          <HiddenCards
            deck={deck}
            basics={basics}
            busy={refresh.status === "checking"}
            line={hiddenIs}
            canDismiss={!isSimple}
            onLine={(is) => setHiddenLine({ deckId: deck.id, is })}
            onBasics={showBasics}
            onLeftOut={(group, show) => source && void checkArchidekt(source, { group, show })}
          />
          <VersionNotice
            deck={deck}
            onConfirm={(cardKeys) => {
              focusNext.current = "list";
              change({ type: "confirm-versions", cardKeys }, `${plural(cardKeys.length, "version")} confirmed`);
            }}
          />
          <BlurryNotice deck={deck} onPick={(card) => setPicking({ cardKey: card.key, sharpOnly: true })} />
          <CardList
            ref={listRef}
            pages={pages}
            capacity={capacity}
            isSimple={isSimple}
            printBleed={sheet.printBleed}
            selected={selectedIds}
            selecting={selecting}
            onSelecting={switchSelecting}
            onGroup={() => setGrouping(true)}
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
            onSearch={() => setSearching(true)}
            onAddCustom={() => setAddingCustom(true)}
            onMyCards={myCards && (() => setDialog("cards"))}
            onSupply={(row) => setSupplying(row.card.key)}
            canAddBlank={hasRoom}
            onAddBlank={(page) => addBlank(page, Math.min(page.slots.length, capacity - 1))}
            onTokens={() => setChoosingTokens(true)}
            onHidden={
              basics > 0 || source?.leftOut?.length
                ? () => {
                    // The line may have been dismissed, so it has to be back before it can take focus.
                    flushSync(() => setHiddenLine({ deckId: deck.id, is: "open" }));
                    document.querySelector<HTMLElement>(".hidden-cards .link")?.focus();
                  }
                : null
            }
            onPickVersion={(row) => setPicking({ cardKey: row.card.key, sharpOnly: false })}
            stateOf={upscaler.stateOf}
            madeByOther={(card) => madeByOther(card, upscaler)}
            onCompare={(row) => setComparing(row.card.key)}
            onMove={(row, page) => setMoving({ row, page, count: row.quantity, from: "list" })}
            onSelectPage={(page) => {
              const next = new Set([...selected, ...page.rows.map((r) => r.entry)].map((e) => e.id));
              setSelectedIds(next);
              setMessage(`${plural(next.size, "card")} selected`);
            }}
            onRenamePage={setRenaming}
            onClearPage={(page) => {
              focusNext.current = "list";
              const rows = page.rows.map((r) => ({ entryId: r.entry.id, count: r.quantity }));
              change({ type: "clear-page", rows }, `Page ${page.number} cleared`);
            }}
            onConfirm={(row) => {
              changedCard.current = row.card.key;
              change(
                { type: "confirm-versions", cardKeys: [row.card.key] },
                `Version of ${cardName(row.card)} confirmed`,
              );
            }}
          />
          {/* In the Simple view, a chosen card has its actions in its row and on its page. */}
          {selected.length > 0 && !isSimple && (
            <SelectionBar
              entries={selected}
              cards={selectedCards}
              onCheckCards={(on) => {
                const cardKeys = twoFaced(selectedCards).map((c) => c.key);
                const cards = plural(cardKeys.length, "card");
                change({ type: "check-cards", cardKeys, on }, on ? `${cards} set to print as check cards` : `${cards} set to print two-sided`);
              }}
              onBleedStyle={
                sheet.printBleed
                  ? (style) => change({ type: "bleed-style", cardKeys: selectedCards.map((c) => c.key), style }, "Bleed changed")
                  : null
              }
              isUpscaled={toUpscale(selectedCards).length === 0}
              onUpscale={() => void upscaleCards(selectedCards)}
              onMove={() => setMoving("selected")}
              onRegroup={() => regroup(selected)}
              onPickVersion={(card) => setPicking({ cardKey: card.key, sharpOnly: false })}
              onAddBlank={
                onlySelected && onlyPage && hasRoom(onlyPage)
                  ? () => addBlank(onlyPage, { beside: onlySelected.id, after: false })
                  : null
              }
              onCorrect={() => setPicks({ kind: "correction", entryIds: new Set(selected.map((e) => e.id)) })}
              onSaveList={() => setPicks({ kind: "list", entryIds: new Set(selected.map((e) => e.id)) })}
              onRemove={removeSelected}
              onClear={clearSelection}
            />
          )}
        </aside>

        <main ref={canvasRef} className="canvas" aria-label="Print pages" tabIndex={-1}>
          <SidebarToggle controls={sidebarId} isHidden={sidebar.isHidden} onToggle={sidebar.toggle} />
          <div className="pages" style={{ "--page-width": pageWidth(zoom) }}>
            {pages.length === 0 && <p>There are no cards to print. Undo, or load another deck.</p>}
            {pages.map((page) => (
              <PagePreview
                key={`${page.sides}-${page.index}`}
                page={page}
                layout={layout}
                sheet={sheet}
                cardBack={deck.cardBack}
                stateOf={upscaler.stateOf}
                showStatus={showStatus && !isSimple}
                upscaleShare={upscaler.share}
                onUpscale={(row) => void upscaleCards([row.card])}
                selected={selectedIds}
                selecting={selecting}
                onMove={isSimple ? null : (row, from) => setMoving({ row, page: from, count: 1, from: "preview" })}
                onRemove={(row, from, slot) => {
                  changedSlot.current = { slot, page: from.number };
                  const name = cardName(row.card);
                  change(
                    { type: "remove-copies", entryId: row.entry.id, count: 1 },
                    row.entry.quantity > 1 ? `One copy of ${name} removed` : `${name} removed`,
                  );
                }}
                onQuantity={(row, quantity, from, slot) => {
                  // With fewer copies this one may go, and the copy before it is the closest.
                  changedSlot.current = { slot: quantity < row.entry.quantity ? Math.max(0, slot - 1) : slot, page: from.number };
                  change(
                    { type: "set-quantity", entryId: row.entry.id, quantity },
                    `${cardName(row.card)}, ${plural(quantity, "copy", "copies")}`,
                  );
                }}
                onToggle={(row, from) => toggle(row, from, "preview")}
                onPickVersion={(row) => setPicking({ cardKey: row.card.key, sharpOnly: false })}
              />
            ))}
          </div>
          <PageStrip pages={pages} cardBack={deck.cardBack} />
          {pages.length > 0 && (
            <CanvasDock
              zoom={zoom}
              onZoom={setZoom}
              showStatus={showStatus}
              onShowStatus={isSimple ? null : setShowStatus}
            />
          )}
        </main>
      </div>

      {!isSimple && (
        <DragLayer
          root={workspace}
          pages={pages}
          layout={layout}
          plan={planDrop}
          onDrop={(dragged, page, spot) => place(dragged.row, dragged.count, page, spot)}
          onRefused={setMessage}
        />
      )}
      {isAskingCutting ? (
        <CuttingQuestion
          onAnswer={(cutting) => {
            setAskCutting(false);
            dispatch({ type: "lasting-papers", papers: withCutting(papers, cutting) });
            setMessage(`Cutting method: ${CUTTING[cutting]}`);
            focusList({ preventScroll: true });
          }}
        />
      ) : (
        dialogs
      )}
      {!isAskingCutting && !dialog && (tour === "deck" || tour === "waiting") && <Tour steps={deckSteps(view)} onSkip={endTour} onDone={endTour} />}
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
          isSimple={isSimple}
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
      {picks && (
        <PickCopiesDialog
          {...(picks.kind === "correction"
            ? { title: "Make a correction set", action: "Make correction set", name: `${deck.name} corrections` }
            : { title: "Save as print list", action: "Save print list", name: `${deck.name} list` })}
          deckName={deck.name}
          pages={pages}
          columns={sheet.columns}
          picked={picks.entryIds}
          onClose={() => {
            setPicks(null);
            if (picks.fromPrint) setDialog("print");
          }}
          onPick={(name, copies) => {
            setPicks(null);
            load(makePrintList(deck, copies, crypto.randomUUID(), name));
            // A correction set is ready to print. A list may still need more copies.
            if (picks.kind === "correction") setDialog("print");
          }}
        />
      )}
      {renaming && (
        <RenamePageDialog
          page={renaming}
          onRename={(name) => {
            const label = name || renaming.group;
            change(
              { type: "name-page", sides: renaming.sides, page: renaming.index, name },
              `Page ${renaming.number} ${label ? `is now called ${label}` : "has no name now"}`,
            );
          }}
          onClose={() => setRenaming(null)}
        />
      )}
      {grouping && (
        <GroupDialog
          deck={deck}
          capacity={capacity}
          onFound={(found) => dispatch({ type: "traits", found })}
          onClose={() => setGrouping(false)}
          onGroup={(group) => {
            setGrouping(false);
            regroup(group.entries, group.name);
          }}
          onPack={() => {
            setGrouping(false);
            focusNext.current = "list";
            const action: DeckAction = { type: "pack" };
            change(action, `All cards packed onto ${plural(paginate(changeDeck(deck, action, capacity), capacity).length, "page")}`);
            setSelectedIds(new Set());
          }}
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
      {addingCustom && <AddCustomDialog sheet={sheet} canKeep={myCards !== null} onAdd={addCustom} onClose={() => setAddingCustom(false)} />}
      {searching && <SearchDialog onAdd={addFound} onClose={() => setSearching(false)} />}
      {suppliedCard && (
        <AddCustomDialog
          sheet={sheet}
          card={suppliedCard}
          canKeep={myCards !== null}
          onClose={() => setSupplying(null)}
          onAdd={(made, _, keep) => {
            const { version } = made;
            setSupplying(null);
            if (version.status !== "custom") return;
            if (keep) void keepCard(made);
            const action: DeckAction = { type: "use-pictures", cardKey: suppliedCard.key, faces: version.faces };
            focusCard(action, suppliedCard.key);
            change(action, `${cardName(suppliedCard)} now uses your picture`);
          }}
        />
      )}
      {moving === "selected" && (
        <MoveDialog
          subject={plural(selectedCards.length, "selected card")}
          count={countCopies(selected)}
          sides={selectedSides.size === 1 ? firstSide : undefined}
          from={null}
          pages={pages}
          capacity={capacity}
          roomOn={(page) =>
            roomOnPage(deck, page.sides, page.index, capacity) +
            countCopies(selected.filter((e) => e.pinnedPage === page.index))
          }
          onClose={() => setMoving(null)}
          onMove={(toPage) => {
            setMoving(null);
            moveSelected(toPage);
          }}
        />
      )}
      {moving && moving !== "selected" && (
        <MoveDialog
          subject={
            moving.count === 1
              ? `${moving.row.entry.quantity > 1 && moving.from === "preview" ? "one copy of " : ""}${cardName(moving.row.card)}`
              : `${moving.count} copies of ${cardName(moving.row.card)}`
          }
          count={moving.count}
          sides={moving.page.sides}
          from={moving.page}
          pages={pages}
          capacity={capacity}
          roomOn={(page) => roomOnPage(deck, page.sides, page.index, capacity)}
          onClose={() => setMoving(null)}
          onMove={(toPage) => {
            setMoving(null);
            moveTo(moving, toPage);
          }}
          onPlace={(page, slot) => {
            setMoving(null);
            const landed = place(moving.row, moving.count, page, slot);
            if (moving.from === "preview") focusNext.current = landed;
            else changedCard.current = moving.row.card.key;
          }}
          {...(moving.row.entry.pinnedPage !== null &&
            !staysPut(moving.row.card) && {
              onUnpin: () => {
                setMoving(null);
                focusNext.current = "list";
                change({ type: "unpin", entryId: moving.row.entry.id }, `${cardName(moving.row.card)} placed automatically`);
              },
            })}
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

/** The card in this slot of a page preview, or the last one when the page has fewer now. */
function findSlot({ slot, page }: PreviewSpot): HTMLElement | undefined {
  const cards = [...document.querySelectorAll<HTMLElement>(`[data-page="${page}"] .sheet[data-side="front"] .slot-button`)];
  return cards[slot] ?? cards.at(-1);
}
