import type { CardFace, CardRequest, CardVersion, Printing } from "../core/cards";
import { ImportError } from "./errors";

const COLLECTION_URL = "https://api.scryfall.com/cards/collection";
/** Scryfall's limits for this address: 75 cards a request and two requests a second. */
const BATCH_SIZE = 75;
const PAUSE_MS = 550;

interface ImageUris {
  normal?: string;
  png?: string;
}

/** The parts of a Scryfall card that ProxyMoxy reads. */
export interface ScryfallCard {
  id: string;
  name: string;
  set: string;
  set_name: string;
  collector_number: string;
  scryfall_uri: string;
  border_color: string;
  image_status: string;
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
  let response: Response;
  try {
    response = await fetch(COLLECTION_URL, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ identifiers }),
      signal: signal ?? null,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ImportError("Could not reach Scryfall for the card art. Check your connection and try again.");
  }
  if (response.status === 429) {
    throw new ImportError("Scryfall is asking us to slow down. Wait a minute, then try again.");
  }
  if (!response.ok) throw new ImportError(`Scryfall answered with an error (${response.status}). Try again in a minute.`);
  const body = (await response.json()) as { data?: ScryfallCard[] };
  if (!Array.isArray(body.data)) throw new ImportError("Scryfall sent an answer ProxyMoxy does not recognise.");
  return body.data;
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

const sameName = (wanted: string, card: ScryfallCard): boolean =>
  plain(wanted) === plain(card.name) || plain(frontName(wanted)) === plain(frontName(card.name));

function withArt(card: ScryfallCard, status: "exact" | "unconfirmed"): CardVersion {
  const faces = facesOf(card);
  if (!faces) return missing("Scryfall has no picture of this version.");
  const typeLine = card.type_line ?? card.card_faces?.[0]?.type_line ?? "";
  const printing: Printing = {
    scryfallId: card.id,
    name: card.name,
    setCode: card.set,
    setName: card.set_name,
    collectorNumber: card.collector_number,
    scryfallUrl: card.scryfall_uri,
    borderColor: card.border_color,
    lowResolution: card.image_status !== "highres_scan",
    isBasicLand: /\bBasic\b.*\bLand\b/.test(frontName(typeLine)),
    faces,
  };
  return { status, printing };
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
