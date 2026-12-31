import { printingOf, type CardFace, type CardRequest, type CardTraits, type CardVersion, type DeckCard, type Printing } from "../core/cards";
import { ImportError } from "./errors";

const COLLECTION_URL = "https://api.scryfall.com/cards/collection";
/** Scryfall's limits for this address: 75 cards a request and two requests a second. */
const BATCH_SIZE = 75;
const PAUSE_MS = 550;

interface ImageUris {
  normal?: string;
  png?: string;
}

/** The parts of a Scryfall card that DummyDeck reads. */
export interface ScryfallCard {
  id: string;
  name: string;
  set: string;
  set_name: string;
  collector_number: string;
  scryfall_uri: string;
  border_color: string;
  full_art?: boolean;
  image_status: string;
  released_at?: string;
  oracle_id?: string;
  prints_search_uri?: string;
  all_parts?: { id: string; component: string; type_line: string }[];
  type_line?: string;
  image_uris?: ImageUris;
  card_faces?: { name: string; type_line?: string; image_uris?: ImageUris }[];
}

type Identifier = { id: string } | { set: string; collector_number: string } | { name: string; set?: string };

const frontName = (name: string): string => name.split(" // ")[0] ?? name;

function identifierFor(request: CardRequest): Identifier {
  if (request.scryfallId) return { id: request.scryfallId };
  if (request.setCode && request.collectorNumber) {
    return { set: request.setCode, collector_number: request.collectorNumber };
  }
  // Scryfall finds two-part cards by the first part of their name only.
  const name = frontName(request.name);
  return request.setCode ? { name, set: request.setCode } : { name };
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Looks up every request and returns the versions in the same order. */
export async function findVersions(
  requests: readonly CardRequest[],
  options: { signal?: AbortSignal; onProgress?: (done: number) => void } = {},
): Promise<CardVersion[]> {
  const versions: CardVersion[] = [];
  for (let start = 0; start < requests.length; start += BATCH_SIZE) {
    if (start > 0) await wait(PAUSE_MS);
    options.signal?.throwIfAborted();
    const batch = requests.slice(start, start + BATCH_SIZE);
    const found = await fetchCollection(batch.map(identifierFor), options.signal);
    versions.push(...batch.map((request) => matchVersion(request, found)));
    options.onProgress?.(versions.length);
  }
  return versions;
}

async function fetchCollection(identifiers: Identifier[], signal?: AbortSignal): Promise<ScryfallCard[]> {
  const response = await ask(COLLECTION_URL, signal, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ identifiers }),
  });
  return (await readList(response)).data;
}

async function ask(url: string, signal?: AbortSignal, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { accept: "application/json" }, ...init, signal: signal ?? null });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ImportError("Could not reach Scryfall for the card art. Check your connection and try again.");
  }
  if (response.status === 429) {
    throw new ImportError("Scryfall is asking us to slow down. Wait a minute, then try again.");
  }
  // Scryfall answers a search that finds nothing with 404.
  if (!response.ok && response.status !== 404) {
    throw new ImportError(`Scryfall answered with an error (${response.status}). Try again in a minute.`);
  }
  return response;
}

async function readList(response: Response): Promise<{ data: ScryfallCard[]; next: string | null }> {
  if (response.status === 404) return { data: [], next: null };
  const body = (await response.json()) as { data?: ScryfallCard[]; has_more?: boolean; next_page?: string };
  if (!Array.isArray(body.data)) throw new ImportError("Scryfall sent an answer DummyDeck does not recognize.");
  return { data: body.data, next: (body.has_more && body.next_page) || null };
}

const API = "https://api.scryfall.com/";

/** A version to pick from. */
export interface Choice {
  printing: Printing;
  /** The year it came out, or null if Scryfall does not say. */
  year: string | null;
}

export interface Choices {
  found: Choice[];
  /** Where the next ones are, for cards with very many versions. */
  next: string | null;
}

/** Every version of a card that has a picture, newest first. */
export async function findChoices(card: DeckCard, signal?: AbortSignal): Promise<Choices> {
  const printing = printingOf(card);
  if (!printing) {
    // Only the name is known, so the search is for exactly that name.
    const q = `!"${frontName(card.request.name).replaceAll('"', "")}"`;
    return moreChoices(`${API}cards/search?${new URLSearchParams({ q, unique: "prints", order: "released" })}`, signal);
  }
  const response = await ask(`${API}cards/${encodeURIComponent(printing.scryfallId)}`, signal);
  const { prints_search_uri: prints } = (await response.json()) as Partial<ScryfallCard>;
  if (!prints) throw new ImportError("Scryfall sent an answer DummyDeck does not recognize.");
  return moreChoices(prints, signal);
}

