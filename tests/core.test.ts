import { describe, expect, it } from "vitest";
import { customCard } from "../src/core/customCard";
import { canPack, cardFor, changeDeck, countCards, countCopies, pageKinds, pageSidesOf, printedEntries, roomOnPage, type Deck, type DeckAction } from "../src/core/deck";
import { record, redo, startHistory, undo } from "../src/core/history";
import { hasOwnBacks, paginate } from "../src/core/pagination";
import { placeCopies, type Spot } from "../src/core/place";
import { activePaper, STARTING_PAPERS, withCutting, withPaper, withSheet } from "../src/core/papers";
import { backSlot, cardsPerPage, layOutSheet, LETTER_SHEET, sheetProblems, withLayout } from "../src/core/sheet";
import { testDeck } from "./helpers";

const show = (deck: Deck, capacity = 8): string[] =>
  paginate(deck, capacity).map((p) => p.rows.map((r) => `${r.quantity}${r.card.key}`).join(" "));

/** Adds up rows like "a 2 0", which a split can divide. */
const copiesByCard = (rows: string[]): Record<string, number> => {
  const sums: Record<string, number> = {};
  for (const row of rows) {
    const [card, copies, page] = row.split(" ");
    sums[`${card} ${page}`] = (sums[`${card} ${page}`] ?? 0) + Number(copies);
  }
  return sums;
};

describe("pages", () => {
  it("fills pages in deck order and splits copies across a page edge", () => {
    expect(show(testDeck([{ key: "a", quantity: 6 }, { key: "b", quantity: 4 }, { key: "c", quantity: 1 }]))).toEqual([
      "6a 2b",
      "2b 1c",
    ]);
  });

  it("puts double-faced cards on their own pages, after the one-sided ones", () => {
    const pages = paginate(testDeck([{ key: "d", quantity: 1, twoSided: true }, { key: "a", quantity: 9 }]), 8);
    expect(pages.map((p) => [p.number, p.sides, p.slots.length])).toEqual([
      [1, "one-sided", 8],
      [2, "one-sided", 1],
      [3, "two-sided", 1],
    ]);
  });

  it("keeps cards placed by hand where they are and flows the rest around them", () => {
    expect(show(testDeck([{ key: "a", quantity: 8 }, { key: "b", quantity: 1, page: 0 }]))).toEqual(["7a 1b", "1a"]);
  });
});

