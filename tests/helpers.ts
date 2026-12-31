import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import type { Tables } from "../src/storage/tables";
import type { CardTraits, DeckCard } from "../src/core/cards";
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

/** Saves to memory, copying everything in and out as a browser does. */
export function memoryTables(): Tables {
  const tables = { decks: new Map<string, unknown>(), pictures: new Map<string, unknown>(), settings: new Map<string, unknown>(), upscaled: new Map<string, unknown>() };
  let last: Promise<unknown> = Promise.resolve();
  return {
    online: false,
    get: (table, key) => Promise.resolve(structuredClone(tables[table].get(key))),
    all: (table) => Promise.resolve([...tables[table].values()].map((value) => structuredClone(value))),
    keys: (table) => Promise.resolve([...tables[table].keys()]),
    put: async (table, key, value) => void tables[table].set(key, structuredClone(value)),
    remove: async (table, key) => void tables[table].delete(key),
    alone: (job) => {
      const next = last.then(job, job);
      last = next.catch(() => undefined);
      return next;
    },
  };
}

interface TestCard {
  key: string;
  /** The card's name, when several versions share one. */
  name?: string;
  quantity: number;
  twoSided?: boolean;
  basic?: boolean;
  page?: number;
  traits?: CardTraits;
  border?: string;
}

/** A deck made of simple cards named after their keys. */
export function testDeck(cards: TestCard[]): Deck {
  const face = { name: "", previewUrl: "https://cards.scryfall.io/p.jpg", printUrl: "https://cards.scryfall.io/p.png" };
  const byKey: Record<string, DeckCard> = {};
  const entries = cards.map(({ key, name = key, quantity, twoSided, basic, page, traits, border }, i): Entry => {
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
          borderColor: border ?? "black",
          lowResolution: false,
          isBasicLand: basic ?? false,
          ...(traits && { traits }),
          faces: twoSided ? [face, face] : [face],
        },
      },
    };
    return { id: `${key}/e${i}`, cardKey: key, quantity, pinnedPage: page ?? null };
  });
  return { id: "test", name: "Test deck", cards: byKey, entries, includeBasicLands: false, cardBack: null, notes: [], source: null };
}

/** The same deck, as if it had just been loaded from Archidekt. */
export function fromArchidekt(deck: Deck): Deck {
  const copies = Object.fromEntries(deck.entries.map((e) => [e.cardKey, e.quantity]));
  return { ...deck, source: { archidektId: "1", copies } };
}

/** Chooses something in the menu at the top right, which is the account menu for someone who is logged in. */
export async function chooseInMenu(user: UserEvent, name: "Settings" | "Help"): Promise<void> {
  await user.click(await screen.findByRole("button", { name: /^(Menu|Account)$/ }));
  await user.click(screen.getByRole("menuitem", { name }));
}
