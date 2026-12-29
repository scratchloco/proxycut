import type { DeckCard } from "../core/cards";
import type { Deck, Entry } from "../core/deck";
import { archidektDeckId, fetchArchidektDeck } from "./archidekt";
import { readDecklist } from "./decklist";
import { ImportError } from "./errors";
import type { RequestedDeck } from "./request";
import { findVersions } from "./scryfall";

export interface ImportedDeck {
  deck: Deck;
  notes: string[];
}

export interface ImportOptions {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}

/** Turns an Archidekt link or a pasted decklist into a deck that is ready to lay out. */
export async function importDeck(text: string, options: ImportOptions = {}): Promise<ImportedDeck> {
  const requested = await readInput(text, options);
  if (requested.cards.length === 0) throw new ImportError("This deck has no cards to print.");

  const total = requested.cards.length;
  options.onProgress?.(`Looking up ${total} cards on Scryfall`);
  const versions = await findVersions(
    requested.cards.map((c) => c.request),
    {
      ...(options.signal && { signal: options.signal }),
      onProgress: (done) => options.onProgress?.(`Found ${done} of ${total} cards`),
    },
  );

  const cards: Record<string, DeckCard> = {};
  const entries: Entry[] = [];
  requested.cards.forEach(({ request, quantity }, i) => {
    const version = versions[i];
    if (!version) throw new Error("Scryfall lookup returned too few versions");
    // The same printing listed twice, such as a foil and a normal copy, prints the same art.
    const key = version.status === "missing" ? `missing-${i}` : version.printing.scryfallId;
    const existing = entries.find((e) => e.cardKey === key);
    if (existing) {
      existing.quantity += quantity;
      if (version.status === "exact") cards[key] = { key, request, version };
      return;
    }
    cards[key] = { key, request, version };
    entries.push({ id: `${key}/0`, cardKey: key, quantity, pinnedPage: null });
  });
  return { deck: { name: requested.name, cards, entries, includeBasicLands: false }, notes: requested.notes };
}

async function readInput(text: string, options: ImportOptions): Promise<RequestedDeck> {
  const input = text.trim();
  if (!input) throw new ImportError("Paste an Archidekt deck link or a decklist first.");
  const id = archidektDeckId(input);
  if (id) {
    options.onProgress?.("Getting the deck from Archidekt");
    return fetchArchidektDeck(id, options.signal);
  }
  if (/^https?:\/\/\S+$/i.test(input)) {
    throw new ImportError("That link is not an Archidekt deck. Paste a link like archidekt.com/decks/123456, or the decklist itself.");
  }
  return readDecklist(input);
}