describe("deck changes", () => {
  const deck = testDeck([{ key: "a", quantity: 8 }, { key: "b", quantity: 2 }]);

  it("moves a card to a page and closes the page it emptied", () => {
    expect(show(changeDeck(deck, { type: "move-copies", entryId: "b/e1", count: 2, toPage: 0 }, 8))).toEqual(["6a 2b", "2a"]);
    const small = testDeck([{ key: "a", quantity: 1 }, { key: "b", quantity: 1 }]);
    const apart = changeDeck(small, { type: "move-copies", entryId: "b/e1", count: 1, toPage: 1 }, 8);
    expect(show(apart)).toEqual(["1a", "1b"]);
    const without = changeDeck(apart, { type: "remove-copies", entryId: "a/e0", count: 1 }, 8);
    expect(show(without)).toEqual(["1b"]);
    expect(without.entries[0]?.pinnedPage).toBe(0);
  });

  it("refuses a move that does not fit beside cards placed by hand", () => {
    const full = testDeck([{ key: "a", quantity: 8, page: 0 }, { key: "b", quantity: 1 }]);
    expect(roomOnPage(full, "one-sided", 0, 8)).toBe(0);
    expect(show(changeDeck(full, { type: "move-copies", entryId: "b/e1", count: 1, toPage: 0 }, 8))).toEqual(show(full));
  });

  it("sends extra copies elsewhere when a placed card outgrows its page", () => {
    const placed = testDeck([{ key: "a", quantity: 8, page: 0 }]);
    const more = changeDeck(placed, { type: "set-quantity", entryId: "a/e0", quantity: 10 }, 8);
    expect(countCopies(more.entries)).toBe(10);
    expect(paginate(more, 8).map((p) => p.slots.length)).toEqual([8, 2]);
  });

  describe("dropping a card in a spot", () => {
    const letters = testDeck([..."abcdefghij"].map((key) => ({ key, quantity: 1 })));
    const ids = letters.entries.map((e) => e.id);
    const spots = (d: Deck): string[] => paginate(d, 8).map((p) => p.slots.map((r) => r.card.key).join(""));
    const place = (d: Deck, from: number, toPage: number, spot: Spot): Deck =>
      changeDeck(d, { type: "place-copies", entryId: d.entries[from]?.id ?? "", count: 1, toPage, spot }, 8);

    it("reorders cards on one page, in both directions", () => {
      expect(spots(place(letters, 0, 0, 3))).toEqual(["bcdaefgh", "ij"]);
      expect(spots(place(letters, 6, 0, 1))).toEqual(["agbcdefh", "ij"]);
    });

    it("shifts the rest along in order when the page is full, and pins nothing", () => {
      const moved = place(letters, 9, 0, 2);
      expect(spots(moved)).toEqual(["abjcdefg", "hi"]);
      expect(moved.entries.every((e) => e.pinnedPage === null)).toBe(true);
      expect(spots(place(letters, 0, 1, 1))).toEqual(["bcdefghi", "ja"]);
    });

    it("lands beside a card in the list, or in the next free slot", () => {
      expect(spots(place(letters, 0, 0, { beside: ids[4] ?? "", after: true }))).toEqual(["bcdeafgh", "ij"]);
      expect(spots(place(letters, 9, 0, { beside: ids[4] ?? "", after: false }))).toEqual(["abcdjefg", "hi"]);
      expect(spots(place(letters, 0, 1, 7))).toEqual(["bcdefghi", "ja"]);
    });

    it("keeps cards placed by hand on their page, and refuses a page full of them", () => {
      const mixed = testDeck([{ key: "a", quantity: 9 }, { key: "p", quantity: 1, page: 0 }, { key: "z", quantity: 1 }]);
      const moved = place(mixed, 2, 0, 0);
      expect(spots(moved)).toEqual(["zaaaaaap", "aaa"]);
      expect(moved.entries.find((e) => e.cardKey === "p")?.pinnedPage).toBe(0);
      const full = testDeck([{ key: "a", quantity: 8, page: 0 }, { key: "b", quantity: 1 }]);
      expect(placeCopies(full, { entryId: "b/e1", count: 1, toPage: 0, spot: 0 }, 8)).toBeNull();
    });

    it("splits a run of copies to land between them", () => {
      const runs = testDeck([{ key: "a", quantity: 4 }, { key: "b", quantity: 1 }]);
      expect(show(place(runs, 1, 0, 2))).toEqual(["2a 1b 2a"]);
      expect(show(place(place(runs, 1, 0, 2), 1, 0, 4))).toEqual(["4a 1b"]);
    });
  });

  it("puts a card placed by hand back into the automatic order", () => {
    const placed = testDeck([{ key: "a", quantity: 1, page: 0 }]);
    const freed = changeDeck(placed, { type: "unpin", entryId: "a/e0" }, 8);
    expect(freed.entries.map((e) => [e.cardKey, e.quantity, e.pinnedPage])).toEqual([["a", 1, null]]);
  });

  it("leaves basic lands out until asked", () => {
    const lands = testDeck([{ key: "a", quantity: 1 }, { key: "forest", quantity: 9, basic: true }]);
    expect(countCopies(printedEntries(lands))).toBe(1);
    const all = changeDeck(lands, { type: "include-basic-lands", include: true }, 8);
    expect(countCopies(printedEntries(all))).toBe(10);
  });

  it("leaves a slot blank on a page, and shifts the cards after it along", () => {
    const blank = (toPage: number, spot: Spot) => ({ type: "add-blank", sides: "one-sided", toPage, spot }) as const;
    expect(show(changeDeck(deck, blank(0, 7), 8))).toEqual(["7a 1blank/one-sided", "1a 2b"]);
    const before = changeDeck(deck, blank(1, { beside: "b/e1", after: false }), 8);
    expect(show(before)).toEqual(["8a", "1blank/one-sided 2b"]);
    expect([countCards(before), countCopies(before.entries)]).toEqual([10, 11]);
    // Nothing is left on that page to print, so the blank slot goes too.
    expect(show(changeDeck(before, { type: "remove-copies", entryId: "b/e1", count: 2 }, 8))).toEqual(["8a"]);
    const full = testDeck([{ key: "a", quantity: 8, page: 0 }]);
    expect(changeDeck(full, blank(0, 0), 8)).toEqual(full);
  });

  it("adds a card by name again to the copies already added", () => {
    const card = testDeck([{ key: "added/x", quantity: 1, basic: true }]).cards["added/x"];
    if (!card) throw new Error("No card");
    const once = changeDeck(deck, { type: "add-card", card, quantity: 2 }, 8);
    // Basic lands are left out here, but this one was asked for.
    expect(show(changeDeck(once, { type: "add-card", card, quantity: 1 }, 8))).toEqual(["8a", "2b 3added/x"]);
  });

  it("regroups cards onto sheets of their own that nothing else fills", () => {
    const deck = testDeck([
      { key: "a", quantity: 6 },
      { key: "b", quantity: 10 },
      { key: "d", quantity: 1, twoSided: true },
      { key: "e", quantity: 1, twoSided: true },
    ]);
    const grouped = changeDeck(deck, { type: "regroup", entryIds: ["b/e1", "d/e2"] }, 8);
    expect(show(grouped)).toEqual(["6a", "8b", "2b", "1e", "1d"]);
    expect(paginate(grouped, 8).map((p) => p.ownSheet)).toEqual([false, true, true, false, true]);

    const more = changeDeck(grouped, { type: "set-quantity", entryId: "a/e0", quantity: 12 }, 8);
    expect(show(more)).toEqual(["8a", "8b", "2b", "4a", "1e", "1d"]);
  });

  it("calls grouped pages after their group, unless the person named them", () => {
    const deck = testDeck([{ key: "a", quantity: 9 }, { key: "b", quantity: 10 }, { key: "d", quantity: 1, twoSided: true }]);
    const labels = (d: Deck) => paginate(d, 8).map((p) => p.label);
    const step = (d: Deck, action: DeckAction) => changeDeck(d, action, 8);
    const group = (d: Deck, keys: string[], name: string) =>
      step(d, { type: "regroup", entryIds: d.entries.filter((e) => keys.includes(e.cardKey)).map((e) => e.id), group: name });
    const name = (d: Deck, page: number, to: string) => step(d, { type: "name-page", sides: "one-sided", page, name: to });

    const grouped = group(deck, ["b", "d"], "Lands");
    expect(labels(grouped)).toEqual([null, null, "Lands", "Lands", "Lands"]);
    const named = name(name(grouped, 0, " First "), 2, "Best lands");
    expect(labels(named)).toEqual(["First", null, "Best lands", "Lands", "Lands"]);
    // The same name again is not a change to undo.
    expect(name(named, 2, "Best lands")).toBe(named);

    // Names follow their pages when one before them goes, and when the cards are grouped again.
    expect(labels(step(named, { type: "set-quantity", entryId: "a/e0", quantity: 8 }))).toEqual(["First", "Best lands", "Lands", "Lands"]);
    expect(labels(group(named, ["b", "d"], "Lands"))).toEqual(["First", null, "Best lands", "Lands", "Lands"]);
    expect(labels(name(named, 2, ""))).toEqual(["First", null, "Lands", "Lands", "Lands"]);
    expect(name(name(deck, 0, "x"), 0, "")).toEqual(deck);

    // A page left with only a card from elsewhere loses the group's name.
    const mixed = step(step(grouped, { type: "set-quantity", entryId: "b/1", quantity: 7 }), { type: "move-copies", entryId: "a/e0", count: 1, toPage: 2 });
    expect(show(mixed)[1]).toContain("1a");
    expect(labels(group(mixed, ["b", "d"], "Lands"))[1]).toBeNull();

    expect(labels(step(named, { type: "pack" }))).toEqual([null, null, null, null]);
  });

  it("packs everything onto the fewest pages again", () => {
    const deck = testDeck([
      { key: "a", quantity: 6 },
      { key: "b", quantity: 10 },
      { key: "d", quantity: 1, twoSided: true },
      { key: "e", quantity: 1, twoSided: true },
    ]);
    expect(canPack(deck, 8)).toBe(false);
    const own = customCard("mine", "Mine", { url: "blob:x", width: 1, height: 1 }, null, 3);
    const steps: DeckAction[] = [
      { type: "regroup", entryIds: ["b/e1", "d/e2"] },
      { type: "add-blank", sides: "one-sided", toPage: 0, spot: 0 },
      { type: "move-copies", entryId: "a/e0", count: 2, toPage: 2 },
      { type: "add-custom", card: own, quantity: 2 },
    ];
    const arranged = steps.reduce((next, step) => changeDeck(next, step, 8), deck);
    expect(canPack(arranged, 8)).toBe(true);
    const packed = changeDeck(arranged, { type: "pack" }, 8);
    expect(show(packed)).toEqual(["6a 2b", "8b", `2${own.key}`, "1d 1e"]);
    expect(paginate(packed, 8).some((p) => p.ownSheet)).toBe(false);
    expect(canPack(packed, 8)).toBe(false);
  });

  it("removes several cards at once", () => {
    const three = testDeck([{ key: "a", quantity: 8 }, { key: "b", quantity: 3 }, { key: "c", quantity: 1 }]);
    expect(show(changeDeck(three, { type: "remove-entries", entryIds: ["a/e0", "c/e2"] }, 8))).toEqual(["3b"]);
  });

  it.each([false, true])("never loses, adds or overfills across many random changes (mixed: %s)", { timeout: 30_000 }, (mixed) => {
    let seed = 7;
    const random = (n: number): number => (seed = (seed * 16807) % 2147483647) % n;
    let current = testDeck(
      Array.from({ length: 30 }, (_, i) => ({ key: `c${i}`, quantity: 1 + (i % 4), twoSided: i % 7 === 0 })),
    );
    current = changeDeck(current, { type: "mix-sides", on: mixed }, 8);
    for (let i = 0; i < 2000; i += 1) {
      const entry = current.entries[random(current.entries.length)];
      if (!entry) break;
      const before = countCopies(current.entries);
      let expected = before;
      const roll = random(5);
      if (roll === 0) {
        const quantity = 1 + random(12);
        expected += quantity - entry.quantity;
        current = changeDeck(current, { type: "set-quantity", entryId: entry.id, quantity }, 8);
      } else if (roll === 1) {
        current = changeDeck(current, { type: "unpin", entryId: entry.id }, 8);
      } else if (roll === 2) {
        const pages = paginate(current, 8).filter((p) => p.sides === pageSidesOf(current, cardFor(current, entry)));
        const page = pages[random(pages.length)];
        const spot = random(8);
        const count = 1 + random(entry.quantity);
        const pins = (d: Deck): string[] =>
          paginate(d, 8, { keepEmpty: true })
            .flatMap((p) => p.rows.filter((r) => r.entry.pinnedPage !== null && r.entry.cardKey !== entry.cardKey))
            .map((r) => `${r.card.key} ${r.quantity} ${r.entry.pinnedPage}`)
            .sort();
        const placing = { entryId: entry.id, count, toPage: page?.index ?? 0, spot };
        const placed = placeCopies(current, placing, 8);
        if (placed) {
          const there = paginate(placed.deck, 8, { keepEmpty: true }).find(
            (p) => p.sides === page?.sides && p.index === page.index,
          );
          const landed = there?.slots.slice(placed.slot, placed.slot + count).map((r) => r.card.key);
          expect(landed).toEqual(Array.from({ length: count }, () => entry.cardKey));
          expect(copiesByCard(pins(placed.deck))).toEqual(copiesByCard(pins(current)));
        }
        current = changeDeck(current, { type: "place-copies", ...placing }, 8);
      } else if (roll === 3) {
        const other = current.entries[random(current.entries.length)] ?? entry;
        current = changeDeck(current, { type: "regroup", entryIds: [entry.id, other.id] }, 8);
      } else {
        const action = { type: "move-copies", entryId: entry.id, count: 1 + random(3), toPage: random(14) } as const;
        current = changeDeck(current, action, 8);
      }
      const pages = paginate(current, 8);
      expect(countCopies(current.entries)).toBe(expected);
      expect(pages.reduce((n, p) => n + p.slots.length, 0)).toBe(expected);
      expect(pages.every((p) => p.slots.length > 0 && p.slots.length <= 8)).toBe(true);
      // Plain comparisons, because thousands of separate expectations are slow.
      const strays = pages.flatMap((p) => p.rows.filter((r) => ![null, p.index].includes(r.entry.pinnedPage)));
      expect(strays).toEqual([]);
      const guests = pages.filter((p) => p.ownSheet).flatMap((p) => p.rows.filter((r) => r.entry.pinnedPage === null));
      expect(guests).toEqual([]);
      const packed = changeDeck(current, { type: "pack" }, 8);
      const sorted = (d: Deck) => copiesByCard(d.entries.map((e) => `${e.cardKey} ${e.quantity} -`));
      const sides = pageKinds(current).map((s) => countCopies(current.entries.filter((e) => pageSidesOf(current, cardFor(current, e)) === s)));
      if (paginate(packed, 8).length !== sides.reduce((n, copies) => n + Math.ceil(copies / 8), 0)) throw new Error("Not the fewest pages");
      expect(sorted(packed)).toEqual(sorted(current));
    }
  });
});

