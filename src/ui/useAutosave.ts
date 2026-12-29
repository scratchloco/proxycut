import { useCallback, useEffect, useRef, useState } from "react";
import type { Deck } from "../core/deck";
import type { Papers } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import type { Library } from "../storage/library";
import type { PrintJob, Startup } from "./Editor";

const RETRY_MS = 15_000;

/**
 * Saves the open deck and the paper presets after every change. On the opening page the deck stays in
 * memory and still saves, but a reload no longer brings it back.
 */
export function useAutosave(library: Library, job: PrintJob, start: Startup, atHome: boolean) {
  const [problem, setProblem] = useState(start.problem);
  const [notice, setNotice] = useState(start.notice);
  const [saved, setSaved] = useState<{ deckId: string; id: string; at: Date } | null>(null);
  /** Goes up with every save, so the list of recent decks knows when to look again. */
  const [count, setCount] = useState(0);
  const waiting = useRef<PrintJob | null>(null);
  const busy = useRef(false);
  const lastPapers = useRef<Papers>(start.job.papers);
  /** Goes up to try a failed save again. */
  const [tries, setTries] = useState(0);

  useEffect(() => {
    waiting.current = job;
    if (busy.current) return;
    busy.current = true;
    const work = async (): Promise<void> => {
      // Changes made during a save wait for it, and only the newest is saved.
      for (let next = waiting.current; next; next = waiting.current) {
        waiting.current = null;
        try {
          if (next.papers !== lastPapers.current) {
            await library.savePapers(next.papers);
            lastPapers.current = next.papers;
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
        setNotice("This deck was also changed in another tab or on another device. Your version is now saved as a separate copy.");
      }
      setSaved({ deckId: deck.id, id, at: new Date() });
      setCount((n) => n + 1);
    };
    void work();
  }, [library, job, tries]);

  const hasProblem = problem !== null;
  useEffect(() => {
    if (!library.online) return;
    // Saving online takes a moment, so leaving right after a change could lose it.
    const onLeave = (event: BeforeUnloadEvent): void => {
      if (busy.current || hasProblem) event.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    if (!hasProblem) return () => window.removeEventListener("beforeunload", onLeave);
    const again = (): void => {
      if (document.visibilityState === "visible") setTries((n) => n + 1);
    };
    const timer = setInterval(again, RETRY_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      clearInterval(timer);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [library, hasProblem]);

  const current = saved && saved.deckId === job.deck?.id ? saved : null;
  const savedId = current?.id ?? null;
  useEffect(() => {
    if (atHome) history.replaceState(null, "", location.pathname + location.search);
    else if (savedId) history.replaceState(null, "", `#deck=${encodeURIComponent(savedId)}`);
  }, [atHome, savedId]);
  /** Whether these presets are the ones that were last read or saved. */
  const hasSavedPapers = useCallback((papers: Papers): boolean => !busy.current && lastPapers.current === papers, []);
  return { problem, notice, setNotice, savedId, savedAt: current?.at ?? null, count, hasSavedPapers };
}

/** The deck to reopen after a reload. Each tab keeps its own in its address. */
export function deckInAddress(): string | null {
  return new URLSearchParams(location.hash.slice(1)).get("deck");
}

export function lostPicturesNotice(count: number, online: boolean): string | null {
  if (count === 0) return null;
  return online
    ? `This deck uses ${plural(count, "picture")} of yours that ${count === 1 ? "is" : "are"} not in this browser, because only the images in My cards are saved to your account. Print it from the browser where you added them, or add the cards again.`
    : `This browser no longer has ${plural(count, "picture")} of yours that this deck uses. Restore a backup, or add the cards again.`;
}

export function saveProblem(problem: unknown): string {
  if (problem instanceof SavedDataError) return problem.message;
  console.error(problem);
  const isFull = problem instanceof DOMException && problem.name === "QuotaExceededError";
  return isFull
    ? "Your latest changes are not saved, because this browser's storage is full. Delete a deck you no longer need, or free up space on this device."
    : "Your changes are not saved, because this browser is not letting ProxyMoxy store anything. Private browsing can cause this. Keep this tab open until you have your PDFs.";
}
