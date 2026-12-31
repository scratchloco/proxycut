import { beforeEach, describe, expect, it } from "vitest";
import { customCard } from "../src/core/customCard";
import { changeDeck, type Deck } from "../src/core/deck";
import { activePaper, addPaper, mergePapers, removePaper, STARTING_PAPERS, withCutting, withPaper } from "../src/core/papers";
import { paginate } from "../src/core/pagination";
import { addPrinted, notPrinted } from "../src/core/printed";
import { ownFaces, readSavedDeck } from "../src/core/savedDeck";
import { cardsPerPage, LETTER_SHEET } from "../src/core/sheet";
import { createLibrary } from "../src/storage/library";
import { keepPicture } from "../src/storage/pictures";
import type { Tables } from "../src/storage/tables";
import { fromArchidekt, memoryTables, testDeck } from "./helpers";

const CAPACITY = cardsPerPage(LETTER_SHEET);
const bytes = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

let tables: Tables;
beforeEach(() => {
  tables = memoryTables();
  let made = 0;
  URL.createObjectURL = () => `blob:test/${(made += 1)}-${Math.random()}`;
});

/** A deck that uses every choice a person can make. */
async function richDeck(): Promise<Deck> {
  const front = { url: await keepPicture(bytes(`front ${Math.random()}`), "image/png"), width: 1, height: 1 };
  const back = { url: await keepPicture(bytes("back"), "image/jpeg"), width: 1, height: 1 };
  const steps: Parameters<typeof changeDeck>[1][] = [
    { type: "add-custom", card: customCard("dragon", "My Dragon", front, back, 3), quantity: 2 },
    { type: "check-cards", cardKeys: ["b"], on: true },
    { type: "bleed-style", cardKeys: ["a"], style: "mirror" },
    { type: "regroup", entryIds: ["a/e0"], group: "Nonbasic lands" },
    { type: "name-page", sides: "one-sided", page: 0, name: "Shiny lands" },
    { type: "card-back", face: { name: "back", previewUrl: back.url, printUrl: back.url, bleed: 0 } },
    { type: "include-basic-lands", include: true },
    { type: "add-blank", sides: "one-sided", toPage: 1, spot: 0 },
    { type: "add-blank", sides: "two-sided", toPage: 0, spot: 0 },
  ];
  const deck = fromArchidekt(testDeck([{ key: "a", quantity: 12, traits: { typeLine: "Land", fullArt: true } }, { key: "b", quantity: 2, twoSided: true }]));
  return steps.reduce((next, step) => changeDeck(next, step, CAPACITY), deck);
}

