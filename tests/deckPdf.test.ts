import { PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { facesOf } from "../src/core/cards";
import { changeDeck, type Deck, type DeckAction } from "../src/core/deck";
import { paginate, type Page } from "../src/core/pagination";
import { marginLines } from "../src/core/cutMarks";
import { artKey, checkCardPlaces, placeCards, printFiles, sheetLabel } from "../src/core/printPlan";
import { applyChanges, findChanges } from "../src/core/refresh";
import { cardsPerPage, CUT_MARK_DISTANCES, layOutSheet, LETTER_SHEET, withLayout } from "../src/core/sheet";
import { deckPdf } from "../src/export/deckPdf";
import { fromArchidekt, testDeck } from "./helpers";

const CAPACITY = cardsPerPage(LETTER_SHEET);
const BACK = { name: "back", previewUrl: "back", printUrl: "back", bleed: 0 };
const change = (deck: Deck, action: DeckAction): Deck => changeDeck(deck, action, CAPACITY);
const only = (pages: Page[]): Page => {
  const [page] = pages;
  if (!page || pages.length > 1) throw new Error("Expected one page");
  return page;
};

/** Nine plain cards and three double-faced ones, whose faces are told apart by their pictures. */
function mixedDeck(): Deck {
  const deck = testDeck([
    ...Array.from({ length: 9 }, (_, i) => ({ key: `one${i}`, quantity: 1 })),
    ...["a", "b", "c"].map((key) => ({ key, quantity: 1, twoSided: true })),
  ]);
  for (const card of Object.values(deck.cards)) {
    if (card.version.status !== "exact") continue;
    const face = (side: string) => ({ name: card.key, previewUrl: "p", printUrl: `${card.key}-${side}` });
    const { printing } = card.version;
    printing.faces = printing.faces.length === 2 ? [face("front"), face("back")] : [face("front")];
  }
  return deck;
}

describe("what prints where", () => {
  it("puts every back behind its own front", () => {
    const deck = mixedDeck();
    const page = paginate(deck, CAPACITY).find((p) => p.sides === "two-sided");
    if (!page) throw new Error("No two-sided page");
    const { slots, paper } = layOutSheet(LETTER_SHEET);
    const front = placeCards(page, "front", 4, null);
    const back = placeCards(page, "back", 4, null);
    expect(front).toHaveLength(3);
    front.forEach(({ row, slot, art }, i) => {
      const behind = back[i];
      const from = slots[slot];
      const to = slots[behind?.slot ?? -1];
      expect(behind?.row).toBe(row);
      expect(art && artKey(art)).toBe(`auto ${row.card.key}-front`);
      expect(behind?.art && artKey(behind.art)).toBe(`auto ${row.card.key}-back`);
      // Turned over like a book page, the back lands on the same spot.
      expect(paper.width - (to?.x ?? 0) - (to?.width ?? 0)).toBeCloseTo(from?.x ?? -1);
      expect(to?.y).toBe(from?.y);
    });
  });

  it("splits one-sided and two-sided sheets, until a card back makes every sheet two-sided", () => {
    const pages = paginate(mixedDeck(), CAPACITY);
    expect(printFiles(pages, null).map((f) => [f.sides, f.pages.map((p) => p.number)])).toEqual([
      ["one-sided", [1, 2]],
      ["two-sided", [3]],
    ]);
    expect(printFiles(pages, BACK).map((f) => [f.sides, f.pages.length])).toEqual([["two-sided", 3]]);
  });

  it("leaves the paper blank behind a regular card on a mixed sheet, and only feeds that sheet twice", () => {
    const pages = paginate(change(mixedDeck(), { type: "mix-sides", on: true }), CAPACITY);
    expect(printFiles(pages, null).map((f) => [f.sides, f.pages.map((p) => p.number)])).toEqual([
      ["one-sided", [1]],
      ["two-sided", [2]],
    ]);
    const back = pages.slice(1).flatMap((p) => placeCards(p, "back", 4, null).map(({ slot, art }) => [slot, art && artKey(art)]));
    expect(back).toEqual([[3, null], [2, "auto a-back"], [1, "auto b-back"], [0, "auto c-back"]]);
  });

  it("uses the card back only behind cards with no back of their own", () => {
    const pages = paginate(mixedDeck(), CAPACITY);
    const backs = pages.flatMap((p) => placeCards(p, "back", 4, BACK).map(({ row, art }) => [row.card.key, art && artKey(art)]));
    expect(backs).toContainEqual(["one0", "auto back"]);
    expect(backs).toContainEqual(["a", "auto a-back"]);
  });

  it("mirrors borderless cards unless the person picks another bleed", () => {
    let deck = testDeck([{ key: "a", quantity: 1 }]);
    const version = deck.cards["a"]?.version;
    if (version?.status === "exact") version.printing.borderColor = "borderless";
    const style = (d: Deck) => placeCards(only(paginate(d, CAPACITY)), "front", 4, null)[0]?.art;
    expect(style(deck)).toMatchObject({ bleedStyle: "mirror" });
    deck = change(deck, { type: "bleed-style", cardKeys: ["a"], style: "extend" });
    expect(style(deck)).toMatchObject({ bleedStyle: "extend" });
    deck = change(deck, { type: "bleed-style", cardKeys: ["a"], style: null });
    expect(style(deck)).toMatchObject({ bleedStyle: "mirror" });
  });
});

describe("check cards", () => {
  it("move to a one-sided page and show both faces", () => {
    const deck = change(mixedDeck(), { type: "check-cards", cardKeys: ["b"], on: true });
    const pages = paginate(deck, CAPACITY);
    const page = pages.find((p) => p.rows.some((r) => r.card.key === "b"));
    expect(page?.sides).toBe("one-sided");
    const art = page && placeCards(page, "front", 4, null).find((c) => c.row.card.key === "b")?.art;
    expect(art?.kind === "check" && art.faces.map((f) => f.printUrl)).toEqual(["b-front", "b-back"]);
    expect(paginate(change(deck, { type: "check-cards", cardKeys: ["b"], on: false }), CAPACITY)).toHaveLength(3);
  });

  it("ignores cards with one face, and keeps every copy", () => {
    const deck = testDeck([{ key: "a", quantity: 1 }, { key: "b", quantity: 11, twoSided: true }]);
    expect(change(deck, { type: "check-cards", cardKeys: ["a"], on: true }).cards["a"]?.asCheckCard).toBeUndefined();
    const split = change(deck, { type: "move-copies", entryId: "b/e1", count: 3, toPage: 1 });
    const after = change(split, { type: "check-cards", cardKeys: ["b"], on: true });
    expect(paginate(after, CAPACITY).flatMap((p) => p.slots).filter((r) => r.card.key === "b")).toHaveLength(11);
  });

  it("stay check cards after a refresh", () => {
    const deck = change(fromArchidekt(mixedDeck()), { type: "check-cards", cardKeys: ["b"], on: true });
    const styled = change(deck, { type: "bleed-style", cardKeys: ["one1"], style: "mirror" });
    const latest = fromArchidekt(mixedDeck());
    const after = applyChanges(styled, latest, findChanges(styled, latest), CAPACITY);
    expect(after.cards["b"]?.asCheckCard).toBe(true);
    expect(after.cards["one1"]?.bleedStyle).toBe("mirror");
  });

  it("fits both faces inside the card without touching", () => {
    const card = { x: 10, y: 20, width: 63, height: 88 };
    const boxes = checkCardPlaces(card).map(({ x, y, scale }) => ({
      left: x - (88 * scale) / 2,
      right: x + (88 * scale) / 2,
      top: y - (63 * scale) / 2,
      bottom: y + (63 * scale) / 2,
    }));
    for (const box of boxes) {
      expect(box.left).toBeGreaterThan(card.x);
      expect(box.right).toBeLessThan(card.x + card.width);
      expect(box.top).toBeGreaterThan(card.y);
      expect(box.bottom).toBeLessThan(card.y + card.height);
    }
    expect((boxes[1]?.top ?? 0) - (boxes[0]?.bottom ?? 0)).toBeGreaterThan(1);
  });
});

describe("deck PDF", () => {
  const PIXEL = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIgAf//Z";
  const art = { jpeg: Uint8Array.from(atob(PIXEL), (c) => c.charCodeAt(0)).buffer, bleed: { x: 1, y: 1 } };

  async function make(deck: Deck, cardBack = deck.cardBack, settings = LETTER_SHEET) {
    const pages = paginate(deck, cardsPerPage(settings));
    const wanted = pages.flatMap((p) =>
      (["front", "back"] as const).flatMap((side) => placeCards(p, side, settings.columns, cardBack).flatMap((c) => c.art ?? [])),
    );
    return Promise.all(
      printFiles(pages, cardBack).map(async (file) => {
        const bytes = await deckPdf({
          deck,
          file,
          pageCount: pages.length,
          settings,
          art: new Map(wanted.map((a) => [artKey(a), art])),
        });
        return PDFDocument.load(bytes);
      }),
    );
  }

  it("makes one page a sheet, or two when it prints on both sides, at full size", async () => {
    const [oneSided, twoSided] = await make(mixedDeck());
    expect(oneSided?.getPageCount()).toBe(2);
    expect(twoSided?.getPageCount()).toBe(2);
    for (const pdf of [oneSided, twoSided]) {
      expect(pdf?.getPages().every((p) => Math.round(p.getWidth()) === 792 && Math.round(p.getHeight()) === 612)).toBe(true);
      expect(pdf?.catalog.getViewerPreferences()?.getPrintScaling()).toBe("None");
    }
  });

  it("puts nine cards on an upright page, with the label up the side", async () => {
    const sheet = withLayout({ ...LETTER_SHEET, cutting: "hand" }, { portrait: true, touching: true });
    const [pdf] = await make(testDeck([{ key: "a", quantity: 18 }]), null, sheet);
    expect(pdf?.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([[612, 792], [612, 792]]);
    const page = paginate(testDeck([{ key: "a", quantity: 1 }]), 9)[0];
    if (!page) throw new Error("No page");
    const label = sheetLabel(testDeck([{ key: "a", quantity: 1 }]), page, 1, "front", sheet);
    expect(label.turned).toBe(true);
    // Between the lines for cutting by hand and the cards.
    expect(label.x - label.size * 0.75).toBeGreaterThan(8);
    expect(label.x + label.size * 0.25).toBeLessThan(Math.min(...layOutSheet(sheet).bleeds.map((b) => b.x)));
  });

  it("stores a card once however many copies print", async () => {
    const [pdf] = await make(testDeck([{ key: "a", quantity: 20 }]));
    const images = pdf?.context.enumerateIndirectObjects().filter(([, object]) => "dict" in object && String((object as { dict: { get: (n: PDFName) => unknown } }).dict.get(PDFName.of("Subtype"))) === "/Image");
    expect(pdf?.getPageCount()).toBe(3);
    expect(images).toHaveLength(1);
  });

  it("prints cards that have no version as empty slots, and survives emoji in the deck name", async () => {
    const deck = testDeck([{ key: "a", quantity: 1 }]);
    const card = deck.cards["a"];
    if (card) card.version = { status: "missing", reason: "" };
    expect(card && facesOf(card)).toBeNull();
    const [pdf] = await make({ ...deck, name: "Dragons 🐉 龍" });
    expect(pdf?.getPageCount()).toBe(1);
  });

  it("keeps the label clear of the cards and the lines for cutting, at every distance", () => {
    const deck = mixedDeck();
    const page = paginate(deck, CAPACITY)[0];
    if (!page) throw new Error("No page");
    for (const touching of [false, true]) {
      for (const distance of Object.keys(CUT_MARK_DISTANCES) as (keyof typeof CUT_MARK_DISTANCES)[]) {
        const sheet = withLayout({ ...LETTER_SHEET, cutting: "hand" }, { portrait: false, touching });
        sheet.cutMarkLook = { ...sheet.cutMarkLook, distance };
        const layout = layOutSheet(sheet);
        const { at, size: length } = marginLines(layout, sheet).ends;
        const { y, size } = sheetLabel(deck, page, 1, "front", sheet);
        const [low, high] = [sheet.paper.height - y - size * 0.25, sheet.paper.height - y + size * 0.75];
        expect(low >= at + length || high <= at).toBe(true);
        expect(low).toBeGreaterThan(3);
        expect(high).toBeLessThan(sheet.paper.height - Math.max(...layout.bleeds.map((b) => b.y + b.height)));
      }
    }
  });

  it("labels each side with the deck name and page number, shortening long names", () => {
    const deck = { ...mixedDeck(), name: "x".repeat(200), cardBack: BACK };
    const { marks, bleeds } = layOutSheet(LETTER_SHEET);
    const page = paginate(deck, CAPACITY)[1];
    if (!page) throw new Error("No page");
    const label = sheetLabel(deck, page, 3, "back", LETTER_SHEET);
    expect(label.value).toMatch(/^x{70}\.\.\., page 2B of 3$/);
    expect(sheetLabel({ ...deck, cardBack: null }, page, 3, "front", LETTER_SHEET).value).toMatch(/, page 2 of 3$/);
    // The words sit below every card's bleed and between the marks.
    expect(label.y - label.size).toBeGreaterThan(Math.max(...bleeds.map((b) => b.y + b.height)));
    // Lines for cutting by hand near the paper's edge take its usual place.
    const nearEdge = { ...LETTER_SHEET.cutMarkLook, distance: "edge" as const };
    const raised = sheetLabel(deck, page, 3, "front", { ...LETTER_SHEET, cutting: "hand", cutMarkLook: nearEdge });
    expect(raised.y - raised.size).toBeGreaterThan(Math.max(...bleeds.map((b) => b.y + b.height)));
    expect(raised.y + raised.size * 0.25).toBeLessThan(LETTER_SHEET.paper.height - 8);
    const reach = (label.value.length * label.size * 0.6) / 2;
    for (const mark of marks.filter((m) => m.y + m.height > label.y - label.size)) {
      expect(mark.x > label.x + reach || mark.x + mark.width < label.x - reach).toBe(true);
    }
  });
});
