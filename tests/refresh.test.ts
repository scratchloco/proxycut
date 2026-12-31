import { describe, expect, it } from "vitest";
import { isCustom } from "../src/core/cards";
import { customCard, pictureWarnings } from "../src/core/customCard";
import { changeDeck, type Deck } from "../src/core/deck";
import { paginate } from "../src/core/pagination";
import { applyChanges, findChanges, hasNewArt } from "../src/core/refresh";
import { LETTER_SHEET } from "../src/core/sheet";
import { fromArchidekt, testDeck } from "./helpers";

type Cards = Parameters<typeof testDeck>[0];
const linked = (cards: Cards): Deck => fromArchidekt(testDeck(cards));
const summary = (deck: Deck, latest: Deck) => findChanges(deck, latest).map((c) => `${c.kind} ${c.card.key} ${c.before}>${c.after}`);
const show = (deck: Deck): string[] => paginate(deck, 8).map((p) => p.rows.map((r) => `${r.quantity}${r.card.key}`).join(" "));
const applyAll = (deck: Deck, latest: Deck): Deck => applyChanges(deck, latest, findChanges(deck, latest), 8);

describe("refreshing", () => {
  const deck = linked([{ key: "old", name: "Opt", quantity: 1 }, { key: "a", quantity: 2 }, { key: "b", quantity: 1 }]);
  const latest = linked([{ key: "new", name: "Opt", quantity: 1 }, { key: "a", quantity: 4 }, { key: "c", quantity: 1 }]);

  it("finds new art, new cards, removals and quantities", () => {
    expect(summary(deck, latest)).toEqual(["version new 1>1", "quantity a 2>4", "added c 0>1", "removed b 1>0"]);
    expect(summary(deck, deck)).toEqual([]);
  });

  it("applies them, with new art taking the old card's place", () => {
    const refreshed = applyAll(deck, latest);
    expect(show(refreshed)).toEqual(["1new 4a 1c"]);
    expect(findChanges(refreshed, latest)).toEqual([]);
  });

  it("takes over a new name on Archidekt, unless the person chose one", () => {
    const there = { ...latest, name: "Their name" };
    expect(applyAll(deck, there).name).toBe("Their name");
    const mine = changeDeck(deck, { type: "rename", name: "My name" }, 8);
    expect(applyAll(applyAll(mine, there), there).name).toBe("My name");
  });

  it("puts extra copies and new cards at the end, and closes gaps without reordering", () => {
    const mine = linked(["a", "b", "c", "d"].map((key) => ({ key, quantity: 1 })));
    // Archidekt lists them in another order, which must not matter.
    const theirs = linked([{ key: "n", quantity: 1 }, { key: "d", quantity: 1 }, { key: "a", quantity: 3 }, { key: "c", quantity: 1 }]);
    expect(show(applyAll(mine, theirs))).toEqual(["1a 1c 1d 1n 2a"]);
    const again = linked([{ key: "a", quantity: 4 }, { key: "c", quantity: 1 }, { key: "d", quantity: 1 }, { key: "n", quantity: 1 }]);
    expect(show(applyAll(applyAll(mine, theirs), again))).toEqual(["1a 1c 1d 1n 3a"]);
  });

  it("swaps art in place when only some copies change, or the new art is already in the deck", () => {
    const forest = (key: string, quantity: number) => ({ key, name: "Forest", quantity });
    const mine = linked([forest("f1", 4), { key: "x", quantity: 1 }, forest("f2", 2), { key: "y", quantity: 1 }]);
    expect(show(applyAll(mine, linked([forest("f1", 6), { key: "x", quantity: 1 }, { key: "y", quantity: 1 }])))).toEqual(["4f1 1x 2f1 1y"]);
    const some = linked([forest("f1", 1), { key: "x", quantity: 1 }, forest("f2", 2), forest("f3", 3), { key: "y", quantity: 1 }]);
    expect(show(applyAll(mine, some))).toEqual(["1f1 3f3 1x 2f2 1y"]);
    const split = linked([forest("f1", 4), { key: "x", quantity: 1 }, forest("f3", 1), forest("f4", 1), { key: "y", quantity: 1 }]);
    expect(show(applyAll(mine, split))).toEqual(["4f1 1x 1f3 1f4 1y"]);
  });

  it("swaps nothing that was not ticked", () => {
    const forest = (key: string, quantity: number) => ({ key, name: "Forest", quantity });
    const mine = linked([forest("f1", 2), { key: "x", quantity: 1 }]);
    const theirs = linked([forest("f1", 1), forest("f3", 1), { key: "x", quantity: 1 }]);
    const added = findChanges(mine, theirs).filter((c) => c.kind === "added");
    expect(show(applyChanges(mine, theirs, added, 8))).toEqual(["2f1 1x 1f3"]);
  });

  it("puts a card whose number of sides changed at the end of its new pages", () => {
    const mine = linked([{ key: "old", name: "Opt", quantity: 1 }, { key: "a", quantity: 1 }, { key: "t", quantity: 1, twoSided: true }]);
    const theirs = linked([{ key: "new", name: "Opt", quantity: 1, twoSided: true }, { key: "a", quantity: 1 }, { key: "t", quantity: 1, twoSided: true }]);
    expect(show(applyAll(mine, theirs))).toEqual(["1a", "1t 1new"]);
  });

  it("keeps new art on the page the old version was placed on", () => {
    const grouped = changeDeck(deck, { type: "regroup", entryIds: ["old/e0"] }, 8);
    const pages = paginate(applyAll(grouped, latest), 8);
    expect(pages.map((p) => [p.ownSheet, ...p.rows.map((r) => r.card.key)])).toEqual([[false, "a", "c"], [true, "new"]]);
  });

  it("lets go of the page when the new version has a different number of sides", () => {
    const placed = linked([{ key: "old", name: "Opt", quantity: 1, page: 0 }]);
    const flipped = linked([{ key: "new", name: "Opt", quantity: 1, twoSided: true }]);
    expect(applyAll(placed, flipped).entries).toMatchObject([{ cardKey: "new", quantity: 1, pinnedPage: null }]);
  });

  it("flags cards changed in both places, and leaves cards only changed here alone", () => {
    let mine = changeDeck(deck, { type: "set-quantity", entryId: "a/e1", quantity: 3 }, 8);
    expect(findChanges(mine, latest).filter((c) => c.changedHere).map((c) => c.card.key)).toEqual(["a"]);
    mine = changeDeck(deck, { type: "remove-entries", entryIds: ["a/e1"] }, 8);
    expect(summary(mine, deck)).toEqual([]);
  });

  it("never touches custom cards", () => {
    const picture = { url: "blob:mine", width: 745, height: 1040 };
    // It shares a name with a card whose art changes, which must not matter.
    const custom = customCard("1", "Opt", picture, null, 3);
    const twoSided = customCard("2", "Mine", picture, picture, 0);
    const many = Array.from({ length: 20 }, (_, i) => ({ key: `x${i}`, quantity: 1 }));
    let mine = linked([{ key: "old", name: "Opt", quantity: 1 }, ...many]);
    mine = changeDeck(mine, { type: "add-custom", card: custom, quantity: 10 }, 8);
    mine = changeDeck(mine, { type: "add-custom", card: twoSided, quantity: 1 }, 8);
    const customs = (deck: Deck) =>
      paginate(deck, 8).flatMap((p) => p.rows.filter((r) => isCustom(r.card)).map((r) => [p.index, r.quantity, r.card]));
    const before = customs(mine);
    expect(before.map(([page, quantity]) => [page, quantity])).toEqual([[2, 3], [3, 7], [0, 1]]);

    const extra = Array.from({ length: 30 }, (_, i) => ({ key: `y${i}`, quantity: 1 }));
    for (const next of [linked([{ key: "new", name: "Opt", quantity: 2 }, ...many, ...extra]), linked([...many.slice(2)])]) {
      expect(findChanges(mine, next).filter((c) => isCustom(c.card) || (c.previous && isCustom(c.previous)))).toEqual([]);
      expect(customs(applyAll(mine, next))).toEqual(before);
    }
    // Pages that a refresh empties close up, but the custom cards on the others stay together.
    expect(customs(applyAll(mine, linked([]))).map(([page, quantity]) => [page, quantity])).toEqual([[0, 3], [1, 7], [0, 1]]);
  });

  it("does not offer a change again after it was turned down", () => {
    const kept = applyChanges(deck, latest, [], 8);
    expect(show(kept)).toEqual(show(deck));
    expect(findChanges(kept, latest)).toEqual([]);
  });

  it("takes copies that flow automatically before ones placed by hand", () => {
    const placed = changeDeck(linked([{ key: "a", quantity: 4 }, { key: "b", quantity: 1 }]), { type: "regroup", entryIds: ["b/e1"] }, 8);
    const split = changeDeck(placed, { type: "move-copies", entryId: "a/e0", count: 2, toPage: 1 }, 8);
    const fewer = linked([{ key: "a", quantity: 2 }, { key: "b", quantity: 1 }]);
    expect(show(applyAll(split, fewer))).toEqual(["2a 1b"]);
  });
});