describe("history", () => {
  it("undoes, redoes, and drops the redo steps after a new change", () => {
    const two = record(record(startHistory(1), 2), 3);
    expect(undo(two).present).toBe(2);
    expect(redo(undo(two)).present).toBe(3);
    expect(redo(record(undo(two), 9)).present).toBe(9);
    expect(undo(startHistory(1)).present).toBe(1);
  });
});

describe("mixing two-sided cards with the rest", () => {
  const mix = (deck: Deck, on = true): Deck => changeDeck(deck, { type: "mix-sides", on }, 8);
  const deck = testDeck([
    { key: "d", quantity: 2, twoSided: true },
    { key: "a", quantity: 11 },
    { key: "e", quantity: 2, twoSided: true },
  ]);

  it("saves the page, and keeps two-sided cards together so that fewer sheets need a second side", () => {
    expect(show(deck)).toEqual(["8a", "3a", "2d 2e"]);
    const mixed = mix(deck);
    expect(show(mixed)).toEqual(["8a", "2d 3a 2e"]);
    expect(paginate(mixed, 8).map(hasOwnBacks)).toEqual([false, true]);
    expect(mix(mixed)).toBe(mixed);
    expect(mix(mixed, false)).toEqual(deck);
  });

  it("keeps groups, names and cards placed by hand in both directions", () => {
    const grouped = changeDeck(deck, { type: "regroup", entryIds: ["e/e2"], group: "Lands" }, 8);
    const named = changeDeck(grouped, { type: "name-page", sides: "one-sided", page: 1, name: "Rest" }, 8);
    const labelled = (d: Deck) => paginate(d, 8).map((p) => `${p.label}: ${p.rows.map((r) => `${r.quantity}${r.card.key}`).join(" ")}`);
    expect(labelled(named)).toEqual(["null: 8a", "Rest: 3a", "null: 2d", "Lands: 2e"]);
    const mixed = mix(named);
    expect(labelled(mixed)).toEqual(["null: 8a", "Rest: 2d 3a", "Lands: 2e"]);

    const moved = changeDeck(mixed, { type: "move-copies", entryId: "d/e0", count: 1, toPage: 0 }, 8);
    expect(show(moved)).toEqual(["1d 7a", "1d 4a", "2e"]);
    expect(show(mix(moved, false))).toEqual(["8a", "3a", "1d 1d", "2e"]);
  });

  it("groups cards of both kinds onto the same pages", () => {
    const grouped = changeDeck(mix(deck), { type: "regroup", entryIds: ["d/e0", "a/e1"], group: "Lands" }, 8);
    expect(show(grouped)).toEqual(["2e", "8a", "2d 3a"]);
  });

  it("moves custom two-sided cards in with the rest, and leaves a card where it is when it prints on one side", () => {
    const picture = { url: "blob:x", width: 1, height: 1 };
    const own = customCard("mine", "Mine", picture, picture, 3);
    const added = changeDeck(testDeck([{ key: "a", quantity: 11 }]), { type: "add-custom", card: own, quantity: 2 }, 8);
    expect(show(added)).toEqual(["8a", "3a", `2${own.key}`]);
    const mixed = mix(added);
    expect(show(mixed)).toEqual(["8a", `3a 2${own.key}`]);
    const checked = changeDeck(mixed, { type: "check-cards", cardKeys: [own.key], on: true }, 8);
    expect(show(checked)).toEqual(show(mixed));
    expect(paginate(checked, 8).some(hasOwnBacks)).toBe(false);
  });

  it("does not print a back for a blank slot", () => {
    const blank = changeDeck(deck, { type: "add-blank", sides: "two-sided", toPage: 0, spot: 0 }, 8);
    const mixed = mix(changeDeck(blank, { type: "remove-entries", entryIds: ["d/e0", "e/e2"] }, 8));
    expect(paginate(mixed, 8).some(hasOwnBacks)).toBe(false);
  });
});

