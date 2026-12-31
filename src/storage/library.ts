import { countCards, withName, type Deck } from "../core/deck";
import {
  FORMAT,
  mapOwnPictures,
  ownFaces,
  pictureAddress,
  pictureHash,
  readBackup,
  readPapers,
  readSavedDeck,
  readSheet,
  SavedDataError,
  type Backup,
  type SavedDeck,
} from "../core/savedDeck";
import { STARTING_PAPERS, withSheet, type Papers } from "../core/papers";
import { LETTER_SHEET } from "../core/sheet";
import { hashOf, keepPicture, pageAddress, pictureBlob, savedAddress } from "./pictures";
import { ChangedElsewhereError, type DeckSummary, type Tables } from "./tables";
import { createUpscaledStore, pictureOfKey } from "./upscaled";

export interface OpenedDeck {
  deck: Deck;
  /** Pictures that are no longer saved. Their cards print empty until they are replaced. */
  lostPictures: number;
}

export interface Restored {
  added: number;
  alreadyHere: number;
  papers: Papers | null;
}

/** Bytes instead of a Blob, because some versions of Safari lose saved Blobs. */
interface SavedPicture {
  type: string;
  bytes: ArrayBuffer;
}

const PAPERS = "papers";
/** The first version saved one set of measurements here instead of paper presets. */
const SHEET = "sheet";

