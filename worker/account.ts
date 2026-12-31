import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { countCards } from "../src/core/deck";
import { pictureAddress, pictureHash, readMyCard, readPapers, readSavedDeck, SavedDataError, type MyCard, type SavedDeck } from "../src/core/savedDeck";
import { LETTER_SHEET } from "../src/core/sheet";
import { addressesIn } from "../src/storage/library";
import { PICTURE_TYPE } from "../src/storage/online";
import { hashOf } from "../src/storage/pictures";
import type { DeckSummary } from "../src/storage/tables";
import { failure, json } from "./answers";

/**
 * Accounts. Cloudflare Access asks people to log in before anything under /api/account reaches this
 * code, and signs a note that says who they are. The note is checked here too, so that a mistake in
 * the Access settings locks people out and never lets anyone in.
 */
export interface AccountSettings {
  /** The address of the Access team, such as https://example.cloudflareaccess.com. */
  ACCESS_TEAM?: string;
  /** The audience tag of the Access application that guards /api/account. */
  ACCESS_AUDIENCE?: string;
}

const PREFIX = "/api/account/";
const DECK_PATH = /^\/api\/account\/decks\/([\w-]{1,64})$/;
const CARD_PATH = /^\/api\/account\/cards\/([\w-]{1,64})$/;
const PICTURE_PATH = /^\/api\/account\/pictures\/([0-9a-f]{64})$/;
/** One saved value holds at most 2 MB. A deck of 100 cards takes about a twentieth of that. */
const MAX_BYTES = 1_500_000;
/** Pictures are saved in parts of `MAX_BYTES`. The helper only has 128 MB of memory to work in. */
const MAX_PICTURE_BYTES = 20_000_000;

export const isAccountPath = (request: Request): boolean => new URL(request.url).pathname.startsWith(PREFIX);

let keys: { team: string; get: JWTVerifyGetKey } | null = null;

function keysOf(team: string): JWTVerifyGetKey {
  if (keys?.team !== team) keys = { team, get: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", team)) };
  return keys.get;
}

/** Who sent a request, or null if they did not log in. */
async function emailOf(request: Request, team: string, audience: string, getKey: JWTVerifyGetKey): Promise<string | null> {
  const note = request.headers.get("cf-access-jwt-assertion");
  if (!note) return null;
  try {
    const { payload } = await jwtVerify(note, getKey, { issuer: team, audience, algorithms: ["RS256"] });
    const { email } = payload;
    return typeof email === "string" && email !== "" ? email.toLowerCase() : null;
  } catch (problem) {
    console.error(problem);
    return null;
  }
}

/** Checks who is asking, then passes the request on to the place that holds only that person's decks. */
export async function handleAccount(
  request: Request,
  { ACCESS_TEAM: team, ACCESS_AUDIENCE: audience }: AccountSettings,
  storeOf: (email: string) => { fetch(request: Request): Promise<Response> },
  getKey: (team: string) => JWTVerifyGetKey = keysOf,
): Promise<Response> {
  // The page takes this to mean that this copy of DummyDeck has no accounts.
  if (!team || !audience) return failure(404, "Accounts are not set up here.");
  const email = await emailOf(request, team, audience, getKey(team));
  if (!email) return failure(401, "Log in first.");
  const { pathname } = new URL(request.url);
  // Access comes back here after a login, by way of its own site.
  if (pathname === `${PREFIX}login` && request.method === "GET") {
    return new Response(null, { status: 302, headers: { location: "/", "cache-control": "no-store" } });
  }
  // Another website could otherwise use the login of whoever visits it.
  const from = request.headers.get("sec-fetch-site");
  if (from !== null && from !== "same-origin") return failure(403, "Accounts only work from DummyDeck.");
  if (pathname === `${PREFIX}me` && request.method === "GET") return json({ email }, 200);
  return storeOf(email).fetch(request);
}

/** The part of a Durable Object's storage that is used here. */
export interface AccountStorage {
  get(key: string): Promise<unknown>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
  list(options: { prefix: string }): Promise<Map<string, unknown>>;
}

const DECK = "deck:";
/** Kept apart from the decks, so that a list of decks does not have to read them all. */
const SUMMARY = "summary:";
const PAPERS = "papers";
/** Custom cards that are kept apart from any deck. */
const CARD = "card:";
/** What a picture is, by the hash of its contents. */
const PICTURE = "picture:";
/** The contents, in numbered parts. */
const PART = "part:";

interface PictureInfo {
  type: string;
  parts: number;
}

const partKeys = (hash: string, { parts }: PictureInfo): string[] => Array.from({ length: parts }, (_, i) => `${PART}${hash}:${i}`);

/** Decks, paper presets and custom cards of one person. */
export async function handleStore(request: Request, storage: AccountStorage): Promise<Response> {
  const { pathname } = new URL(request.url);
  const { method } = request;
  const id = DECK_PATH.exec(pathname)?.[1];
  try {
    if (pathname === `${PREFIX}decks` && method === "GET") {
      return json([...(await storage.list({ prefix: SUMMARY })).values()], 200);
    }
    if (id && method === "GET") return found(await storage.get(DECK + id));
    if (id && method === "PUT") return await putDeck(id, readSavedDeck(await readBody(request)), storage);
    if (id && method === "DELETE") {
      await storage.delete([DECK + id, SUMMARY + id]);
      await tidyPictures(storage);
      return new Response(null, { status: 204 });
    }
    if (pathname === `${PREFIX}papers`) {
      if (method === "GET") return found(await storage.get(PAPERS));
      if (method === "PUT") {
        await storage.put({ [PAPERS]: readPapers(await readBody(request), LETTER_SHEET) });
        return new Response(null, { status: 204 });
      }
      if (method === "DELETE") {
        await storage.delete([PAPERS]);
        return new Response(null, { status: 204 });
      }
    }
    if (pathname === `${PREFIX}cards` && method === "GET") {
      return json([...(await storage.list({ prefix: CARD })).values()], 200);
    }
    const cardId = CARD_PATH.exec(pathname)?.[1];
    if (cardId && method === "PUT") return await putCard(cardId, readMyCard(await readBody(request)), storage);
    if (cardId && method === "DELETE") {
      await storage.delete([CARD + cardId]);
      await tidyPictures(storage);
      return new Response(null, { status: 204 });
    }
    const hash = PICTURE_PATH.exec(pathname)?.[1];
    if (hash && method === "GET") return await getPicture(hash, storage);
    if (hash && method === "PUT") return await putPicture(hash, request, storage);
  } catch (problem) {
    if (isFull(problem)) return failure(507, "Your account is out of space. Delete cards you no longer need from My cards.");
    if (problem instanceof SavedDataError) return failure(400, problem.message);
    throw problem;
  }
  return failure(404, "There is nothing at this address.");
}

/** 204 means that nothing is saved under that name, which is different from a wrong address. */
const found = (value: unknown): Response => (value === undefined ? new Response(null, { status: 204 }) : json(value, 200));

async function readBody(request: Request): Promise<unknown> {
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BYTES) throw new SavedDataError("That deck is too large to save to your account.");
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new SavedDataError("The saved data is damaged.");
  }
}

