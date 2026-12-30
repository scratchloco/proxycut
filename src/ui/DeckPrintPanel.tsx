import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cardByKey, countCards } from "../core/deck";
import { cardsPerPage } from "../core/sheet";
import { cardName } from "../core/cards";
import type { Deck } from "../core/deck";
import { paginate, type Page } from "../core/pagination";
import { addPrinted, notPrinted, type Printed } from "../core/printed";
import { printFiles, type PrintFile } from "../core/printPlan";
import type { FindUpscaled } from "../export/cardArt";
import type { Paper } from "../core/papers";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { blurryCards } from "./BlurryNotice";
import { layoutName } from "./LayoutOptions";
import { MarkOptions, type MarkChange } from "./MarkOptions";
import { fileName, save } from "./save";

interface DeckPrintPanelProps {
  deck: Deck;
  pages: readonly Page[];
  paper: Paper;
  /** The sheet measurements do not work, so nothing can print. */
  hasProblems: boolean;
  /** Pictures on these pages that would print sharper once upscaled. */
  notUpscaledOn: (pages: readonly Page[]) => number;
  findUpscaled: FindUpscaled;
  onMarks: (marks: MarkChange) => void;
  onSettings: () => void;
  onUpscale: () => void;
  /** Null forgets that anything was printed. */
  onPrinted: (printed: Printed | null) => void;
  onCorrect: () => void;
}

const FILE_NAMES = { "one-sided": "One-sided sheets", "two-sided": "Two-sided sheets" } as const;

const WHEN = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

const countOf = (deck: Deck): string => plural(countCards(deck), "card");

const MOST_NAMES = 8;

function namesIn(deck: Deck): string {
  const names = [...new Set(deck.entries.map((e) => cardName(cardByKey(deck, e.cardKey))))];
  const more = names.length - MOST_NAMES;
  return `${names.slice(0, MOST_NAMES).join(", ")}${more > 0 ? `, and ${more} more` : ""}`;
}

