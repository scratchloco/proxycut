import { MADE_ON_ARCHIDEKT } from "../core/cards";
import { ImportError } from "./errors";
import { plural, type RequestedCard, type RequestedCustom, type RequestedDeck } from "./request";

const DECK_LINK = /^(?:https?:\/\/)?(?:www\.)?archidekt\.com\/(?:api\/)?decks\/(\d{1,12})(?:[/?#]\S*)?$/i;

/** The deck number in an Archidekt link, or null when the text is not one. */
export const archidektDeckId = (text: string): string | null => DECK_LINK.exec(text.trim())?.[1] ?? null;

export async function fetchArchidektDeck(
  id: string,
  include: readonly string[] = [],
  signal?: AbortSignal,
): Promise<RequestedDeck> {
  let response: Response;
  try {
    response = await fetch(`/api/archidekt/decks/${id}`, { signal: signal ?? null });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ImportError("Could not reach the deck helper. Check your connection, or paste the decklist instead.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(body) && typeof body["error"] === "string" ? body["error"] : null;
    throw new ImportError(message ?? "The deck could not be loaded. Paste the decklist instead.");
  }
  return readArchidektDeck(body, include);
}

/**
 * Reads Archidekt's deck data. The format is undocumented, so every field is checked: a surprise
 * stops the import with a message instead of printing the wrong cards. `include` names categories to
 * read even though Archidekt does not count them in the deck.
 */
export function readArchidektDeck(data: unknown, include: readonly string[] = []): RequestedDeck {
  const deck = record(data);
  const inDeck = new Map<string, boolean>();
  for (const item of list(deck["categories"])) {
    const category = record(item);
    inDeck.set(text(category["name"]), category["includedInDeck"] !== false);
  }

  const leftOut = new Map<string, number>();
  /** The card in a row and its copies, or null if it does not count in the deck. */
  const readRow = (item: unknown): { card: Record<string, unknown>; quantity: number } | null => {
    const row = record(item);
    if (row["deletedAt"]) return null;
    const quantity = row["quantity"];
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0) throw unreadable();
    if (quantity === 0) return null;
    // A card belongs to its first category. The others are only labels.
    const category = list(row["categories"] ?? [])[0];
    if (typeof category === "string" && inDeck.get(category) === false) {
      leftOut.set(category, (leftOut.get(category) ?? 0) + quantity);
      if (!include.includes(category)) return null;
    }
    return { card: record(row["card"]), quantity };
  };

  const cards: RequestedCard[] = [];
  for (const item of list(deck["cards"])) {
    const row = readRow(item);
    if (!row) continue;
    const { card } = row;
    cards.push({
      quantity: row.quantity,
      request: {
        name: text(record(card["oracleCard"])["name"]),
        scryfallId: text(card["uid"]),
        setCode: text(record(card["edition"])["editioncode"]).toLowerCase(),
        collectorNumber: text(card["collectorNumber"]),
      },
    });
  }

  const notes: string[] = [];
  const custom: RequestedCustom[] = [];
  let backless = 0;
  for (const item of list(deck["customCards"] ?? [])) {
    const row = readRow(item);
    if (!row) continue;
    const { card } = row;
    const [front, back] = [picturePath(card["frontImageUrl"]), picturePath(card["backImageUrl"])];
    const hasBack = card["hasBack"] === true;
    if (hasBack && front && !back) backless += 1;
    const names = [text(card["frontName"]), ...(hasBack && typeof card["backName"] === "string" ? [card["backName"]] : [])];
    custom.push({
      key: [`${MADE_ON_ARCHIDEKT}${String(card["id"])}`, front, hasBack && back].filter(Boolean).join(" "),
      name: names.join(" // "),
      quantity: row.quantity,
      pictures: front ? { front, back: hasBack ? back : null } : null,
    });
  }
  if (backless > 0) {
    notes.push(`${plural(backless, "custom card has", "custom cards have")} a back with no picture on Archidekt, so only the front prints.`);
  }
  return {
    name: text(deck["name"]) || "Untitled deck",
    cards,
    custom,
    leftOut: [...leftOut].map(([name, count]) => ({ name, count, included: include.includes(name) })),
    notes,
  };
}

const PICTURE = /^https:\/\/storage\.googleapis\.com\/topdekt-user\/images\/uploads\/([0-9a-f]{2}\/[0-9a-f-]{36}\.(?:png|jpe?g|webp))$/;

/** Archidekt does not let other pages read its pictures, so the helper passes them on. */
function picturePath(url: unknown): string | null {
  const match = typeof url === "string" ? PICTURE.exec(url) : null;
  return match ? `/api/archidekt/pictures/${match[1]}` : null;
}

const unreadable = (): ImportError =>
  new ImportError("Archidekt sent this deck in a form ProxyMoxy does not recognize. Paste the decklist instead.");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw unreadable();
  return value;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw unreadable();
  return value;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw unreadable();
  return value;
}