/** Refuses a deck that is not the next revision of the saved one, because another device changed it first. */
async function putDeck(id: string, deck: SavedDeck, storage: AccountStorage): Promise<Response> {
  if (deck.id !== id) return failure(400, "The saved data is damaged (id).");
  // Nothing else runs between this read and the write, because both only wait for storage.
  const saved = (await storage.get(DECK + id)) as SavedDeck | undefined;
  if (saved && deck.revision !== saved.revision + 1) return failure(409, "This deck was changed somewhere else.");
  const { name, isList = false } = deck.deck;
  const summary: DeckSummary = { id, name, copies: countCards({ ...deck.deck, id }), updatedAt: deck.updatedAt, isList };
  await storage.put({ [DECK + id]: deck, [SUMMARY + id]: summary });
  return new Response(null, { status: 204 });
}

const isFull = (problem: unknown): boolean => problem instanceof Error && /SQLITE_FULL|disk is full/.test(problem.message);

/** Saves a card once its pictures are here, and says which ones are not. */
async function putCard(id: string, card: MyCard, storage: AccountStorage): Promise<Response> {
  if (card.id !== id) return failure(400, "The saved data is damaged (id).");
  const missing: string[] = [];
  for (const hash of new Set(card.faces.flatMap((face) => [face.previewUrl, face.printUrl]).flatMap((url) => pictureHash(url) ?? []))) {
    if ((await storage.get(PICTURE + hash)) === undefined) missing.push(hash);
  }
  if (missing.length > 0) return json({ missing }, 200);
  await storage.put({ [CARD + id]: card });
  return new Response(null, { status: 204 });
}

async function putPicture(hash: string, request: Request, storage: AccountStorage): Promise<Response> {
  const tooLarge = "That image is larger than 20 MB, which is too large to save to your account.";
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PICTURE_BYTES) return failure(400, tooLarge);
  const type = request.headers.get(PICTURE_TYPE) ?? "";
  if (!/^(image\/[\w.+-]+)?$/.test(type)) return failure(400, "Only images can be saved.");
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_PICTURE_BYTES) return failure(400, tooLarge);
  if ((await hashOf(bytes)) !== hash) return failure(400, "The image was damaged on its way to your account. Try again.");
  const info: PictureInfo = { type, parts: Math.ceil(bytes.byteLength / MAX_BYTES) };
  const parts = partKeys(hash, info).map((key, i) => [key, new Uint8Array(bytes.slice(i * MAX_BYTES, (i + 1) * MAX_BYTES))]);
  // Saved together or not at all.
  await storage.put({ [PICTURE + hash]: info, ...Object.fromEntries(parts) });
  return new Response(null, { status: 204 });
}

async function getPicture(hash: string, storage: AccountStorage): Promise<Response> {
  const info = (await storage.get(PICTURE + hash)) as PictureInfo | undefined;
  if (!info) return new Response(null, { status: 204 });
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (const key of partKeys(hash, info)) parts.push((await storage.get(key)) as Uint8Array<ArrayBuffer>);
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  parts.reduce((at, part) => {
    bytes.set(part, at);
    return at + part.length;
  }, 0);
  return new Response(bytes, {
    headers: {
      // Not an image type, because an SVG that is opened as a page could run a script.
      "content-type": "application/octet-stream",
      [PICTURE_TYPE]: info.type,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** Deletes pictures that no saved card and no deck uses. */
async function tidyPictures(storage: AccountStorage): Promise<void> {
  const pictures = await storage.list({ prefix: PICTURE });
  if (pictures.size === 0) return;
  const used = new Set(addressesIn([...(await storage.list({ prefix: CARD })).values()]));
  // One at a time, because all decks together could be too much to hold.
  for (const key of (await storage.list({ prefix: SUMMARY })).keys()) {
    for (const address of addressesIn((await storage.get(DECK + key.slice(SUMMARY.length))) ?? null)) used.add(address);
  }
  for (const [key, info] of pictures) {
    const hash = key.slice(PICTURE.length);
    if (!used.has(pictureAddress(hash))) await storage.delete([key, ...partKeys(hash, info as PictureInfo)]);
  }
}
