import { expect, it } from "vitest";
import { cardGroups, withoutTraits, withTraits } from "../src/core/cardGroups";
import { changeDeck } from "../src/core/deck";
import { paginate } from "../src/core/pagination";
import { matchVersion } from "../src/import/scryfall";
import { scryfallCard, testDeck } from "./helpers";

const is = (typeLine: string, fullArt = false) => ({ traits: { typeLine, fullArt } });

const deck = testDeck([
  { key: "gate", quantity: 5, ...is("Land — Gate") },
  { key: "arbor", quantity: 1, ...is("Land Creature — Forest Dryad", true) },
  { key: "golem", quantity: 2, ...is("Artifact Creature — Golem"), border: "borderless" },
  { key: "ring", quantity: 1, ...is("Artifact") },
  { key: "pathway", quantity: 4, twoSided: true, ...is("Land") },
  { key: "forest", quantity: 9, basic: true, ...is("Basic Land — Forest", true) },
  { key: "soldier", quantity: 1, ...is("Token Creature — Soldier") },
  { key: "old", quantity: 1 },
]);
const summary = (from = deck): Record<string, string> => {
  const { types, art } = cardGroups(from, 8);
  return Object.fromEntries(
    [...types, ...art].map((g) => [g.name, `${g.entries.map((e) => e.cardKey).join(" ")}, ${g.copies} on ${g.pages}`]),
  );
};

it("gives each card one type, and finds art of a kind across types", () => {
  expect(summary()).toEqual({
    "Tokens and extras": "soldier, 1 on 1",
    "Nonbasic lands": "gate arbor pathway, 10 on 2",
    Creatures: "golem, 2 on 1",
    Artifacts: "ring, 1 on 1",
    "Full art": "arbor, 1 on 1",
    Borderless: "golem, 2 on 1",
  });
});

it("offers basic lands only when they print", () => {
  const all = summary({ ...deck, includeBasicLands: true });
  expect(all["Basic lands"]).toBe("forest, 9 on 2");
  expect(all["Full art"]).toBe("arbor forest, 10 on 2");
});

it("fills as many pages as it said, and does the same when repeated", () => {
  const lands = () => cardGroups(current, 8).types.find((g) => g.name === "Nonbasic lands");
  let current = deck;
  for (let times = 0; times < 2; times += 1) {
    const group = lands();
    if (!group) throw new Error("No lands");
    current = changeDeck(current, { type: "regroup", entryIds: group.entries.map((e) => e.id) }, 8);
    const own = paginate(current, 8).filter((p) => p.ownSheet);
    expect(own).toHaveLength(group.pages);
    expect(own.map((p) => p.rows.map((r) => r.card.key))).toEqual([["gate", "arbor"], ["pathway"]]);
  }
});

it("fills in types that an older deck does not have, and nothing else", () => {
  expect(withoutTraits(deck)).toEqual(["old"]);
  const filled = withTraits(deck, new Map([["old", { typeLine: "Instant", fullArt: false }], ["ring", { typeLine: "Land", fullArt: true }]]));
  expect(withoutTraits(filled)).toEqual([]);
  expect(summary(filled)).toEqual({ ...summary(), Instants: "old, 1 on 1" });
});

it("goes by the front of a card with two faces", () => {
  const card = scryfallCard("Bala Ged Recovery // Bala Ged Sanctuary", "znr", "180", { type_line: "Sorcery // Land", full_art: true });
  const version = matchVersion({ name: card.name, setCode: "znr", collectorNumber: "180" }, [card]);
  expect("printing" in version && version.printing.traits).toEqual({ typeLine: "Sorcery", fullArt: true });
});
