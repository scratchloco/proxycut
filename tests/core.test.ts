import { describe, expect, it } from "vitest";
import { changeDeck, countCopies, printedEntries, roomOnPage, type Deck } from "../src/core/deck";
import { record, redo, startHistory, undo } from "../src/core/history";
import { paginate } from "../src/core/pagination";
import { backSlot, layOutSheet, LETTER_SHEET, sheetProblems } from "../src/core/sheet";
import { testDeck } from "./helpers";

const show = (deck: Deck, capacity = 8): string[] =>
  paginate(deck, capacity).map((p) => p.rows.map((r) => `${r.quantity}${r.card.key}`).join(" "));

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

  it("removes several cards at once", () => {
    const three = testDeck([{ key: "a", quantity: 8 }, { key: "b", quantity: 3 }, { key: "c", quantity: 1 }]);
    expect(show(changeDeck(three, { type: "remove-entries", entryIds: ["a/e0", "c/e2"] }, 8))).toEqual(["3b"]);
  });

  it("never loses, adds or overfills across many random changes", () => {
    let seed = 7;
    const random = (n: number): number => (seed = (seed * 16807) % 2147483647) % n;
    let current = testDeck(
      Array.from({ length: 30 }, (_, i) => ({ key: `c${i}`, quantity: 1 + (i % 4), twoSided: i % 7 === 0 })),
    );
    for (let i = 0; i < 2000; i += 1) {
      const entry = current.entries[random(current.entries.length)];
      if (!entry) break;
      const before = countCopies(current.entries);
      let expected = before;
      const roll = random(4);
      if (roll === 0) {
        const quantity = 1 + random(12);
        expected += quantity - entry.quantity;
        current = changeDeck(current, { type: "set-quantity", entryId: entry.id, quantity }, 8);
      } else if (roll === 1) {
        current = changeDeck(current, { type: "unpin", entryId: entry.id }, 8);
      } else if (roll === 2) {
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
      for (const { entry: placed } of pages.flatMap((p) => p.rows)) {
        if (placed.pinnedPage === null) continue;
        const homes = pages.filter((p) => p.rows.some((r) => r.entry.id === placed.id));
        expect(homes.map((p) => p.index)).toEqual([placed.pinnedPage]);
      }
      const guests = pages.filter((p) => p.ownSheet).flatMap((p) => p.rows.filter((r) => r.entry.pinnedPage === null));
      expect(guests).toEqual([]);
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

  it("mirrors each row for the back of the sheet", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((slot) => backSlot(slot, 4))).toEqual([3, 2, 1, 0, 7, 6, 5, 4]);
  });
});
