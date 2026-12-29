import type { CardRequest } from "../core/cards";
import { MAX_COPIES } from "../core/deck";
import { ImportError } from "./errors";
import { plural, type RequestedDeck } from "./request";

// "1x Sol Ring (cmm) 217 *F* [Ramp]". Only the name is required.
const LINE =
  /^(?:(?<quantity>\d+)\s*x?\s+)?(?<name>.+?)(?:\s+\((?<set>[a-z0-9]{2,6})\)(?:\s+(?<number>[^\s*[^]\S*))?)?(?:\s+\*[a-z]+\*)?(?:\s+\[(?<category>[^\]]*)\])?(?:\s+\^.*\^)?$/i;

const IN_DECK = new Set(["deck", "commander", "commanders", "companion", "mainboard", "main"]);
const NOT_IN_DECK = new Set(["sideboard", "maybeboard", "considering", "about"]);

/** Reads a pasted decklist, one card per line, as exported by Archidekt and most deck sites. */
export function readDecklist(text: string): RequestedDeck {
  const cards: RequestedDeck["cards"] = [];
  const unread: string[] = [];
  let leftOut = 0;
  let skipping = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    const heading = line.replace(/\s*\(\d+\)$|:$/g, "").toLowerCase();
    if (IN_DECK.has(heading) || NOT_IN_DECK.has(heading)) {
      skipping = NOT_IN_DECK.has(heading);
      continue;
    }
    const match = LINE.exec(line)?.groups;
    const name = match?.["name"];
    const quantity = Number(match?.["quantity"] ?? 1);
    if (!name || quantity < 1 || quantity > MAX_COPIES) {
      if (!skipping) unread.push(line);
      continue;
    }
    if (skipping || match["category"]?.split(",")[0]?.includes("{noDeck}")) {
      leftOut += quantity;
      continue;
    }
    const request: CardRequest = { name };
    if (match["set"]) request.setCode = match["set"].toLowerCase();
    if (match["number"]) request.collectorNumber = match["number"];
    cards.push({ request, quantity });
  }

  if (cards.length === 0) {
    throw new ImportError("No cards found. Paste an Archidekt deck link, or a list with one card on each line.");
  }
  const notes: string[] = [];
  if (leftOut > 0) notes.push(`${plural(leftOut, "card")} left out from the sideboard or maybeboard.`);
  if (unread.length > 0) {
    notes.push(`${plural(unread.length, "line")} could not be read: ${unread.slice(0, 5).join("; ")}`);
  }
  return { name: "Pasted decklist", cards, notes };
}
