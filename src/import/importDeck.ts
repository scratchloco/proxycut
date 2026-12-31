import type { CardFace, CardRequest, CardVersion, DeckCard } from "../core/cards";
import type { Deck, Entry } from "../core/deck";
import { archidektDeckId, fetchArchidektDeck } from "./archidekt";
import { readDecklist } from "./decklist";
import { ImportError } from "./errors";
import { keepPicture } from "../storage/pictures";
import type { RequestedCustom, RequestedDeck } from "./request";
import { findVersions } from "./scryfall";

export interface ImportOptions {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  /** Categories to print even though the deck site does not count them in the deck. */
  include?: readonly string[];
}

/** Turns an Archidekt link or a pasted decklist into a deck that is ready to lay out. */
export async function importDeck(text: string, options: ImportOptions = {}): Promise<Deck> {
  const archidektId = archidektDeckId(text);
  const requested = await readInput(text, archidektId, options);
  const custom = requested.custom ?? [];
  if (requested.cards.length + custom.length === 0) throw new ImportError("This deck has no cards to print.");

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
  if (custom.length > 0) options.onProgress?.("Getting custom art from Archidekt");
  const customVersions = await loadCustom(custom, options.signal);
  custom.forEach(({ key, name, quantity }, i) => {
    const version = customVersions[i];
    if (!version) throw new Error("A custom card was not loaded");
    const existing = entries.find((e) => e.cardKey === key);
    if (existing) {
      existing.quantity += quantity;
      return;
    }
    cards[key] = { key, request: { name }, version };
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

/** Pictures loaded at the same time. */
const AT_ONCE = 6;

async function loadCustom(cards: readonly RequestedCustom[], signal?: AbortSignal): Promise<CardVersion[]> {
  const versions: CardVersion[] = [];
  const queue = [...cards.entries()];
  const work = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) versions[next[0]] = await customVersion(next[1], signal);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return versions;
}

/** A card whose picture does not load keeps its slot, so the person can add the picture there. */
async function customVersion({ name, pictures }: RequestedCustom, signal?: AbortSignal): Promise<CardVersion> {
  if (!pictures) return { status: "missing", reason: "Archidekt has no picture of this custom card." };
  const load = async (path: string): Promise<CardFace> => {
    const response = await fetch(path, { signal: signal ?? null });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) throw new Error(`The picture answered ${response.status}`);
    const url = await keepPicture(await response.arrayBuffer(), type);
    return { name, previewUrl: url, printUrl: url, bleed: 0 };
  };
  try {
    const front = await load(pictures.front);
    return { status: "custom", faces: pictures.back ? [front, await load(pictures.back)] : [front] };
  } catch (problem) {
    if (signal?.aborted) throw problem;
    return { status: "missing", reason: "Its picture did not load from Archidekt. Re-sync to try again." };
  }
}

/** The same every time a deck is read, so a refresh recognizes a card that still has no version. */
const missingKey = ({ name, setCode, collectorNumber }: CardRequest): string =>
  ["missing", name, setCode, collectorNumber].join("/");

/** An address on its own, with or without https. */
const looksLikeLink = (text: string): boolean => /^(?:https?:\/\/\S+|[\w-]+(?:\.[\w-]+)+\/\S*)$/i.test(text);

/** Popular sites that DummyDeck may not fetch decks from. */
const PASTE_ONLY = [
  { name: "Moxfield", link: /^(?:https?:\/\/)?(?:www\.)?moxfield\.com(?:[/?#]|$)/i },
  { name: "MTGGoldfish", link: /^(?:https?:\/\/)?(?:www\.)?mtggoldfish\.com(?:[/?#]|$)/i },
];

/** What to do with a link that DummyDeck cannot open, or null when the text is not one. */
export function explainLink(text: string): string | null {
  const input = text.trim();
  if (archidektDeckId(input)) return null;
  const site = PASTE_ONLY.find(({ link }) => link.test(input) && !/\s/.test(input));
  if (site) return `DummyDeck cannot open ${site.name} links. Copy the decklist from ${site.name} and paste that instead.`;
  if (!looksLikeLink(input)) return null;
  return "That link is not an Archidekt deck. Paste a link like archidekt.com/decks/123456, or the decklist itself.";
}

async function readInput(text: string, id: string | null, options: ImportOptions): Promise<RequestedDeck> {
  const input = text.trim();
  if (!input) throw new ImportError("Paste an Archidekt deck link or a decklist first.");
  if (id) {
    options.onProgress?.("Getting the deck from Archidekt");
    return fetchArchidektDeck(id, options.include, options.signal);
  }
  const problem = explainLink(input);
  if (problem) throw new ImportError(problem);
  return readDecklist(input);
}
