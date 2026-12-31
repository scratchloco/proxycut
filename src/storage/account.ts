import { readSavedDeck } from "../core/savedDeck";
import type { Papers } from "../core/papers";
import { addressesIn, createLibrary, type Library } from "./library";
import { createMyCards, type MyCards } from "./myCards";
import { ACCOUNT, ask, getPicture, isLoggedOut, LOGGED_OUT, put, REMOVE, send } from "./online";
import type { DeckSummary, Tables } from "./tables";

/** Decks saved online, for people who log in. Everyone else keeps using the browser's own storage. */
export type Account =
  /** This copy of DummyDeck has no accounts. */
  | { status: "off" }
  | { status: "out"; problem: string | null }
  | {
      status: "in";
      email: string;
      /** The custom cards that are kept apart from any deck. */
      cards: MyCards;
      /** How many decks are in this browser and not in the account. */
      toCopy: () => Promise<number>;
      /** Copies those decks to the account. The ones in this browser stay. */
      copy: () => Promise<{ copied: number; unreadable: number; papers: Papers }>;
    };

export { LOGGED_OUT };
/** Has to be a page of its own, because the login itself happens on Cloudflare's site. */
export const LOG_IN = `${ACCOUNT}/login`;
export const logOutAddress = (): string => `/cdn-cgi/access/logout?returnTo=${encodeURIComponent(`${location.origin}/`)}`;

const UNSURE = "DummyDeck could not check whether you are logged in, so it shows the decks in this browser. Reload the page to try again.";

/**
 * Decks and paper presets online, pictures in this browser. The pictures of someone's saved cards are
 * online too, and are copied here when a deck needs one. A note of the pictures that each online
 * deck uses is kept here, so that they are not tidied away while nobody is logged in.
 */
export function accountTables(email: string, here: Tables) {
  const notes = `account-pictures ${email} `;
  const note = (id: string, deck: unknown): Promise<void> => here.put("settings", notes + id, addressesIn(deck));
  const list = async (): Promise<DeckSummary[]> => (await ask("decks")) as DeckSummary[];
  const getDeck = async (id: string): Promise<unknown> => {
    const deck = await ask(`decks/${id}`);
    if (deck !== undefined) await note(id, deck);
    return deck;
  };

  const tables: Tables & { list: typeof list } = {
    online: true,
    list,
    get: async (table, key) => {
      if (table === "decks") return getDeck(key);
      if (table === "settings") return key === "papers" ? ask("papers") : undefined;
      const found = await here.get(table, key);
      if (found !== undefined || table !== "pictures") return found;
      const picture = await getPicture(key);
      // Only saves a download next time, so a full browser is no problem.
      if (picture) await here.put("pictures", key, picture).catch(console.error);
      return picture;
    },
    all: async (table) =>
      table === "decks" ? Promise.all((await list()).map(({ id }) => getDeck(id))) : here.all(table),
    keys: async (table) => (table === "decks" ? (await list()).map(({ id }) => id) : here.keys(table)),
    put: async (table, key, value) => {
      if (table === "decks") {
        await note(key, value);
        await ask(`decks/${key}`, put(value));
      } else if (table === "settings") await ask(key, put(value));
      else await here.put(table, key, value);
    },
    remove: async (table, key) => {
      if (table === "decks") {
        await ask(`decks/${key}`, REMOVE);
        await here.remove("settings", notes + key);
      } else if (table === "settings") {
        if (key === "papers") await ask(key, REMOVE);
      } else await here.remove(table, key);
    },
    alone: here.alone,
  };

  /** Forgets the notes of decks that were deleted on another device. */
  const forgetDeleted = (): Promise<void> =>
    here.alone(async () => {
      const ids = new Set((await list()).map(({ id }) => id));
      for (const key of await here.keys("settings")) {
        if (key.startsWith(notes) && !ids.has(key.slice(notes.length))) await here.remove("settings", key);
      }
    });
  return { tables, forgetDeleted };
}

/** Finds out whether someone is logged in, and gives the place where their decks are. */
export async function connect(here: Tables): Promise<{ library: Library; account: Account }> {
  const local = createLibrary(here);
  let email: string;
  try {
    const response = await send("me");
    if (isLoggedOut(response)) return { library: local, account: { status: "out", problem: null } };
    if (response.status === 404) return { library: local, account: { status: "off" } };
    const answer = (await response.json()) as { email?: unknown };
    if (!response.ok || typeof answer.email !== "string") throw new Error(`The account answered with ${response.status}`);
    email = answer.email;
  } catch (problem) {
    console.error(problem);
    return { library: local, account: { status: "out", problem: UNSURE } };
  }

  const { tables, forgetDeleted } = accountTables(email, here);
  const library: Library = {
    ...createLibrary(tables),
    tidy: async () => {
      await forgetDeleted();
      await local.tidy();
    },
  };
  const missing = async (): Promise<string[]> => {
    const online = new Set(await tables.keys("decks"));
    return (await here.keys("decks")).filter((id) => !online.has(id));
  };
  const copy = async (): Promise<{ copied: number; unreadable: number; papers: Papers }> => {
    let copied = 0;
    let unreadable = 0;
    for (const id of await missing()) {
      let deck;
      try {
        deck = readSavedDeck(await here.get("decks", id));
      } catch (problem) {
        console.error(problem);
        unreadable += 1;
        continue;
      }
      await tables.put("decks", id, deck);
      copied += 1;
    }
    return { copied, unreadable, papers: await local.papers() };
  };
  return { library, account: { status: "in", email, cards: createMyCards(email, tables, here), toCopy: async () => (await missing()).length, copy } };
}