export async function moreChoices(url: string, signal?: AbortSignal): Promise<Choices> {
  if (!url.startsWith(API)) throw new ImportError("Scryfall sent an answer DummyDeck does not recognize.");
  const { data, next } = await readList(await ask(url, signal));
  const found = data.flatMap((card): Choice[] => {
    const printing = printingFrom(card);
    return printing ? [{ printing, year: card.released_at?.slice(0, 4) ?? null }] : [];
  });
  return { found, next };
}

/** Search results are long lists of big pictures, and the right card is nearly always near the top. */
const MOST_FOUND = 40;

/** Cards whose names have every word of the search, the best known ones first. */
export async function findByName(search: string, signal?: AbortSignal): Promise<{ found: Printing[]; more: boolean }> {
  const words = search.match(/[\p{L}\p{N}'’,.-]*[\p{L}\p{N}][\p{L}\p{N}'’,.-]*/gu) ?? [];
  if (words.length === 0) return { found: [], more: false };
  const q = words.map((word) => `name:"${word}"`).join(" ");
  const params = new URLSearchParams({ q, unique: "cards", order: "edhrec" });
  const { data, next } = await readList(await ask(`${API}cards/search?${params}`, signal));
  if (data.length === 0) {
    // Scryfall can still recognize a name with a typo.
    await wait(PAUSE_MS);
    signal?.throwIfAborted();
    const response = await ask(`${API}cards/named?${new URLSearchParams({ fuzzy: words.join(" ") })}`, signal);
    const printing = response.ok ? printingFrom((await response.json()) as ScryfallCard) : null;
    return { found: printing ? [printing] : [], more: false };
  }
  const wanted = plain(search);
  const rank = ({ name }: ScryfallCard): number =>
    sameName(search, { name }) ? 0 : plain(name).startsWith(wanted) ? 1 : 2;
  const found = data.sort((a, b) => rank(a) - rank(b)).flatMap((card) => printingFrom(card) ?? []);
  return { found: found.slice(0, MOST_FOUND), more: next !== null || found.length > MOST_FOUND };
}

export interface FoundToken {
  card: DeckCard;
  /** Names of the cards in the deck that make it. */
  madeBy: string[];
}

/** Tokens, emblems and dungeons are all extras a deck can need on the table. */
const isExtra = ({ component, type_line }: { component: string; type_line: string }): boolean =>
  component === "token" || /^(Emblem|Dungeon|Card)\b/.test(type_line);

/** What the cards of a deck make, each listed once. A token already in the deck keeps its version. */
export async function findTokens(cards: readonly DeckCard[], signal?: AbortSignal): Promise<FoundToken[]> {
  const here = new Set(cards.map((c) => c.key));
  const ids = [...new Set(cards.flatMap((c) => printingOf(c)?.scryfallId ?? []))];
  const makers = await fetchById(ids, signal);
  const madeBy = new Map<string, Set<string>>();
  for (const maker of makers) {
    for (const part of maker.all_parts ?? []) {
      // A token's own list of parts names the cards that make it, and the token itself.
      if (part.id === maker.id || !isExtra(part) || /\b(Token|Emblem|Dungeon)\b/.test(maker.type_line ?? "")) continue;
      madeBy.set(part.id, (madeBy.get(part.id) ?? new Set()).add(maker.name));
    }
  }
  if (madeBy.size === 0) return [];
  if (ids.length > 0) await wait(PAUSE_MS);
  const extras = await fetchById([...madeBy.keys()], signal);
  const tokens = new Map<string, FoundToken>();
  // Different versions of a card often make different versions of one token.
  for (const extra of extras.sort((a, b) => Number(here.has(b.id)) - Number(here.has(a.id)))) {
    const names = [...(madeBy.get(extra.id) ?? [])];
    const same = extra.oracle_id ?? extra.id;
    const known = tokens.get(same);
    if (known) known.madeBy = [...new Set([...known.madeBy, ...names])];
    const printing = known ? null : printingFrom(extra);
    if (!printing) continue;
    const { scryfallId, setCode, collectorNumber, name } = printing;
    const request = { name, scryfallId, setCode, collectorNumber };
    tokens.set(same, { card: { key: scryfallId, request, version: { status: "exact", printing } }, madeBy: names });
  }
  return [...tokens.values()].sort((a, b) => a.card.request.name.localeCompare(b.card.request.name));
}

