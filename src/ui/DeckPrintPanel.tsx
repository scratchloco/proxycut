import { useEffect, useRef, useState } from "react";
import { facesOf } from "../core/cards";
import type { Deck } from "../core/deck";
import type { Page } from "../core/pagination";
import { printFiles, type PrintFile } from "../core/printPlan";
import type { FindUpscaled } from "../export/cardArt";
import type { Paper } from "../core/papers";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { blurryCards } from "./BlurryNotice";
import { MarkOptions, type MarkChange } from "./MarkOptions";
import { fileName, save } from "./save";

interface DeckPrintPanelProps {
  deck: Deck;
  pages: readonly Page[];
  paper: Paper;
  /** The sheet measurements do not work, so nothing can print. */
  hasProblems: boolean;
  /** Pictures that would print sharper once upscaled. */
  notUpscaled: number;
  findUpscaled: FindUpscaled;
  onMarks: (marks: MarkChange) => void;
  onSettings: () => void;
  onUpscale: () => void;
}

const FILE_NAMES = { "one-sided": "One-sided sheets", "two-sided": "Two-sided sheets" } as const;

export function DeckPrintPanel({
  deck,
  pages,
  paper,
  hasProblems,
  notUpscaled,
  findUpscaled,
  onMarks,
  onSettings,
  onUpscale,
}: DeckPrintPanelProps) {
  const { sheet } = paper;
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const firstButton = useRef<HTMLButtonElement>(null);
  useEffect(() => () => running.current?.abort(), []);

  const files = printFiles(pages, deck.cardBack);
  const blurry = blurryCards(deck).length;
  const empty = pages.flatMap((p) => p.slots).filter((row) => !facesOf(row.card)).length;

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
      <p role="alert" className="error">
        {error}
      </p>
      {hasProblems && <p className="needs-version">The sheet measurements do not work. Fix them in Settings.</p>}
      {empty > 0 && <p className="needs-version">{plural(empty, "slot")} will print empty, because a card needs a version.</p>}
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
