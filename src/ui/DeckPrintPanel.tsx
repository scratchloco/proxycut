import { useEffect, useId, useRef, useState } from "react";
import { facesOf, type CardFace } from "../core/cards";
import type { Deck } from "../core/deck";
import type { Page } from "../core/pagination";
import { printFiles, type PrintFile } from "../core/printPlan";
import type { Paper } from "../core/papers";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { blurryCards } from "./BlurryNotice";
import { readPicture } from "./readPicture";
import { save } from "./save";

interface DeckPrintPanelProps {
  deck: Deck;
  pages: readonly Page[];
  paper: Paper;
  /** The sheet measurements do not work, so nothing can print. */
  hasProblems: boolean;
  onCardBack: (face: CardFace | null) => void;
  onLabels: (on: boolean) => void;
}

const FILE_NAMES = { "one-sided": "One-sided sheets", "two-sided": "Two-sided sheets" } as const;

export function DeckPrintPanel({ deck, pages, paper, hasProblems, onCardBack, onLabels }: DeckPrintPanelProps) {
  const id = useId();
  const { sheet } = paper;
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const firstButton = useRef<HTMLButtonElement>(null);
  const backInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => running.current?.abort(), []);

  const files = printFiles(pages, deck.cardBack);
  const blurry = blurryCards(deck).length;
  const empty = pages.flatMap((p) => p.slots).filter((row) => !facesOf(row.card)).length;

  const download = async (file: PrintFile): Promise<void> => {
    if (running.current) return;
    setError(null);
    if (hasProblems) {
      setError("Fix the sheet measurements first.");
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
        signal: controller.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      save(`${fileName(deck.name)}-${file.sides}.pdf`, "application/pdf", pdf);
      setStatus(`${FILE_NAMES[file.sides]} downloaded`);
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

  const chooseBack = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setError(null);
    const picture = await readPicture(file);
    if (picture) onCardBack({ name: "your card back", previewUrl: picture.url, printUrl: picture.url, bleed: 0 });
    else setError(`${file.name} could not be opened as an image. Try a PNG or JPEG.`);
    // Lets the same file be chosen again after it is removed.
    if (backInput.current) backInput.current.value = "";
  };

  return (
    <details className="panel" open>
      <summary>Print this deck</summary>
      <div className="print-files">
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
              {progress.done} of {progress.total} pictures
            </p>
          </div>
        )}
        <p role="status">{status}</p>
        <p role="alert" className="error">
          {error}
        </p>
        {empty > 0 && <p className="needs-version">{plural(empty, "slot")} will print empty, because a card needs a version.</p>}
        {blurry > 0 && <p>{plural(blurry, "card has a", "cards have a")} blurry scan. You can print anyway.</p>}
        <p>
          Paper: <strong>{paper.name}</strong>
        </p>
        <p className="hint">
          Print at 100% with borderless off.
          {files.some((f) => f.sides === "two-sided") &&
            " For two-sided sheets, turn each sheet like a book page, so the top stays at the top, and match the page numbers in the margin."}
        </p>
        <label className="field-inline">
          <input type="checkbox" checked={sheet.labels} onChange={(event) => onLabels(event.target.checked)} />
          Print the deck name and page number in the margin
        </label>
        <div className="field">
          <label htmlFor={`${id}-back`}>Card back image (optional)</label>
          <input
            ref={backInput}
            id={`${id}-back`}
            type="file"
            accept="image/*"
            aria-describedby={`${id}-back-hint`}
            onChange={(event) => void chooseBack(event.target.files?.[0])}
          />
          <p id={`${id}-back-hint`} className="hint">
            {deck.cardBack
              ? "Your image prints behind every card that has no back of its own."
              : "Backs are off. Adding an image makes every sheet two-sided."}
          </p>
        </div>
        {deck.cardBack && (
          <div>
            <button
              type="button"
              onClick={() => {
                onCardBack(null);
                backInput.current?.focus();
              }}
            >
              Remove card back
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

/** A deck name that every computer accepts as a file name. */
function fileName(deckName: string): string {
  const safe = deckName.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return safe.slice(0, 60) || "deck";
}
