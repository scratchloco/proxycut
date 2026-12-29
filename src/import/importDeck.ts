import type { CardRequest, DeckCard } from "../core/cards";
import type { Deck, Entry } from "../core/deck";
import { archidektDeckId, fetchArchidektDeck } from "./archidekt";
import { readDecklist } from "./decklist";
import { ImportError } from "./errors";
import type { RequestedDeck } from "./request";
import { findVersions } from "./scryfall";

export interface ImportOptions {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  /** Categories to print even though Archidekt does not count them in the deck. */
  include?: readonly string[];
}

/** Turns an Archidekt link or a pasted decklist into a deck that is ready to lay out. */
export async function importDeck(text: string, options: ImportOptions = {}): Promise<Deck> {
  const archidektId = archidektDeckId(text.trim());
  const requested = await readInput(text, archidektId, options);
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
    const key = "printing" in version ? version.printing.scryfallId : missingKey(request);
    const existing = entries.find((e) => e.cardKey === key);
    if (existing) {
      existing.quantity += quantity;
      if (version.status === "exact") cards[key] = { key, request, version };
      return;
    }
    cards[key] = { key, request, version };
    entries.push({ id: `${key}/0`, cardKey: key, quantity, pinnedPage: null });
  });
  return {
    id: crypto.randomUUID(),
    name: requested.name,
    cards,
    entries,
    includeBasicLands: false,
    cardBack: null,
    notes: requested.notes,
    source: archidektId
      ? {
          archidektId,
          copies: Object.fromEntries(entries.map((e) => [e.cardKey, e.quantity])),
          leftOut: requested.leftOut ?? [],
        }
      : null,
  };
}

/** The same every time a deck is read, so a refresh recognizes a card that still has no version. */
const missingKey = ({ name, setCode, collectorNumber }: CardRequest): string =>
  ["missing", name, setCode, collectorNumber].join("/");

async function readInput(text: string, id: string | null, options: ImportOptions): Promise<RequestedDeck> {
  const input = text.trim();
  if (!input) throw new ImportError("Paste an Archidekt deck link or a decklist first.");
  if (id) {
    options.onProgress?.("Getting the deck from Archidekt");
    return fetchArchidektDeck(id, options.include, options.signal);
  }
  if (/^https?:\/\/\S+$/i.test(input)) {
    throw new ImportError("That link is not an Archidekt deck. Paste a link like archidekt.com/decks/123456, or the decklist itself.");
  }
  return readDecklist(input);
}