/** Saves and opens decks. Each tab has one, which remembers what it last read or wrote. */
export function createLibrary(tables: Tables, now: () => Date = () => new Date()) {
  /** The saved deck that each deck on screen writes to, and the last state both agreed on. */
  const known = new Map<string, { id: string; revision: number; deck: Deck }>();
  /** Saves that failed. An online one may still have arrived, and must not look like another device's change. */
  const failed = new Map<string, { id: string; revision: number; updatedAt: string; separateCopy: boolean }>();

  const notSaved = (): SavedDataError =>
    new SavedDataError(`That deck is not saved in ${tables.online ? "your account" : "this browser"}.`);

  async function savePictures(saved: SavedDeck["deck"]): Promise<void> {
    const wanted = picturesIn(saved);
    if (wanted.size === 0) return;
    const here = new Set(await tables.keys("pictures"));
    for (const hash of wanted) {
      const blob = here.has(hash) ? null : pictureBlob(hash);
      if (!blob) continue;
      const picture: SavedPicture = { type: blob.type, bytes: await blob.arrayBuffer() };
      await tables.put("pictures", hash, picture);
    }
  }

  async function write(deck: Deck): Promise<{ id: string; separateCopy: boolean }> {
    const last = known.get(deck.id);
    const tried = failed.get(deck.id);
    const content = withoutId(mapOwnPictures(deck, savedAddress));
    let id = tried?.id ?? last?.id ?? deck.id;
    const stored = await tables.get("decks", id);
    const current = stored ?? null;
    const isAsLeft =
      current === null ||
      (id === last?.id && revisionOf(current) === last.revision) ||
      (tried !== undefined && revisionOf(current) === tried.revision && updatedAtOf(current) === tried.updatedAt);
    if (!isAsLeft) id = crypto.randomUUID();
    const separateCopy = !isAsLeft || (tried?.separateCopy ?? false);
    const time = now().toISOString();
    const before = isAsLeft && current !== null ? readSavedDeck(current) : null;
    const saved: SavedDeck = {
      format: FORMAT,
      id,
      revision: (before?.revision ?? 0) + 1,
      createdAt: before?.createdAt ?? time,
      updatedAt: time,
      deck: content,
    };
    await savePictures(content);
    failed.set(deck.id, { id, revision: saved.revision, updatedAt: time, separateCopy });
    await tables.put("decks", id, saved);
    failed.delete(deck.id);
    known.set(deck.id, { id, revision: saved.revision, deck });
    return { id, separateCopy };
  }

  return {
    online: tables.online,
    upscaled: { general: createUpscaledStore(tables, "general"), winky: createUpscaledStore(tables, "winky") },

    /**
     * Saves a deck, and returns the id it was saved under. If another tab or device changed the saved
     * deck, this one is saved as a separate copy, so neither loses anything.
     */
    save: (deck: Deck): Promise<{ id: string; separateCopy: boolean }> =>
      tables.alone(async () => {
        const last = known.get(deck.id);
        if (last?.deck === deck) return { id: last.id, separateCopy: false };
        try {
          return await write(deck);
        } catch (problem) {
          if (!(problem instanceof ChangedElsewhereError)) throw problem;
          // The saved deck changed just now. Looking again finds that, and keeps both.
          failed.delete(deck.id);
          return write(deck);
        }
      }),

    /** Whether the saved deck is the one on screen. A deck with changes that are not saved yet counts. */
    async isCurrent(deck: Deck): Promise<boolean> {
      const last = known.get(deck.id);
      if (last?.deck !== deck) return true;
      const stored = await tables.get("decks", last.id);
      return stored === undefined || revisionOf(stored) === last.revision;
    },

    async open(id: string): Promise<OpenedDeck> {
      const stored = await tables.get("decks", id);
      if (stored === undefined) throw notSaved();
      const saved = readSavedDeck(stored);
      let lostPictures = 0;
      const urls = new Map<string, string>();
      for (const hash of picturesIn(saved.deck)) {
        const url = await openPicture(tables, hash);
        if (url) urls.set(hash, url);
        else lostPictures += 1;
      }
      // A deck that was split into a separate copy still uses this id on screen, so this one needs another.
      const isSplit = (known.get(id)?.id ?? id) !== id;
      const deckId = isSplit ? crypto.randomUUID() : id;
      const deck: Deck = { ...mapOwnPictures(saved.deck, (url) => urls.get(pictureHash(url) ?? "") ?? url), id: deckId };
      known.set(deckId, { id, revision: saved.revision, deck });
      failed.delete(deckId);
      return { deck, lostPictures };
    },

    /** Saved decks, last changed first. A deck that cannot be read is still listed, so it can be deleted. */
    async recent(): Promise<DeckSummary[]> {
      const summaries = (await tables.list?.()) ?? await Promise.all(
        (await tables.keys("decks")).map(async (id): Promise<DeckSummary> => {
          try {
            const { deck, updatedAt } = readSavedDeck(await tables.get("decks", id));
            return { id, name: deck.name, copies: countCards({ ...deck, id }), updatedAt, isList: deck.isList ?? false };
          } catch (problem) {
            if (!(problem instanceof SavedDataError)) throw problem;
            return { id, name: "Deck that cannot be opened", copies: null, updatedAt: "", isList: false };
          }
        }),
      );
      return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    /** Names a saved deck that is not open. */
    rename: (id: string, name: string): Promise<void> =>
      tables.alone(async () => {
        const rename = async (): Promise<void> => {
          const stored = await tables.get("decks", id);
          if (stored === undefined) throw notSaved();
          const saved = readSavedDeck(stored);
          await tables.put("decks", id, { ...saved, revision: saved.revision + 1, updatedAt: now().toISOString(), deck: withName(saved.deck, name) });
        };
        // Another device can change the deck in between. Looking again gets that change too.
        await rename().catch((problem: unknown) => {
          if (!(problem instanceof ChangedElsewhereError)) throw problem;
          return rename();
        });
      }),

    remove: (id: string): Promise<void> => tables.alone(() => tables.remove("decks", id)),

    /** Deletes pictures that no saved deck uses, and their upscaled copies. */
    tidy: (): Promise<void> =>
      tables.alone(async () => {
        const used = new Set<string>();
        // The settings hold notes of the pictures that decks in an account use.
        for (const stored of [...(await tables.all("decks")), ...(await tables.all("settings"))]) {
          for (const address of addressesIn(stored)) used.add(address);
        }
        for (const hash of await tables.keys("pictures")) {
          if (!used.has(pictureAddress(hash))) await tables.remove("pictures", hash);
        }
        for (const key of await tables.keys("upscaled")) {
          if (!used.has(pictureOfKey(key))) await tables.remove("upscaled", key);
        }
      }),

    async papers(): Promise<Papers> {
      const saved = await tables.get("settings", PAPERS);
      if (saved !== undefined) return readPapers(saved, LETTER_SHEET);
      const sheet = await tables.get("settings", SHEET);
      return sheet === undefined ? STARTING_PAPERS : withSheet(STARTING_PAPERS, readSheet(sheet, LETTER_SHEET));
    },

    /** Untouched presets are not saved, so better starting values reach everyone who never changed them. */
    async savePapers(papers: Papers): Promise<void> {
      if (papers === STARTING_PAPERS) await tables.remove("settings", PAPERS);
      else await tables.put("settings", PAPERS, papers);
      await tables.remove("settings", SHEET);
    },

    async backup(papers: Papers | null): Promise<string> {
      const decks: SavedDeck[] = [];
      const pictures: Backup["pictures"] = {};
      for (const stored of await tables.all("decks")) {
        const saved = readSavedDeck(stored);
        decks.push(saved);
        for (const hash of picturesIn(saved.deck)) {
          const picture = pictures[hash] ? null : await tables.get("pictures", hash);
          if (isPicture(picture)) pictures[hash] = { type: picture.type, data: toBase64(picture.bytes) };
        }
      }
      const backup: Backup = { kind: "proxymoxy-backup", format: FORMAT, createdAt: now().toISOString(), papers, decks, pictures };
      return JSON.stringify(backup);
    },

    /** Adds the decks in a backup. Nothing already saved is replaced: a deck that differs is added as a copy. */
    async restore(json: string): Promise<Restored> {
      const backup = readBackup(json, LETTER_SHEET);
      const pictures = await Promise.all(
        Object.entries(backup.pictures).map(async ([hash, { type, data }]): Promise<[string, SavedPicture]> => {
          const bytes = fromBase64(data);
          if ((await hashOf(bytes)) !== hash) throw new SavedDataError("The saved data is damaged (picture).");
          return [hash, { type, bytes }];
        }),
      );
      return tables.alone(async () => {
        let added = 0;
        for (const [hash, picture] of pictures) await tables.put("pictures", hash, picture);
        const here = await tables.all("decks");
        for (const saved of backup.decks) {
          const same = here.some((stored) => JSON.stringify(contentOf(stored)) === JSON.stringify(saved.deck));
          if (same) continue;
          const taken = (await tables.get("decks", saved.id)) !== undefined;
          const id = taken ? crypto.randomUUID() : saved.id;
          await tables.put("decks", id, { ...saved, id });
          added += 1;
        }
        return { added, alreadyHere: backup.decks.length - added, papers: backup.papers };
      });
    },
  };
}

export type Library = ReturnType<typeof createLibrary>;

function withoutId({ name, cards, entries, includeBasicLands, cardBack, notes, source, pageLabels, printed, isList, named }: Deck): SavedDeck["deck"] {
  const extras = { ...(pageLabels && { pageLabels }), ...(printed && { printed }), ...(isList && { isList }), ...(named && { named }) };
  return { name, cards, entries, includeBasicLands, cardBack, notes, source, ...extras };
}

const picturesIn = (deck: SavedDeck["deck"]): Set<string> =>
  new Set(ownFaces(deck).flatMap((face) => pictureHash(face.printUrl) ?? []));

/** Works on the raw text, so a deck this version cannot read still keeps its pictures. */
export const addressesIn = (stored: unknown): string[] => [
  ...new Set([...JSON.stringify(stored).matchAll(/"(https:[^"]+|picture:[0-9a-f]{64})"/g)].flatMap(([, address]) => address ?? [])),
];

/** Gives a saved picture an address on the page. Null if it is no longer saved. */
export async function openPicture(tables: Tables, hash: string): Promise<string | null> {
  const open = pageAddress(hash);
  if (open) return open;
  const picture = await tables.get("pictures", hash);
  return isPicture(picture) ? keepPicture(picture.bytes, picture.type) : null;
}

const updatedAtOf = (stored: unknown): unknown =>
  typeof stored === "object" && stored !== null && "updatedAt" in stored ? stored.updatedAt : null;

function revisionOf(stored: unknown): number | null {
  return typeof stored === "object" && stored !== null && "revision" in stored && typeof stored.revision === "number"
    ? stored.revision
    : null;
}

function contentOf(stored: unknown): SavedDeck["deck"] | null {
  try {
    return readSavedDeck(stored).deck;
  } catch {
    // An unreadable deck is not the same as any deck in the backup.
    return null;
  }
}

const isPicture = (value: unknown): value is SavedPicture =>
  typeof value === "object" && value !== null && "bytes" in value && "type" in value && typeof value.type === "string";

function toBase64(bytes: ArrayBuffer): string {
  const all = new Uint8Array(bytes);
  let binary = "";
  // In pieces, because a function can only take so many arguments.
  for (let i = 0; i < all.length; i += 32_768) binary += String.fromCharCode(...all.subarray(i, i + 32_768));
  return btoa(binary);
}

function fromBase64(data: string): ArrayBuffer {
  try {
    return Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
  } catch {
    throw new SavedDataError("The saved data is damaged (picture).");
  }
}