describe("custom pictures", () => {
  const warnings = (width: number, height: number, bleed = 0): number =>
    pictureWarnings({ url: "", width, height }, bleed, LETTER_SHEET.card).length;

  it("warns about the wrong shape and too few pixels", () => {
    expect(warnings(745, 1040)).toBe(0);
    expect(warnings(1500, 2100)).toBe(0);
    expect(warnings(2000, 2000)).toBe(1);
    expect(warnings(300, 419)).toBe(1);
    expect(warnings(300, 300)).toBe(2);
  });

  it("allows for bleed that is already in the picture", () => {
    expect(warnings(822, 1122, 3.175)).toBe(0);
    expect(warnings(745, 1040, 3.175)).toBeGreaterThan(0);
  });
});

describe("refreshing around cards added here", () => {
  const face = { name: "Dragon", previewUrl: "blob:a", printUrl: "blob:a" };
  const withVersion = (deck: Deck, version: Deck["cards"][string]["version"]): Deck => ({
    ...deck,
    cards: Object.fromEntries(Object.entries(deck.cards).map(([key, card]) => [key, key.startsWith("archidekt/") ? { ...card, version } : card])),
  });
  const plain = linked([{ key: "archidekt/1", quantity: 1 }, { key: "a", quantity: 3 }]);
  const missing = withVersion(plain, { status: "missing", reason: "It did not load." });
  const loaded = withVersion(plain, { status: "custom", faces: [face] });

  it("leaves searched cards and blank slots alone", () => {
    const added = testDeck([{ key: "added/a", quantity: 1 }]).cards["added/a"];
    if (!added) throw new Error("No card");
    let mine = changeDeck(linked([{ key: "a", quantity: 3 }]), { type: "add-card", card: added, quantity: 2 }, 8);
    mine = changeDeck(mine, { type: "add-blank", sides: "one-sided", toPage: 0, spot: 0 }, 8);
    expect(findChanges(mine, linked([{ key: "a", quantity: 3 }]))).toEqual([]);
    expect(show(applyAll(mine, linked([{ key: "b", quantity: 1 }])))).toEqual(["1blank/one-sided 2added/a 1b"]);
  });

  it("fills in a picture that did not load before, and never loses one that did", () => {
    expect([hasNewArt(missing, loaded), hasNewArt(loaded, missing), hasNewArt(loaded, loaded)]).toEqual([true, false, false]);
    expect(applyChanges(missing, loaded, [], 8).cards["archidekt/1"]?.version.status).toBe("custom");
    expect(applyChanges(loaded, missing, [], 8).cards["archidekt/1"]?.version.status).toBe("custom");
  });

  it("keeps the person's own picture, and asks before new art replaces it", () => {
    const own = { ...face, printUrl: "blob:own" };
    const mine = changeDeck(missing, { type: "use-pictures", cardKey: "archidekt/1", faces: [own] }, 8);
    expect(applyChanges(mine, loaded, [], 8).cards["archidekt/1"]?.version).toEqual({ status: "custom", faces: [own] });
    const next = linked([{ key: "archidekt/1 b", name: "archidekt/1", quantity: 1 }, { key: "a", quantity: 3 }]);
    expect(findChanges(mine, next)).toMatchObject([{ kind: "version", pickedHere: true }]);
  });
});
