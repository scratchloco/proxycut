import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { customCard } from "../src/core/customCard";
import { changeDeck } from "../src/core/deck";
import { STARTING_PAPERS, withPaper } from "../src/core/papers";
import { connect, LOGGED_OUT } from "../src/storage/account";
import { createLibrary, type Library } from "../src/storage/library";
import { keepPicture } from "../src/storage/pictures";
import type { Tables } from "../src/storage/tables";
import { accountServer, AUDIENCE, TEAM } from "./accountServer";
import { memoryTables, testDeck } from "./helpers";

type Server = Awaited<ReturnType<typeof accountServer>>;
let server: Server;
let who: string | null;
let passOn: typeof fetch;
beforeEach(async () => {
  server = await accountServer();
  who = "casper@example.com";
  passOn = server.fetchAs(() => who);
  vi.stubGlobal("fetch", ((input, init) => passOn(input, init)) as typeof fetch);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  let made = 0;
  URL.createObjectURL = () => `blob:account/${(made += 1)}`;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function logIn(here: Tables = memoryTables()) {
  const { library, account } = await connect(here);
  if (account.status !== "in") throw new Error(`Not logged in: ${account.status}`);
  return { here, library, account };
}
const names = async (library: Library): Promise<string[]> => (await library.recent()).map((d) => d.name).sort();
const deck = testDeck([{ key: "a", quantity: 2 }]);

describe("the account helper", () => {
  const ask = async (note: string | null, init: RequestInit = {}, path = "me", settings?: object): Promise<Response> => {
    const headers = new Headers({ "sec-fetch-site": "same-origin", ...(init.headers as Record<string, string>) });
    if (note) headers.set("cf-access-jwt-assertion", note);
    return server.handle(new Request(`https://proxymoxy.test/api/account/${path}`, { ...init, headers }), settings);
  };

  it("only believes notes that Access signed for this app", async () => {
    const other = await accountServer();
    const email = "casper@example.com";
    expect((await ask(await server.sign({ email }))).status).toBe(200);
    const bad = [
      null,
      "nonsense",
      await other.sign({ email }),
      await server.sign({ email }, { audience: "another-app" }),
      await server.sign({ email }, { issuer: "https://someone-else.cloudflareaccess.test" }),
      await server.sign({ email }, { expires: "-1h" }),
      await server.sign({}),
    ];
    for (const note of bad) expect((await ask(note)).status).toBe(401);
    // A header that anyone could type is not a login.
    expect((await ask(null, { headers: { "cf-access-authenticated-user-email": email } })).status).toBe(401);
  });

  it("is off until both settings are there", async () => {
    const note = await server.sign({ email: "casper@example.com" });
    for (const settings of [{}, { ACCESS_TEAM: TEAM }, { ACCESS_AUDIENCE: AUDIENCE }, { ACCESS_TEAM: "", ACCESS_AUDIENCE: "" }]) {
      expect((await ask(note, {}, "me", settings)).status).toBe(404);
    }
  });

  it("refuses requests from other websites, except on the way back from a login", async () => {
    const note = await server.sign({ email: "casper@example.com" });
    const headers = { "sec-fetch-site": "cross-site" };
    expect((await ask(note, { headers }, "decks")).status).toBe(403);
    expect((await ask(note, { headers: { "sec-fetch-site": "same-site" }, method: "DELETE" }, "decks/a")).status).toBe(403);
    const back = await ask(note, { headers }, "login");
    expect([back.status, back.headers.get("location")]).toEqual([302, "/"]);
  });

  it("refuses decks that are damaged, too large or under another name", async () => {
    const { library } = await logIn();
    await library.save(deck);
    const note = await server.sign({ email: "casper@example.com" });
    const saved = (await (await ask(note, {}, "decks/test")).json()) as object;
    const status = async (body: string, path = "decks/new"): Promise<number> => (await ask(note, { method: "PUT", body }, path)).status;
    expect(await status("{")).toBe(400);
    expect(await status(JSON.stringify({ ...saved, id: "new", deck: {} }))).toBe(400);
    expect(await status(JSON.stringify(saved))).toBe(400);
    expect(await status(" ".repeat(2_000_000))).toBe(400);
    expect(await status(JSON.stringify({ ...saved, id: "new" }))).toBe(204);
    expect((await ask(note, {}, "decks/../../x")).status).toBe(404);
  });
});

describe("an account", () => {
  it("shows a deck and the paper presets on another device", async () => {
    const mac = await logIn();
    const phone = await logIn();
    await mac.library.save(deck);
    const papers = withPaper(STARTING_PAPERS, { notes: "Four passes" });
    await mac.library.savePapers(papers);
    expect(await phone.library.recent()).toMatchObject([{ id: "test", name: "Test deck", copies: 2, isList: false }]);
    expect((await phone.library.open("test")).deck).toEqual(deck);
    expect(await phone.library.papers()).toEqual(papers);
    await phone.library.savePapers(STARTING_PAPERS);
    expect(await mac.library.papers()).toEqual(STARTING_PAPERS);
    await phone.library.remove("test");
    expect(await mac.library.recent()).toEqual([]);
  });

  it("is private to each person", async () => {
    await (await logIn()).library.save(deck);
    who = "friend@example.com";
    const friend = await logIn();
    expect(await friend.library.recent()).toEqual([]);
    await expect(friend.library.open("test")).rejects.toThrow("not saved in your account");
    // The same address in capitals is the same person.
    who = "Casper@Example.com";
    expect(await names((await logIn()).library)).toEqual(["Test deck"]);
  });

  it("keeps both versions when two devices change the same deck", async () => {
    const mac = await logIn();
    const phone = await logIn();
    await mac.library.save(deck);
    const opened = (await phone.library.open("test")).deck;
    await mac.library.save({ ...deck, name: "From the Mac" });
    expect(await phone.library.isCurrent(opened)).toBe(false);
    expect((await phone.library.save({ ...opened, name: "From the phone" })).separateCopy).toBe(true);
    expect(await names(mac.library)).toEqual(["From the Mac", "From the phone"]);
  });

  it("keeps both versions even when they are saved at the same moment", async () => {
    const mac = await logIn();
    const phone = await logIn();
    await mac.library.save(deck);
    const opened = (await phone.library.open("test")).deck;
    const saves = await Promise.all([
      mac.library.save({ ...deck, name: "From the Mac" }),
      phone.library.save({ ...opened, name: "From the phone" }),
    ]);
    expect(saves.filter((s) => s.separateCopy)).toHaveLength(1);
    expect(await names(mac.library)).toEqual(["From the Mac", "From the phone"]);
  });

  it("does not take its own save for another device's when the answer got lost", async () => {
    const { library } = await logIn();
    await library.save(deck);
    const online = passOn;
    passOn = async (input, init) => {
      const response = await online(input, init);
      if (init?.method === "PUT") throw new TypeError("Load failed");
      return response;
    };
    await expect(library.save({ ...deck, name: "Second" })).rejects.toThrow("cannot reach your account");
    passOn = online;
    expect((await library.save({ ...deck, name: "Third" })).separateCopy).toBe(false);
    expect(await names(library)).toEqual(["Third"]);
  });

  it("says when the login ran out, and saves once it is back", async () => {
    const { library } = await logIn();
    who = null;
    await expect(library.save(deck)).rejects.toThrow(LOGGED_OUT);
    who = "casper@example.com";
    await library.save(deck);
    expect(await names(library)).toEqual(["Test deck"]);
  });

  it("copies the decks of this browser once, and leaves them here", async () => {
    const here = memoryTables();
    const papers = withPaper(STARTING_PAPERS, { notes: "Mine" });
    await createLibrary(here).save(deck);
    await createLibrary(here).save({ ...deck, id: "second", name: "Second" });
    await createLibrary(here).savePapers(papers);
    await here.put("decks", "broken", { format: 99 });
    const { library, account } = await logIn(here);
    expect(await account.toCopy()).toBe(3);
    expect(await account.copy()).toEqual({ copied: 2, unreadable: 1, papers });
    expect(await names(library)).toEqual(["Second", "Test deck"]);
    await library.save({ ...(await library.open("test")).deck, name: "Changed online" });
    expect(await account.copy()).toMatchObject({ copied: 0 });
    expect(await names(library)).toEqual(["Changed online", "Second"]);
    expect((await createLibrary(here).open("test")).deck.name).toBe("Test deck");
  });

  it("keeps the pictures of its decks in this browser, also while logged out", async () => {
    const url = await keepPicture(new TextEncoder().encode("dragon").buffer as ArrayBuffer, "image/png");
    const card = customCard("dragon", "My Dragon", { url, width: 1, height: 1 }, null, 3);
    const { here, library } = await logIn();
    await library.save(changeDeck(deck, { type: "add-custom", card, quantity: 1 }, 8));
    await createLibrary(here).tidy();
    expect(await here.keys("pictures")).toHaveLength(1);
    // The deck still opens on a device that does not have the picture, and keeps its place there.
    vi.resetModules();
    const other = await import("../src/storage/account");
    const phone = await other.connect(memoryTables());
    const opened = await phone.library.open("test");
    expect(opened.lostPictures).toBe(1);
    await phone.library.save({ ...opened.deck, name: "Renamed" });
    expect((await library.open("test")).lostPictures).toBe(0);
    await library.tidy();
    expect(await here.keys("pictures")).toHaveLength(1);
    // Deleted on the other device, so nothing here needs the picture any more.
    await phone.library.remove("test");
    await library.tidy();
    expect(await here.keys("pictures")).toEqual([]);
  });

  it("is only offered where it is set up", async () => {
    who = null;
    expect((await connect(memoryTables())).account).toEqual({ status: "out", problem: null });
    passOn = () => Promise.resolve(Response.json({ error: "Accounts are not set up here." }, { status: 404 }));
    expect((await connect(memoryTables())).account).toEqual({ status: "off" });
    passOn = () => Promise.reject(new TypeError("Load failed"));
    expect((await connect(memoryTables())).account).toMatchObject({ status: "out", problem: expect.stringContaining("could not check") });
  });
});
