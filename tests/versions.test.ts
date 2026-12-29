import { afterEach, describe, expect, it, vi } from "vitest";
import { printingOf, type Printing } from "../src/core/cards";
import { changeDeck, type Deck } from "../src/core/deck";
import { paginate } from "../src/core/pagination";
import { applyChanges, findChanges } from "../src/core/refresh";
import { findChoices, findTokens, moreChoices } from "../src/import/scryfall";
import { fromArchidekt, scryfallCard, testDeck, twoFacedCard } from "./helpers";

type Cards = Parameters<typeof testDeck>[0];
const linked = (cards: Cards): Deck => fromArchidekt(testDeck(cards));
const show = (deck: Deck): string[] => paginate(deck, 8).map((p) => p.rows.map((r) => `${r.quantity}${printingOf(r.card)?.scryfallId}`).join(" "));
const applyAll = (deck: Deck, latest: Deck): Deck => applyChanges(deck, latest, findChanges(deck, latest), 8);
const printing = (id: string, faces = 1): Printing => {
  const [card] = Object.values(testDeck([{ key: id, name: "Opt", quantity: 1, twoSided: faces === 2 }]).cards);
  const found = card && printingOf(card);
  if (!found) throw new Error("No printing");
  return found;
};
const pick = (deck: Deck, cardKey: string, id: string, faces = 1): Deck =>
  changeDeck(deck, { type: "pick-version", cardKey, printing: printing(id, faces) }, 8);

describe("picking a version", () => {
  const deck = linked([{ key: "a", name: "Opt", quantity: 2 }, { key: "b", quantity: 1 }]);
  const mine = pick(deck, "a", "mine");

  it("changes every copy in place", () => {
    expect(show(mine)).toEqual(["2mine 1b"]);
  });

  it("survives a refresh, also when the number of copies changes", () => {
    expect(findChanges(mine, deck)).toEqual([]);
    expect(show(applyChanges(mine, deck, [], 8))).toEqual(["2mine 1b"]);
    expect(show(applyAll(mine, linked([{ key: "a", name: "Opt", quantity: 3 }, { key: "b", quantity: 1 }])))).toEqual(["2mine 1b 1mine"]);
  });

  it("comes out when Archidekt removes the card", () => {
    expect(show(applyAll(mine, linked([{ key: "b", quantity: 1 }])))).toEqual(["1b"]);
  });

  it("asks before Archidekt's new art replaces the picked version, unless it is the same one", () => {
    const [change] = findChanges(mine, linked([{ key: "c", name: "Opt", quantity: 2 }, { key: "b", quantity: 1 }]));
    expect(change).toMatchObject({ kind: "version", changedHere: true, pickedHere: true });
    const latest = linked([{ key: "mine", name: "Opt", quantity: 2 }, { key: "b", quantity: 1 }]);
    expect(findChanges(mine, latest)).toMatchObject([{ kind: "version", changedHere: false }]);
    expect(show(applyAll(mine, latest))).toEqual(["2mine 1b"]);
  });

  it("moves the card to the right kind of page when the number of sides changes", () => {
    const flipped = pick(deck, "a", "flip", 2);
    expect(paginate(flipped, 8).map((p) => p.sides)).toEqual(["one-sided", "two-sided"]);
    expect(show(pick(flipped, "a", "mine"))).toEqual(["2mine 1b"]);
  });

  it("gives a card with no version one", () => {
    const start = linked([{ key: "a", name: "Opt", quantity: 1 }]);
    const card = start.cards["a"];
    if (card) card.version = { status: "missing", reason: "" };
    const fixed = pick(start, "a", "mine");
    expect(fixed.cards["a"]?.version.status).toBe("exact");
    expect(show(applyChanges(fixed, start, [], 8))).toEqual(["1mine"]);
  });
});