describe("sheet", () => {
  it("lays out eight true-size cards, centred, with bleeds that meet without overlapping", () => {
    const { slots, bleeds, paper } = layOutSheet(LETTER_SHEET);
    expect(slots).toHaveLength(8);
    expect(slots.every((s) => s.width === 63 && s.height === 88)).toBe(true);
    const [first, second] = bleeds;
    expect((first?.x ?? 0) + (first?.width ?? 0)).toBeCloseTo(second?.x ?? 0);
    const last = slots.at(-1);
    expect(slots[0]?.x).toBeCloseTo(paper.width - (last ? last.x + last.width : 0));
    expect(slots[0]?.y).toBeCloseTo(paper.height - (last ? last.y + last.height : 0));
  });

  it("says when measurements stop working", () => {
    expect(sheetProblems(LETTER_SHEET)).toEqual([]);
    expect(sheetProblems({ ...LETTER_SHEET, gap: 40 })[0]).toMatch(/do not fit/);
    const marks = { ...LETTER_SHEET.marks, inset: 20 };
    expect(sheetProblems({ ...LETTER_SHEET, marks })[0]).toMatch(/runs into a registration mark/);
  });

  it("fits nine true-size cards on portrait paper, with or without a gap", () => {
    for (const touching of [false, true]) {
      const sheet = withLayout({ ...LETTER_SHEET, cutting: "hand" }, { portrait: true, touching });
      const { slots, bleeds, paper } = layOutSheet(sheet);
      expect([paper.width, paper.height, cardsPerPage(sheet)]).toEqual([215.9, 279.4, 9]);
      expect(slots.every((s) => s.width === 63 && s.height === 88)).toBe(true);
      expect(sheetProblems(sheet)).toEqual([]);
      // Printers leave about 3 mm at the edge of the paper empty.
      expect(Math.min(...bleeds.flatMap((b) => [b.x, b.y, paper.height - b.y - b.height]))).toBeGreaterThan(3);
      expect((slots[1]?.x ?? 0) - (slots[0]?.x ?? 0) - 63).toBeCloseTo(touching ? 0 : 1.25);
      expect((slots[3]?.y ?? 0) - (slots[0]?.y ?? 0) - 88).toBeCloseTo(touching ? 0 : 1.25);
    }
  });

  it("keeps the settings of each way of cutting apart", () => {
    const measured = withPaper(STARTING_PAPERS, { sheet: { ...LETTER_SHEET, gap: 2, back: { right: 1, down: 0, clockwiseDegrees: 0 } } });
    const byHand = withCutting(measured, "hand");
    expect(activePaper(byHand).sheet).toEqual({ ...activePaper(measured).sheet, cutting: "hand" });

    const portrait = withSheet(byHand, { ...withLayout(activePaper(byHand).sheet, { portrait: true, touching: true }), outerBleed: 1, labels: false, printBleed: false });
    const cameo = withCutting(portrait, "cameo");
    // The label in the margin and the bleed are the same for both, and the Cameo's sheet is as it was.
    expect(activePaper(cameo).sheet).toEqual({ ...activePaper(measured).sheet, labels: false, printBleed: false });
    expect(activePaper(withCutting(cameo, "hand")).sheet).toEqual(activePaper(portrait).sheet);
    expect(withCutting(cameo, "cameo")).toBe(cameo);
  });

  it("mirrors each row for the back of the sheet", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((slot) => backSlot(slot, 4))).toEqual([3, 2, 1, 0, 7, 6, 5, 4]);
  });
});