describe("saved decks", () => {
  it("come back exactly as they were, with the person's own pictures", async () => {
    const deck = await richDeck();
    const { id } = await createLibrary(tables).save(deck);
    const { deck: opened, lostPictures } = await createLibrary(tables).open(id);
    expect(opened).toEqual(deck);
    expect(lostPictures).toBe(0);
    // Nothing that only works in one tab may be written down.
    expect(JSON.stringify(await tables.all("decks"))).not.toContain("blob:");
  });

  it.each([
    ["Archidekt", { site: "archidekt", id: "42" }, { archidektId: "42", copies: { a: 1 } }],
    ["Moxfield", { site: "moxfield", id: "AbC_d-EfGhIjKlMnOpQrSt" }, null],
    ["MTGGoldfish", { site: "mtggoldfish", id: "deck/123" }, null],
  ])("still open if they were saved from a link while several sites worked: %s", async (_, link, source) => {
    const library = createLibrary(tables);
    const { id } = await library.save(fromArchidekt(testDeck([{ key: "a", quantity: 1 }])));
    const [saved] = (await tables.all("decks")) as { deck: object }[];
    await tables.put("decks", id, { ...saved, deck: { ...saved?.deck, source: { ...link, copies: { a: 1 }, leftOut: [] } } });
    const { deck } = await createLibrary(tables).open(id);
    expect(deck.entries).toHaveLength(1);
    expect(deck.source).toEqual(source && { ...source, leftOut: [] });
  });

  it("keep both versions when two tabs change the same deck", async () => {
    const first = createLibrary(tables);
    const second = createLibrary(tables);
    const { id } = await first.save(testDeck([{ key: "a", quantity: 1 }]));
    const { deck } = await second.open(id);
    await second.save({ ...deck, name: "From the second tab" });
    const mine = (await first.open(id)).deck;
    await second.save({ ...deck, name: "Second again" });
    const split = await first.save({ ...mine, name: "From the first tab" });
    expect(split.separateCopy).toBe(true);
    expect((await first.recent()).map((d) => d.name).sort()).toEqual(["From the first tab", "Second again"]);
    // Later saves go to the copy, and opening the other version does not mix them up.
    await first.save({ ...mine, name: "First, later" });
    const other = (await first.open(id)).deck;
    expect(other.id).not.toBe(mine.id);
    await first.save({ ...other, name: "Second, later" });
    expect((await first.recent()).map((d) => d.name).sort()).toEqual(["First, later", "Second, later"]);
  });

  it("do not save again when nothing changed", async () => {
    const library = createLibrary(tables);
    const { id } = await library.save(testDeck([{ key: "a", quantity: 1 }]));
    const { deck } = await library.open(id);
    await library.save(deck);
    expect(await tables.get("decks", id)).toMatchObject({ revision: 1 });
  });

  it("drop pictures only once no deck uses them", async () => {
    const library = createLibrary(tables);
    const { id } = await library.save(await richDeck());
    await library.tidy();
    expect(await tables.keys("pictures")).toHaveLength(2);
    await library.remove(id);
    await library.tidy();
    expect(await tables.keys("pictures")).toEqual([]);
  });

  it("open without a lost picture, and say how many are gone", async () => {
    const deck = await richDeck();
    const { id } = await createLibrary(tables).save(deck);
    const saved = readSavedDeck(await tables.get("decks", id));
    const missing = `picture:${"0".repeat(64)}`;
    const cardBack = saved.deck.cardBack && { ...saved.deck.cardBack, previewUrl: missing, printUrl: missing };
    await tables.put("decks", id, { ...saved, deck: { ...saved.deck, cardBack } });
    const library = createLibrary(tables);
    const opened = await library.open(id);
    expect(opened.lostPictures).toBe(1);
    // Saving it again must not fail.
    await library.save({ ...opened.deck, name: "Renamed" });
  });

  it("list a damaged deck so it can be deleted, without hiding the others", async () => {
    const library = createLibrary(tables);
    await library.save(testDeck([{ key: "a", quantity: 1 }]));
    await tables.put("decks", "broken", { format: 1 });
    expect((await library.recent()).map((d) => d.copies)).toEqual([1, null]);
    await expect(library.open("broken")).rejects.toThrow("The saved data is damaged");
  });
});

it("renames a saved deck without changing anything else in it", async () => {
  const deck = fromArchidekt(await richDeck());
  const { id } = await createLibrary(tables).save(deck);
  await createLibrary(tables).rename(id, "Mine");
  const { deck: opened } = await createLibrary(tables).open(id);
  // The mark keeps a re-sync from bringing back the name on Archidekt.
  expect(opened).toEqual({ ...deck, name: "Mine", named: true });
  await expect(createLibrary(tables).rename("gone", "Mine")).rejects.toThrow("not saved in this browser");
});

it("remembers what was printed, pictures of the person's own included, and marks print lists", async () => {
  const deck = await richDeck();
  const printed = addPrinted(undefined, paginate(deck, CAPACITY), "2026-12-29T12:00:00.000Z", null);
  const { id } = await createLibrary(tables).save({ ...deck, printed, isList: true });
  const library = createLibrary(tables);
  const { deck: opened } = await library.open(id);
  expect(opened).toEqual({ ...deck, printed, isList: true });
  expect(notPrinted(opened, printed).entries).toEqual([]);
  expect((await library.recent())[0]?.isList).toBe(true);
  expect(JSON.stringify(await tables.all("decks"))).not.toContain("blob:");
});

