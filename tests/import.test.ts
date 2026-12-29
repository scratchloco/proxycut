import { afterEach, describe, expect, it, vi } from "vitest";
import { archidektDeckId, readArchidektDeck } from "../src/import/archidekt";
import { readDecklist } from "../src/import/decklist";
import { importDeck } from "../src/import/importDeck";
import { findVersions, matchVersion } from "../src/import/scryfall";
import { scryfallCard, twoFacedCard } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

const row = (name: string, set: string, number: string, extra: object = {}) => ({
  quantity: 1,
  categories: [],
  deletedAt: null,
  card: { uid: `${set}-${number}`, collectorNumber: number, edition: { editioncode: set }, oracleCard: { name } },
  ...extra,
});

describe("Archidekt links", () => {
  it.each([
    ["https://archidekt.com/decks/365563/my_deck", "365563"],
    ["www.archidekt.com/decks/12", "12"],
    ["https://archidekt.com/decks/12?view=table#top", "12"],
    ["https://archidekt.com.evil.example/decks/12", null],
    ["1 Sol Ring", null],
  ])("reads %s", (text, id) => expect(archidektDeckId(text)).toBe(id));
});

describe("Archidekt decks", () => {
  it("keeps exact versions, and leaves out deleted cards and categories outside the deck", () => {
    const data = {
      name: "Deck",
      categories: [{ name: "Maybeboard", includedInDeck: false }, { name: "Ramp", includedInDeck: true }],
      cards: [
        row("Sol Ring", "CMM", "217", { quantity: 2, categories: ["Ramp", "Maybeboard"] }),
        row("Opt", "xln", "65", { categories: ["Maybeboard"] }),
        row("Shock", "m21", "159", { deletedAt: "2026-01-01" }),
      ],
    };
    const deck = readArchidektDeck(data);
    expect(deck.cards).toEqual([
      { quantity: 2, request: { name: "Sol Ring", scryfallId: "CMM-217", setCode: "cmm", collectorNumber: "217" } },
    ]);
    expect(deck.leftOut).toEqual([{ name: "Maybeboard", count: 1, included: false }]);

    const all = readArchidektDeck(data, ["Maybeboard"]);
    expect(all.cards.map((c) => c.request.name)).toEqual(["Sol Ring", "Opt"]);
    expect(all.leftOut).toEqual([{ name: "Maybeboard", count: 1, included: true }]);
  });

  it("stops when the data is not what it expects", () => {
    expect(() => readArchidektDeck({ name: "x", categories: [], cards: [{ quantity: 1, categories: [] }] })).toThrow(
      /does not recognize/,
    );
  });
});

describe("pasted lists", () => {
  it("reads quantities, versions, foil marks and categories", () => {
    const { cards } = readDecklist(
      ["1x Sol Ring (cmm) 217 *F* [Ramp]", "2 Fire // Ice", "Opt", "1 Plains (PLST) MIR-331", "3x Shock (m21)"].join("\n"),
    );
    expect(cards).toEqual([
      { quantity: 1, request: { name: "Sol Ring", setCode: "cmm", collectorNumber: "217" } },
      { quantity: 2, request: { name: "Fire // Ice" } },
      { quantity: 1, request: { name: "Opt" } },
      { quantity: 1, request: { name: "Plains", setCode: "plst", collectorNumber: "MIR-331" } },
      { quantity: 3, request: { name: "Shock", setCode: "m21" } },
    ]);
  });

  it("leaves out the sideboard and reports lines it cannot use", () => {
    const deck = readDecklist("Deck\n1 Opt\n900 Shock\n\nSideboard:\n2 Duress");
    expect(deck.cards).toHaveLength(1);
    expect(deck.notes).toEqual([expect.stringContaining("2 cards left out"), expect.stringContaining("900 Shock")]);
  });
});

describe("versions", () => {
  const ring = scryfallCard("Sol Ring", "cmm", "217");

  it("accepts only the exact printing the deck names", () => {
    const request = { name: "Sol Ring", scryfallId: "cmm-217", setCode: "cmm", collectorNumber: "217" };
    expect(matchVersion(request, [scryfallCard("Sol Ring", "c21", "1"), ring])).toMatchObject({ status: "exact" });
    expect(matchVersion({ ...request, scryfallId: "other" }, [ring]).status).toBe("missing");
    expect(matchVersion({ ...request, collectorNumber: "218" }, [ring])).toMatchObject({
      status: "missing",
      reason: expect.stringContaining("disagree") as string,
    });
  });

  it("does not trust a set and number that belong to another card", () => {
    expect(matchVersion({ name: "Opt", setCode: "cmm", collectorNumber: "217" }, [ring]).status).toBe("missing");
  });

  it("asks for a yes when the list names no version", () => {
    expect(matchVersion({ name: "sol ring" }, [ring]).status).toBe("unconfirmed");
    expect(matchVersion({ name: "Séance" }, [scryfallCard("Seance", "a", "1")]).status).toBe("unconfirmed");
  });

  it("gives a double-faced card two faces and a split card one", () => {
    const faces = (name: string, card: ReturnType<typeof scryfallCard>): number | undefined => {
      const version = matchVersion({ name }, [card]);
      return "printing" in version ? version.printing.faces.length : undefined;
    };
    expect(faces("Delver of Secrets", twoFacedCard("Delver of Secrets // Insectile Aberration", "isd", "51"))).toBe(2);
    const split = scryfallCard("Fire // Ice", "apc", "128", { card_faces: [{ name: "Fire" }, { name: "Ice" }] });
    expect(faces("Fire // Ice", split)).toBe(1);
  });

  it("looks cards up in batches of 75", async () => {
    vi.useFakeTimers();
    const sizes: number[] = [];
    vi.stubGlobal("fetch", (_url: string, init: { body: string }) => {
      sizes.push((JSON.parse(init.body) as { identifiers: unknown[] }).identifiers.length);
      return Promise.resolve(Response.json({ data: [] }));
    });
    const result = findVersions(Array.from({ length: 80 }, (_, i) => ({ name: `Card ${i}` })));
    await vi.runAllTimersAsync();
    expect(await result).toHaveLength(80);
    expect(sizes).toEqual([75, 5]);
    vi.useRealTimers();
  });
});

describe("importing", () => {
  it("joins the same printing listed twice", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: [scryfallCard("Sol Ring", "cmm", "217")] })));
    const deck = await importDeck("1 Sol Ring (cmm) 217\n2 Sol Ring (cmm) 217 *F*");
    expect(deck.entries.map((e) => e.quantity)).toEqual([3]);
  });

  it("explains links to other sites", async () => {
    await expect(importDeck("https://example.com/decks/1")).rejects.toThrow(/not an Archidekt deck/);
  });
});
