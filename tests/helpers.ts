import type { DeckCard } from "../src/core/cards";
import type { Deck, Entry } from "../src/core/deck";
import type { ScryfallCard } from "../src/import/scryfall";

export function scryfallCard(name: string, set: string, number: string, extra: Partial<ScryfallCard> = {}): ScryfallCard {
  const id = `${set}-${number}`;
  return {
    id,
    name,
    set,
    set_name: `Set ${set}`,
    collector_number: number,
    scryfall_uri: `https://scryfall.com/card/${set}/${number}`,
    border_color: "black",
    image_status: "highres_scan",
    type_line: "Artifact",
    image_uris: { normal: `https://cards.scryfall.io/${id}.jpg`, png: `https://cards.scryfall.io/${id}.png` },
    ...extra,
  };
}

export function twoFacedCard(name: string, set: string, number: string): ScryfallCard {
  const { image_uris, ...card } = scryfallCard(name, set, number);
  return { ...card, card_faces: name.split(" // ").map((face) => ({ name: face, ...(image_uris && { image_uris }) })) };
}

interface TestCard {
  key: string;
  /** The card's name, when several versions share one. */
  name?: string;
  quantity: number;
  twoSided?: boolean;
  basic?: boolean;
  page?: number;
}

/** A deck made of simple cards named after their keys. */
export function testDeck(cards: TestCard[]): Deck {
  const face = { name: "", previewUrl: "p", printUrl: "p" };
  const byKey: Record<string, DeckCard> = {};
  const entries = cards.map(({ key, name = key, quantity, twoSided, basic, page }, i): Entry => {
    byKey[key] = {
      key,
      request: { name },
      version: {
        status: "exact",
        printing: {
          scryfallId: key,
          name,
          setCode: "tst",
          setName: "Test",
          collectorNumber: "1",
          scryfallUrl: "https://scryfall.com",
          borderColor: "black",
          lowResolution: false,
          isBasicLand: basic ?? false,
          faces: twoSided ? [face, face] : [face],
        },
      },
    };
    return { id: `${key}/e${i}`, cardKey: key, quantity, pinnedPage: page ?? null };
  });
  return { name: "Test deck", cards: byKey, entries, includeBasicLands: false, cardBack: null, notes: [], source: null };
}

/** The same deck, as if it had just been loaded from Archidekt. */
export function fromArchidekt(deck: Deck): Deck {
  const copies = Object.fromEntries(deck.entries.map((e) => [e.cardKey, e.quantity]));
  return { ...deck, source: { archidektId: "1", copies } };
}
