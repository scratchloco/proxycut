import { ImportError } from "./errors";
import { plural, type RequestedCard, type RequestedDeck } from "./request";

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

  const cards: RequestedCard[] = [];
  const leftOut = new Map<string, number>();
  for (const item of list(deck["cards"])) {
    const row = record(item);
    if (row["deletedAt"]) continue;
    const quantity = row["quantity"];
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0) throw unreadable();
    if (quantity === 0) continue;
    // A card belongs to its first category. The others are only labels.
    const category = list(row["categories"] ?? [])[0];
    if (typeof category === "string" && inDeck.get(category) === false) {
      leftOut.set(category, (leftOut.get(category) ?? 0) + quantity);
      if (!include.includes(category)) continue;
    }
    const card = record(row["card"]);
    cards.push({
      quantity,
      request: {
        name: text(record(card["oracleCard"])["name"]),
        scryfallId: text(card["uid"]),
        setCode: text(record(card["edition"])["editioncode"]).toLowerCase(),
        collectorNumber: text(card["collectorNumber"]),
      },
    });
  }

  const notes: string[] = [];
  const custom = list(deck["customCards"] ?? []).length;
  if (custom > 0) {
    notes.push(`${plural(custom, "custom card")} left out. Archidekt custom art cannot be loaded yet.`);
  }
  return {
    name: text(deck["name"]) || "Untitled deck",
    cards,
    leftOut: [...leftOut].map(([name, count]) => ({ name, count, included: include.includes(name) })),
    notes,
  };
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