describe("paper presets", () => {
  it("come back, and use the starting value for anything newer than the save", async () => {
    const library = createLibrary(tables);
    const papers = withPaper(STARTING_PAPERS, { notes: "Four passes", sheet: { ...LETTER_SHEET, gap: 2 } });
    await library.savePapers(papers);
    const older = structuredClone(await tables.get("settings", "papers")) as { list: { sheet: Partial<typeof LETTER_SHEET> }[] };
    for (const paper of older.list) {
      delete paper.sheet.labels;
      // Papers from before this was a choice still print what the Cameo needs.
      delete paper.sheet.cutting;
      delete paper.sheet.cutMarkLook;
      delete paper.sheet.touching;
      delete paper.sheet.portraitBack;
    }
    await tables.put("settings", "papers", older);
    expect(await library.papers()).toEqual(papers);
    await library.savePapers(STARTING_PAPERS);
    expect(await tables.keys("settings")).toEqual([]);
  });

  it.each([
    [{ cameoMarks: true, cutMarks: false }, "cameo", "both"],
    [{ cameoMarks: true, cutMarks: true }, "cameo", "both"],
    [{ cameoMarks: false, cutMarks: true }, "hand", "both"],
    [{ cameoMarks: false, cutMarks: false }, "hand", "none"],
  ])("turn the old switches for marks into a way of cutting (%o)", async (switches, cutting, style) => {
    const library = createLibrary(tables);
    await library.savePapers(withPaper(STARTING_PAPERS, { notes: "Mine" }));
    const saved = structuredClone(await tables.get("settings", "papers")) as { list: { sheet: Partial<typeof LETTER_SHEET> }[] };
    for (const paper of saved.list) {
      delete paper.sheet.cutting;
      delete paper.sheet.cutMarkLook;
      Object.assign(paper.sheet, switches);
    }
    await tables.put("settings", "papers", saved);
    const { sheet } = activePaper(await library.papers());
    expect(sheet).toEqual({ ...LETTER_SHEET, cutting, cutMarkLook: { ...LETTER_SHEET.cutMarkLook, style } });
  });

  it("keep the settings for the way of cutting that is not in use", async () => {
    const library = createLibrary(tables);
    const papers = withCutting(withPaper(STARTING_PAPERS, { sheet: { ...LETTER_SHEET, gap: 2 } }), "hand");
    await library.savePapers(papers);
    expect(await library.papers()).toEqual(papers);
  });

  it("move the old starting distance of the cut marks to the new one, and keep it when it is picked again", async () => {
    const library = createLibrary(tables);
    const look = LETTER_SHEET.cutMarkLook;
    const withDistance = (distance: typeof look.distance) =>
      withPaper(STARTING_PAPERS, { sheet: { ...LETTER_SHEET, cutMarkLook: { ...look, color: "gray", distance } } });
    const savedAs = async (distance: string) => {
      await library.savePapers(withCutting(withDistance("5mm"), "hand"));
      const saved = JSON.stringify(await tables.get("settings", "papers")).replaceAll('"5mm"', JSON.stringify(distance));
      await tables.put("settings", "papers", JSON.parse(saved));
      return library.papers();
    };
    // The way of cutting that is not in use moves too.
    expect(await savedAs("auto")).toEqual(withCutting(withDistance("3mm"), "hand"));
    expect(await savedAs("edge")).toEqual(withCutting(withDistance("edge"), "hand"));
    expect(await savedAs("1mm")).toEqual(withCutting(withDistance("1mm"), "hand"));
  });

  it("do not accept a kind of cut mark that does not exist", async () => {
    const library = createLibrary(tables);
    await library.savePapers(withPaper(STARTING_PAPERS, { notes: "Mine" }));
    const saved = structuredClone(await tables.get("settings", "papers")) as { list: { sheet: { cutMarkLook: { style: string } } }[] };
    for (const paper of saved.list) paper.sheet.cutMarkLook.style = "toString";
    await tables.put("settings", "papers", saved);
    await expect(library.papers()).rejects.toThrow(/cut marks/);
  });

  it("keep measurements that were saved before there were presets", async () => {
    const library = createLibrary(tables);
    await tables.put("settings", "sheet", { ...LETTER_SHEET, gap: 2 });
    const papers = await library.papers();
    expect(activePaper(papers).sheet.gap).toBe(2);
    await library.savePapers(papers);
    expect(await tables.keys("settings")).toEqual(["papers"]);
  });

  it("change only the one in use, and never run out", () => {
    const copied = withPaper(addPaper(STARTING_PAPERS, "new"), { name: "Thin" });
    expect(copied.list.map((p) => p.name)).toEqual(["Gloss photo paper", "Matte paper, laminated", "Thin"]);
    const one = removePaper(removePaper(copied));
    expect(one.list).toHaveLength(1);
    expect(removePaper(one)).toBe(one);
  });

  it("from a backup are added, without changing the ones here", () => {
    const mine = withPaper(STARTING_PAPERS, { notes: "Mine" });
    const theirs = addPaper(withPaper(STARTING_PAPERS, { notes: "Theirs" }), "new");
    expect(mergePapers(STARTING_PAPERS, theirs)).toBe(theirs);
    expect(mergePapers(mine, theirs).list.map((p) => [p.id, p.notes])).toEqual([["gloss", "Mine"], ["matte", ""], ["new", "Theirs"]]);
  });
});