describe("Scryfall's versions and tokens", () => {
  afterEach(() => void vi.unstubAllGlobals());
  const [card] = Object.values(testDeck([{ key: "opt-1", name: "Opt", quantity: 1 }]).cards);
  if (!card) throw new Error("No card");

  it("lists versions with a picture, and says where more are", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      asked.push(url);
      if (url.includes("/cards/opt-1")) return Promise.resolve(Response.json({ prints_search_uri: "https://api.scryfall.com/cards/search?q=x" }));
      const data = [
        scryfallCard("Opt", "new", "1", { released_at: "2024-01-02" }),
        scryfallCard("Opt", "old", "2", { image_status: "lowres" }),
        scryfallCard("Opt", "gone", "3", { image_status: "missing" }),
      ];
      return Promise.resolve(Response.json({ data, has_more: true, next_page: "https://api.scryfall.com/next" }));
    });
    const { found, next } = await findChoices(card);
    expect(found.map((c) => [c.printing.setCode, c.year, c.printing.lowResolution])).toEqual([["new", "2024", false], ["old", null, true]]);
    expect(next).toBe("https://api.scryfall.com/next");
    await expect(moreChoices("https://example.com/next")).rejects.toThrow("does not recognize");
    const missing = { ...card, version: { status: "missing", reason: "" } as const };
    await findChoices({ ...missing, request: { name: "Fire // Ice" } });
    expect(new URL(asked.at(-1) ?? "").searchParams.get("q")).toBe('!"Fire"');
  });

  it("shows no versions when Scryfall finds none", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ code: "not_found" }, { status: 404 })));
    expect(await findChoices({ ...card, version: { status: "missing", reason: "" } })).toEqual({ found: [], next: null });
  });

  it("lists each token once with the cards that make it, and keeps the version already in the deck", async () => {
    const part = (id: string, component: string, type_line: string) => ({ id, component, type_line });
    const cards = [
      scryfallCard("Maker One", "tst", "1", { id: "m1", all_parts: [part("m1", "combo_piece", "Creature"), part("t1", "token", "Token Creature"), part("e1", "combo_piece", "Emblem — Elspeth")] }),
      scryfallCard("Maker Two", "tst", "2", { id: "m2", all_parts: [part("t2", "token", "Token Creature"), part("m1", "combo_piece", "Creature"), part("d1", "combo_piece", "Dungeon — Undercity // Card")] }),
      scryfallCard("Soldier", "ttst", "1", { id: "t1", oracle_id: "soldier", type_line: "Token Creature" }),
      scryfallCard("Soldier", "ttst", "2", { id: "t2", oracle_id: "soldier", type_line: "Token Creature", all_parts: [part("t9", "token", "Token Artifact")] }),
      scryfallCard("Elspeth Emblem", "ttst", "3", { id: "e1", oracle_id: "emblem" }),
      { ...twoFacedCard("Undercity // The Initiative", "ttst", "4"), id: "d1", oracle_id: "dungeon" },
    ];
    vi.stubGlobal("fetch", (_: string, { body }: { body: string }) => {
      const { identifiers } = JSON.parse(body) as { identifiers: { id: string }[] };
      return Promise.resolve(Response.json({ data: cards.filter((c) => identifiers.some(({ id }) => id === c.id)) }));
    });
    const deck = testDeck([{ key: "m1", quantity: 1 }, { key: "m2", quantity: 1 }, { key: "t2", quantity: 1 }]);
    const tokens = await findTokens(Object.values(deck.cards));
    expect(tokens.map((t) => [t.card.key, t.madeBy.sort()])).toEqual([
      ["e1", ["Maker One"]],
      ["t2", ["Maker One", "Maker Two"]],
      ["d1", ["Maker Two"]],
    ]);
  });

  it("adds tokens at the end, and a refresh leaves them alone", () => {
    const deck = linked([{ key: "a", quantity: 1 }]);
    const [token] = Object.values(testDeck([{ key: "t", quantity: 1 }]).cards);
    if (!token) throw new Error("No token");
    const withTokens = changeDeck(deck, { type: "set-tokens", tokens: [{ card: token, copies: 3 }] }, 8);
    expect(show(withTokens)).toEqual(["1a 3t"]);
    expect(show(applyAll(withTokens, linked([{ key: "a", quantity: 1 }, { key: "b", quantity: 1 }])))).toEqual(["1a 3t 1b"]);
    expect(show(changeDeck(withTokens, { type: "set-tokens", tokens: [{ card: token, copies: 0 }] }, 8))).toEqual(["1a"]);
  });
});