export function DeckPrintPanel({
  deck: wholeDeck,
  pages: allPages,
  paper,
  hasProblems,
  notUpscaledOn,
  findUpscaled,
  onMarks,
  onSettings,
  onUpscale,
  onPrinted,
  onCorrect,
}: DeckPrintPanelProps) {
  const { sheet } = paper;
  const id = useId();
  /** As it was when this opened, so a PDF can be downloaded again right after it was made. */
  const [before] = useState(wholeDeck.printed);
  const [onlyNew, setOnlyNew] = useState(false);
  const [counted, setCounted] = useState(false);
  const newCards = useMemo(() => {
    if (!before) return null;
    const deck = notPrinted(wholeDeck, before);
    return { deck, pages: paginate(deck, cardsPerPage(sheet)) };
  }, [wholeDeck, before, sheet]);
  const { deck, pages } = onlyNew && newCards ? newCards : { deck: wholeDeck, pages: allPages };
  const notUpscaled = notUpscaledOn(pages);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const firstButton = useRef<HTMLButtonElement>(null);
  useEffect(() => () => running.current?.abort(), []);

  const files = printFiles(pages, deck.cardBack);
  const blurry = blurryCards(deck).length;
  const empty = pages.flatMap((p) => p.slots).filter((row) => row.card.version.status === "missing").length;

  const download = async (file: PrintFile): Promise<void> => {
    if (running.current) return;
    setError(null);
    if (hasProblems) {
      setError("Fix the sheet measurements in Settings first.");
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    setProgress({ done: 0, total: 0 });
    setStatus("Preparing the card art");
    try {
      // The PDF writer is large, so it only loads when it is needed.
      const { makeDeckPdf } = await import("../export/makeDeckPdf");
      const pdf = await makeDeckPdf({
        deck,
        file,
        pageCount: pages.length,
        settings: sheet,
        findUpscaled,
        signal: controller.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      save(`${fileName(deck.name)}-${file.sides}.pdf`, "application/pdf", pdf);
      setStatus(`${FILE_NAMES[file.sides]} downloaded`);
      onPrinted(addPrinted(wholeDeck.printed, file.pages, new Date().toISOString(), (onlyNew && before) || null));
      setCounted(true);
    } catch (problem) {
      // Stops the other pictures too, so a failed export does not keep loading.
      const cancelled = controller.signal.aborted;
      controller.abort();
      setStatus(cancelled ? "Cancelled" : "");
      if (cancelled) return;
      if (!(problem instanceof ImportError)) console.error(problem);
      setError(problem instanceof ImportError ? problem.message : "The PDF could not be made. Try again.");
    } finally {
      running.current = null;
      setProgress(null);
    }
  };

  return (
    <div className="print-files">
      {before && newCards && (
        <fieldset className="print-choice" disabled={progress !== null}>
          <legend>What to print</legend>
          <p className="hint">Last PDF made {WHEN.format(new Date(before.at))}</p>
          <label className="field-inline">
            <input type="radio" name={id} checked={!onlyNew} onChange={() => setOnlyNew(false)} />
            Everything ({countOf(wholeDeck)}, {plural(allPages.length, "page")})
          </label>
          <label className="field-inline">
            <input
              type="radio"
              name={id}
              checked={onlyNew}
              disabled={newCards.pages.length === 0}
              onChange={() => setOnlyNew(true)}
            />
            Only what is new or changed since then (
            {newCards.pages.length === 0
              ? "nothing"
              : `${countOf(newCards.deck)}, ${plural(newCards.pages.length, "page")}`}
            )
          </label>
          {onlyNew && <p className="hint">{namesIn(newCards.deck)}</p>}
        </fieldset>
      )}
      <div className="downloads">
        {files.map((file, i) => (
          <button
            key={file.sides}
            ref={i === 0 ? firstButton : undefined}
            type="button"
            className="primary"
            aria-disabled={progress !== null}
            onClick={() => void download(file)}
          >
            {FILE_NAMES[file.sides]} (PDF, {plural(file.pages.length, "sheet")})
          </button>
        ))}
        {progress && (
          <button
            type="button"
            onClick={() => {
              running.current?.abort();
              // This button is about to go, so focus needs somewhere to be.
              firstButton.current?.focus();
            }}
          >
            Cancel
          </button>
        )}
      </div>
      {progress && (
        <div>
          <progress
            aria-label="Card art prepared"
            value={progress.total ? progress.done : undefined}
            max={progress.total || undefined}
          />
          <p className="hint">
            {progress.done} of {progress.total} pictures. Keep this open until the download starts.
          </p>
        </div>
      )}
      <p role="status">{status}</p>
      {counted && (
        <p>
          These cards now count as printed.{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              onPrinted(before ?? null);
              setCounted(false);
              setStatus("These cards do not count as printed");
              firstButton.current?.focus();
            }}
          >
            They did not print
          </button>
        </p>
      )}
      <p>
        Did some cards print or cut badly?{" "}
        <button type="button" className="link" aria-haspopup="dialog" onClick={onCorrect}>
          Make a correction set
        </button>
      </p>
      <p role="alert" className="error">
        {error}
      </p>
      {hasProblems && <p className="needs-version">The sheet measurements do not work. Fix them in Settings.</p>}
      {empty > 0 && <p className="needs-version">{plural(empty, "slot")} will print empty, because a card has no art.</p>}
      {notUpscaled > 0 && (
        <p>
          {plural(notUpscaled, "picture is", "pictures are")} not upscaled. You can print anyway, or{" "}
          <button type="button" className="link" onClick={onUpscale}>
            upscale them first
          </button>
          .
        </p>
      )}
      {blurry > 0 && <p>{plural(blurry, "card has a", "cards have a")} blurry scan. You can print anyway.</p>}
      <MarkOptions sheet={sheet} onChange={onMarks} />
      <p>
        Print format: <strong>{layoutName(sheet)}</strong>{" "}
        <button type="button" className="link" aria-label="Change print format in settings" onClick={onSettings}>
          Change
        </button>
      </p>
      <p>
        Paper: <strong>{paper.name}</strong>{" "}
        <button type="button" className="link" aria-label="Change paper in settings" onClick={onSettings}>
          Change
        </button>
      </p>
      {paper.notes && <p className="paper-notes">{paper.notes}</p>}
      <p className="hint">
        Print at 100% with borderless off.
        {files.some((f) => f.sides === "two-sided") &&
          " For two-sided sheets, turn each sheet like a book page, so the top stays at the top, and match the page numbers in the margin."}
      </p>
    </div>
  );
}