describe("backup file", () => {
  it("moves every deck, picture and measurement to another browser", async () => {
    const deck = await richDeck();
    const here = createLibrary(tables);
    const { id } = await here.save(deck);
    const papers = withPaper(STARTING_PAPERS, { notes: "Four passes" });
    const file = await here.backup(papers);

    const otherTables = memoryTables();
    const there = createLibrary(otherTables);
    expect(await there.restore(file)).toEqual({ added: 1, alreadyHere: 0, papers });
    expect(await otherTables.get("decks", id)).toEqual(await tables.get("decks", id));
    expect((await otherTables.keys("pictures")).sort()).toEqual((await tables.keys("pictures")).sort());
    expect(await there.restore(file)).toMatchObject({ added: 0, alreadyHere: 1 });
  });

  it("reads the first backups, which held one set of measurements", async () => {
    const old = { kind: "proxymoxy-backup", format: 1, createdAt: new Date().toISOString(), sheet: { ...LETTER_SHEET, gap: 2 }, decks: [], pictures: {} };
    const { papers } = await createLibrary(tables).restore(JSON.stringify(old));
    expect(papers && activePaper(papers).sheet.gap).toBe(2);
  });

  it("never replaces a deck that changed since", async () => {
    const library = createLibrary(tables);
    const deck = testDeck([{ key: "a", quantity: 1 }]);
    await library.save(deck);
    const file = await library.backup(null);
    await library.save({ ...deck, name: "Newer" });
    await library.restore(file);
    expect((await library.recent()).map((d) => d.name).sort()).toEqual(["Newer", "Test deck"]);
  });

  it("refuses files that are damaged, newer or not a backup, and changes nothing", async () => {
    const library = createLibrary(tables);
    await library.save(await richDeck());
    const file = await library.backup(null);
    const target = memoryTables();
    const restore = (json: string) => createLibrary(target).restore(json);
    await expect(restore("not json")).rejects.toThrow("not a ProxyCut backup");
    await expect(restore(JSON.stringify({ ...JSON.parse(file), format: 2 }))).rejects.toThrow("newer version");
    await expect(restore(file.replaceAll("https://cards.scryfall.io", "https://example.com"))).rejects.toThrow("damaged");
    await expect(restore(file.replace(/"data":"..../, '"data":"AAAA'))).rejects.toThrow("damaged");
    await expect(restore(file.replace(/"quantity":\d+/, '"quantity":-1'))).rejects.toThrow("damaged");
    expect([await target.keys("decks"), await target.keys("pictures")]).toEqual([[], []]);
  });

  it("holds only pictures the decks use", async () => {
    const library = createLibrary(tables);
    const deck = await richDeck();
    await library.save(deck);
    const backup = JSON.parse(await library.backup(null)) as { pictures: object };
    expect(Object.keys(backup.pictures)).toHaveLength(new Set(ownFaces(deck).map((f) => f.printUrl)).size);
  });
});
