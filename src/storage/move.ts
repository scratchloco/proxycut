import { mergePapers, STARTING_PAPERS } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import type { Library } from "./library";

/**
 * Brings decks from the app's first address to its own domain. A browser keeps what each address saved
 * apart, so the old page opens the new one and hands it a backup. Each side only talks to the other's
 * address, and nothing leaves the browser.
 */
export const OLD_ADDRESS = "https://proxymoxy.recasper.workers.dev";
export const NEW_ADDRESS = "https://proxycut.com";
const ARRIVAL = "#bring-decks";

const OPENING_MS = 30_000;
const COPYING_MS = 180_000;

export interface Moved {
  added: number;
  alreadyHere: number;
}

type Message = { kind: "ready" } | { kind: "decks"; file: string } | ({ kind: "done" } & Moved) | { kind: "failed"; reason: string };

export const isArriving = (): boolean => location.hash === ARRIVAL;

function readMessage(data: unknown): Message | null {
  if (typeof data !== "object" || data === null || !("kind" in data)) return null;
  if (data.kind === "ready") return { kind: "ready" };
  if (data.kind === "decks" && "file" in data && typeof data.file === "string") return { kind: "decks", file: data.file };
  if (data.kind === "failed" && "reason" in data && typeof data.reason === "string") return { kind: "failed", reason: data.reason };
  if (data.kind === "done" && "added" in data && "alreadyHere" in data && typeof data.added === "number" && typeof data.alreadyHere === "number") {
    return { kind: "done", added: data.added, alreadyHere: data.alreadyHere };
  }
  return null;
}

/** Waits for one kind of message from one page at one address. */
function hear<K extends Message["kind"]>(from: Window, address: string, kind: K, wait: number, late: string): Promise<Extract<Message, { kind: K }>> {
  return new Promise((resolve, reject) => {
    const stop = (): void => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (event.source !== from || event.origin !== address) return;
      const message = readMessage(event.data);
      if (message?.kind === "failed") {
        stop();
        reject(new SavedDataError(message.reason));
      } else if (message?.kind === kind) {
        stop();
        resolve(message as Extract<Message, { kind: K }>);
      }
    };
    const timer = setTimeout(() => {
      stop();
      reject(new SavedDataError(late));
    }, wait);
    window.addEventListener("message", onMessage);
  });
}

/** On the old address. Has to run right in a click, or the browser does not open the new page. */
export async function sendDecks(library: Library): Promise<Moved> {
  const page = window.open(`${NEW_ADDRESS}/${ARRIVAL}`, "_blank");
  if (!page) throw new SavedDataError("Your browser blocked the new page. Allow pop-ups for this site, then try again.");
  const tell = (message: Message): void => page.postMessage(message, NEW_ADDRESS);
  await hear(page, NEW_ADDRESS, "ready", OPENING_MS, "The new page did not answer. Close it, then try again.");
  let file: string;
  try {
    const papers = await library.papers();
    file = await library.backup(papers === STARTING_PAPERS ? null : papers);
  } catch (problem) {
    const reason = problem instanceof SavedDataError ? problem.message : "Your decks could not be read at the old address.";
    tell({ kind: "failed", reason });
    throw problem;
  }
  const done = hear(page, NEW_ADDRESS, "done", COPYING_MS, "The new page did not say whether your decks arrived. Look for them there.");
  tell({ kind: "decks", file });
  const { added, alreadyHere } = await done;
  return { added, alreadyHere };
}

/** On the new address. Adds the decks, and never replaces one that is already here. */
export async function receiveDecks(library: Library): Promise<Moved> {
  // A reload must not wait for decks again.
  history.replaceState(null, "", "/");
  const page = window.opener as Window | null;
  if (!page) throw new SavedDataError("Open this page from the old address, so that it can send your decks.");
  const tell = (message: Message): void => page.postMessage(message, OLD_ADDRESS);
  const decks = hear(page, OLD_ADDRESS, "decks", COPYING_MS, "The old address did not send your decks. Go back to it, then try again.");
  tell({ kind: "ready" });
  const { file } = await decks;
  try {
    const { added, alreadyHere, papers } = await library.restore(file);
    if (papers) {
      const here = await library.papers();
      const merged = mergePapers(here, papers);
      if (merged !== here) await library.savePapers(merged);
    }
    tell({ kind: "done", added, alreadyHere });
    return { added, alreadyHere };
  } catch (problem) {
    tell({ kind: "failed", reason: problem instanceof SavedDataError ? problem.message : "The new page could not save your decks." });
    throw problem;
  }
}