/** What kind of card each of these is, by Scryfall id. */
export async function findTraits(ids: readonly string[], signal?: AbortSignal): Promise<Map<string, CardTraits>> {
  return new Map((await fetchById(ids, signal)).map((card) => [card.id, traitsOf(card)]));
}

async function fetchById(ids: readonly string[], signal?: AbortSignal): Promise<ScryfallCard[]> {
  const cards: ScryfallCard[] = [];
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    if (start > 0) await wait(PAUSE_MS);
    signal?.throwIfAborted();
    cards.push(...(await fetchCollection(ids.slice(start, start + BATCH_SIZE).map((id) => ({ id })), signal)));
  }
  return cards;
}

/**
 * Picks the card that answers a request. Scryfall leaves out cards it cannot find, so answers are
 * matched by what they are, never by position.
 */
export function matchVersion(request: CardRequest, found: readonly ScryfallCard[]): CardVersion {
  const { scryfallId, setCode, collectorNumber } = request;
  const named = (card: ScryfallCard): boolean => sameName(request.name, card);
  const inSet = (card: ScryfallCard): boolean => card.set === setCode;
  const numbered = (card: ScryfallCard): boolean =>
    card.collector_number.toLowerCase() === collectorNumber?.toLowerCase();

  if (scryfallId) {
    const card = found.find((c) => c.id === scryfallId);
    if (!card) return missing("Scryfall does not have this version.");
    if (!inSet(card) || !numbered(card) || !named(card)) {
      return missing(`Archidekt and Scryfall disagree about this version. Scryfall has ${describe(card)}.`);
    }
    return withArt(card, "exact");
  }
  if (setCode && collectorNumber) {
    const card = found.find((c) => inSet(c) && numbered(c));
    if (!card) return missing(`Scryfall has no card ${setCode.toUpperCase()} ${collectorNumber}.`);
    if (!named(card)) return missing(`The set and number belong to a different card: ${describe(card)}.`);
    return withArt(card, "exact");
  }
  const card = found.find((c) => named(c) && (!setCode || inSet(c)));
  if (!card) return missing(setCode ? `Not found in set ${setCode.toUpperCase()}.` : "Scryfall has no card with this name.");
  return withArt(card, "unconfirmed");
}

const missing = (reason: string): CardVersion => ({ status: "missing", reason });

const describe = (card: ScryfallCard): string =>
  `${card.name} (${card.set.toUpperCase()} ${card.collector_number})`;

/** Ignores case, accents and punctuation, which decklists often drop. */
const plain = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();

const sameName = (wanted: string, card: Pick<ScryfallCard, "name">): boolean =>
  plain(wanted) === plain(card.name) || plain(frontName(wanted)) === plain(frontName(card.name));

function withArt(card: ScryfallCard, status: "exact" | "unconfirmed"): CardVersion {
  const printing = printingFrom(card);
  return printing ? { status, printing } : missing("Scryfall has no picture of this version.");
}

/** A card with two faces is the kind of card that its front is. */
const traitsOf = (card: ScryfallCard): CardTraits => ({
  typeLine: frontName(card.type_line ?? card.card_faces?.[0]?.type_line ?? ""),
  fullArt: card.full_art === true,
});

/** Null when Scryfall has no picture of the card. */
function printingFrom(card: ScryfallCard): Printing | null {
  const faces = facesOf(card);
  if (!faces) return null;
  const traits = traitsOf(card);
  return {
    scryfallId: card.id,
    name: card.name,
    setCode: card.set,
    setName: card.set_name,
    collectorNumber: card.collector_number,
    scryfallUrl: card.scryfall_uri,
    borderColor: card.border_color,
    lowResolution: card.image_status !== "highres_scan",
    isBasicLand: /\bBasic\b.*\bLand\b/.test(traits.typeLine),
    traits,
    faces,
  };
}

function facesOf(card: ScryfallCard): Printing["faces"] | null {
  if (card.image_status === "missing" || card.image_status === "placeholder") return null;
  const face = (name: string, uris: ImageUris | undefined): CardFace | null =>
    uris?.normal && uris.png ? { name, previewUrl: uris.normal, printUrl: uris.png } : null;

  if (card.image_uris) {
    const only = face(card.name, card.image_uris);
    return only && [only];
  }
  const [front, back] = card.card_faces ?? [];
  if (!front || !back) return null;
  const frontFace = face(front.name, front.image_uris);
  const backFace = face(back.name, back.image_uris);
  return frontFace && backFace && [frontFace, backFace];
}
