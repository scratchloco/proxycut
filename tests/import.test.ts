import { afterEach, describe, expect, it, vi } from "vitest";
import { readDeckLink } from "../src/core/sites";
import { readArchidektDeck } from "../src/import/archidekt";
import { readDecklist } from "../src/import/decklist";
import { importDeck } from "../src/import/importDeck";
import { findByName, findVersions, matchVersion } from "../src/import/scryfall";
import { scryfallCard, twoFacedCard } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

const row = (name: string, set: string, number: string, extra: object = {}) => ({
  quantity: 1,
  categories: [],
  deletedAt: null,
  card: { uid: `${set}-${number}`, collectorNumber: number, edition: { editioncode: set }, oracleCard: { name } },
  ...extra,
});

describe("deck links", () => {
  it.each([
    ["https://archidekt.com/decks/365563/my_deck", "archidekt", "365563"],
    [" www.archidekt.com/decks/12 ", "archidekt", "12"],
    ["https://archidekt.com/decks/12?view=table#top", "archidekt", "12"],
    ["https://moxfield.com/decks/AbC_d-EfGhIjKlMnOpQrSt", "moxfield", "AbC_d-EfGhIjKlMnOpQrSt"],
    ["www.moxfield.com/decks/AbC_d-EfGhIjKlMnOpQrSt/primer", "moxfield", "AbC_d-EfGhIjKlMnOpQrSt"],
    ["https://www.mtggoldfish.com/deck/123456#paper", "mtggoldfish", "deck/123456"],
    ["mtggoldfish.com/deck/visual/123456", "mtggoldfish", "deck/123456"],
    ["https://www.mtggoldfish.com/archetype/modern-living-end#paper", "mtggoldfish", "archetype/modern-living-end"],
  ])("recognizes %s", (text, site, id) => expect(readDeckLink(text)).toEqual({ site, id }));

  it.each([
    "https://archidekt.com.evil.example/decks/12",
    "https://moxfield.com/decks/public",
    "https://moxfield.com/users/somebody",
    "https://www.mtggoldfish.com/metagame/modern",
    "1 Sol Ring",
  ])("does not take %s for a deck", (text) => expect(readDeckLink(text)).toBeNull());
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

describe("lists from other sites", () => {
  it("reads Moxfield's sections, foil marks and tags", () => {
    const { cards, notes } = readDecklist("1 Sol Ring (CMM) 217 *F* #Ramp\n1 Opt (XLN) 65 *E*\n\nSIDEBOARD:\n2 Duress (M21) 96");
    expect(cards.map((c) => c.request)).toEqual([
      { name: "Sol Ring", setCode: "cmm", collectorNumber: "217" },
      { name: "Opt", setCode: "xln", collectorNumber: "65" },
    ]);
    expect(notes).toEqual([expect.stringContaining("2 cards left out")]);
  });

  it("reads MTGGoldfish's versions, and says that a second group prints too", () => {
    const { cards, notes } = readDecklist("4 Plains <251> [THB] (F)\n1 Opt <extended> [XLN]\n2 Shock [M21]\nIsland\n\n3 Duress [M21]\n");
    expect(cards.map((c) => c.request)).toEqual([
      { name: "Plains", setCode: "thb", collectorNumber: "251" },
      { name: "Opt", setCode: "xln" },
      { name: "Shock", setCode: "m21" },
      { name: "Island" },
      { name: "Duress", setCode: "m21" },
    ]);
    expect(notes).toEqual([expect.stringContaining("3 cards after a blank line")]);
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
    await expect(importDeck("https://example.com/decks/1")).rejects.toThrow(/not a deck ProxyMoxy can open/);
    await expect(importDeck("example.com/decks/1")).rejects.toThrow(/not a deck ProxyMoxy can open/);
  });

  it("remembers where a pasted list was copied from", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: [scryfallCard("Sol Ring", "cmm", "217")] })));
    const copiedFrom = { site: "moxfield", id: "AbC_d-EfGhIjKlMnOpQrSt" } as const;
    const deck = await importDeck("2 Sol Ring (CMM) 217", { copiedFrom });
    expect(deck.name).toBe("Moxfield deck");
    expect(deck.source).toEqual({ ...copiedFrom, copies: { "cmm-217": 2 }, leftOut: [] });
    await expect(importDeck("moxfield.com/decks/AbC_d-EfGhIjKlMnOpQrSt", { copiedFrom })).rejects.toThrow(/That is a link/);
  });
});

