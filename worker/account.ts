import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { countCards } from "../src/core/deck";
import { readPapers, readSavedDeck, SavedDataError, type SavedDeck } from "../src/core/savedDeck";
import { LETTER_SHEET } from "../src/core/sheet";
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
/** One saved value holds at most 2 MB. A deck of 100 cards takes about a twentieth of that. */
const MAX_BYTES = 1_500_000;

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
  // The page takes this to mean that this copy of ProxyMoxy has no accounts.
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
  if (from !== null && from !== "same-origin") return failure(403, "Accounts only work from ProxyMoxy.");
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

/** Decks and paper presets of one person. */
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
  } catch (problem) {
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
