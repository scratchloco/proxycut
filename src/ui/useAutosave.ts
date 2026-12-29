import { useEffect, useRef, useState } from "react";
import type { Deck } from "../core/deck";
import { SavedDataError } from "../core/savedDeck";
import { LETTER_SHEET, type SheetSettings } from "../core/sheet";
import { plural } from "../import/request";
import type { Library } from "../storage/library";
import type { PrintJob, Startup } from "./Editor";

/** Saves the open deck and the sheet measurements after every change. */
export function useAutosave(library: Library, job: PrintJob, start: Startup) {
  const [problem, setProblem] = useState(start.problem);
  const [notice, setNotice] = useState(start.notice);
  const [saved, setSaved] = useState<{ deckId: string; id: string } | null>(null);
  /** Goes up with every save, so the list of recent decks knows when to look again. */
  const [count, setCount] = useState(0);
  const waiting = useRef<PrintJob | null>(null);
  const busy = useRef(false);
  const lastSheet = useRef<SheetSettings>(start.job.sheet);

  useEffect(() => {
    waiting.current = job;
    if (busy.current) return;
    busy.current = true;
    const work = async (): Promise<void> => {
      // Changes made during a save wait for it, and only the newest is saved.
      for (let next = waiting.current; next; next = waiting.current) {
        waiting.current = null;
        try {
          if (next.sheet !== lastSheet.current) {
            await library.saveSheet(next.sheet, LETTER_SHEET);
            lastSheet.current = next.sheet;
            setProblem(null);
          }
          if (next.deck) {
            await saveDeck(next.deck);
            setProblem(null);
          }
        } catch (error) {
          setProblem(saveProblem(error));
        }
      }
      busy.current = false;
    };
    const saveDeck = async (deck: Deck): Promise<void> => {
      const { id, separateCopy } = await library.save(deck);
      if (separateCopy) {
        setNotice("This deck was also changed in another tab. Your version is now saved as a separate copy.");
      }
      history.replaceState(null, "", `#deck=${encodeURIComponent(id)}`);
      setSaved({ deckId: deck.id, id });
      setCount((n) => n + 1);
    };
    void work();
  }, [library, job]);

  const savedId = saved && saved.deckId === job.deck?.id ? saved.id : null;
  return { problem, notice, setNotice, savedId, count };
}

/** The deck to reopen after a reload. Each tab keeps its own in its address. */
export function deckInAddress(): string | null {
  return new URLSearchParams(location.hash.slice(1)).get("deck");
}

export const lostPicturesNotice = (count: number): string | null =>
  count > 0
    ? `This browser no longer has ${plural(count, "picture")} of yours that this deck uses. Restore a backup, or add the cards again.`
    : null;

export function saveProblem(problem: unknown): string {
  if (problem instanceof SavedDataError) return problem.message;
  console.error(problem);
  const isFull = problem instanceof DOMException && problem.name === "QuotaExceededError";
  return isFull
    ? "Your latest changes are not saved, because this browser's storage is full. Delete a deck you no longer need, or free up space on this device."
    : "Your changes are not saved, because this browser is not letting ProxyMoxy store anything. Private browsing can cause this. Keep this tab open until you have your PDFs.";
}