describe("custom cards on Archidekt", () => {
  const url = (id: string): string =>
    `https://storage.googleapis.com/topdekt-user/images/uploads/ab/ab000000-0000-4000-8000-00000000000${id}.png`;
  const custom = (id: number, name: string, front: string | null, extra: object = {}) => ({
    quantity: 1,
    categories: [],
    deletedAt: null,
    card: { id, frontName: name, frontImageUrl: front, hasBack: false, backName: null, backImageUrl: null, ...extra },
  });
  const load = async (customCards: object[], failing = "none") => {
    vi.stubGlobal("fetch", (address: string) => {
      if (address.includes("/pictures/")) {
        if (address.includes(failing)) return Promise.resolve(Response.json({}, { status: 502 }));
        return Promise.resolve(new Response(address, { headers: { "content-type": "image/png" } }));
      }
      return Promise.resolve(Response.json({ name: "Mine", categories: [], cards: [], customCards }));
    });
    let made = 0;
    URL.createObjectURL = () => `blob:art/${(made += 1)}`;
    return importDeck("archidekt.com/decks/1");
  };

  it("load with their pictures, and count as part of the deck", async () => {
    const deck = await load([
      custom(1, "Dragon", url("1")),
      custom(2, "Day", url("2"), { hasBack: true, backName: "Night", backImageUrl: url("3") }),
    ]);
    expect(Object.values(deck.cards).map((c) => c.version)).toMatchObject([
      { status: "custom", faces: [{ bleed: 0 }] },
      { status: "custom", faces: [{ bleed: 0 }, { bleed: 0 }] },
    ]);
    expect(Object.values(deck.source?.copies ?? {})).toEqual([1, 1]);
    expect(deck.notes).toEqual([]);
  });

  it("keep their slot when a picture is missing, does not load or is somewhere else", async () => {
    const deck = await load(
      [custom(1, "Plain", null), custom(2, "Broken", url("2")), custom(3, "Elsewhere", "https://evil.example/a.png")],
      "0002.png",
    );
    const reasons = Object.values(deck.cards).map((c) => (c.version.status === "missing" ? c.version.reason : null));
    expect(reasons).toEqual([
      "Archidekt has no picture of this custom card.",
      "Its picture did not load from Archidekt. Re-sync to try again.",
      "Archidekt has no picture of this custom card.",
    ]);
    // The same key once it loads, so a refresh fills the slot.
    expect(Object.keys((await load([custom(2, "Broken", url("2"))])).cards)).toEqual([Object.keys(deck.cards)[1]]);
  });

  it("print only the front of a card whose back has no picture, and say so", async () => {
    const deck = await load([custom(1, "Day", url("1"), { hasBack: true, backName: "Night" })]);
    expect(Object.values(deck.cards)[0]?.version).toMatchObject({ status: "custom", faces: [{}] });
    expect(deck.notes[0]).toMatch(/only the front prints/);
  });
});

describe("searching by name", () => {
  it("puts the exact name first, and only sends words", async () => {
    const asked = vi.fn<(url: string) => Promise<Response>>(() =>
      Promise.resolve(Response.json({ data: [scryfallCard("Opt Out", "tst", "1"), scryfallCard("Adopt", "tst", "1"), scryfallCard("Opt", "tst", "1")] })),
    );
    vi.stubGlobal("fetch", asked);
    const { found, more } = await findByName('opt" or set:lea');
    expect(new URL(asked.mock.calls[0]?.[0] ?? "").searchParams.get("q")).toBe('name:"opt" name:"or" name:"set" name:"lea"');
    expect([found.length, more]).toEqual([3, false]);
    expect((await findByName("opt")).found.map((c) => c.name)).toEqual(["Opt", "Opt Out", "Adopt"]);
  });

  it("asks about a typo once nothing matches", async () => {
    vi.stubGlobal("fetch", (url: string) =>
      Promise.resolve(url.includes("fuzzy=lightnig+bolt") ? Response.json(scryfallCard("Lightning Bolt", "tst", "1")) : Response.json({}, { status: 404 })),
    );
    expect((await findByName("lightnig bolt")).found.map((c) => c.name)).toEqual(["Lightning Bolt"]);
    expect((await findByName("zzzz")).found).toEqual([]);
  });
});
