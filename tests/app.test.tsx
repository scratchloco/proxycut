import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { activePaper, addPaper, STARTING_PAPERS, withSheet } from "../src/core/papers";
import { LETTER_SHEET } from "../src/core/sheet";
import { createLibrary } from "../src/storage/library";
import type { Tables } from "../src/storage/tables";
import { App } from "../src/ui/App";
import { saveCuttingAnswer } from "../src/ui/cuttingAnswer";
import { saveView } from "../src/ui/view";
import { zoomToFill } from "../src/ui/CanvasDock";
import { savedTheme } from "../src/ui/theme";
import { chooseInMenu, memoryTables, scryfallCard, testDeck, twoFacedCard } from "./helpers";

const CARDS = [
  ...Array.from({ length: 9 }, (_, i) => scryfallCard(`Card ${i + 1}`, "tst", String(i + 1))),
  twoFacedCard("Day // Night", "tst", "20"),
  scryfallCard("Forest", "tst", "30", { type_line: "Basic Land — Forest" }),
];
const LIST = [...CARDS.map((c) => `1 ${c.name} (tst) ${c.collector_number}`), "1 Nobody (tst) 99"].join("\n");

const LINK_FIELD = "Archidekt deck link";

let tables: Tables;
beforeEach(() => {
  tables = memoryTables();
  // The question for new people has its own tests, in cuttingQuestion.test.tsx.
  saveCuttingAnswer("answered");
  // The Simple view, where new people start, has its own tests in view.test.tsx.
  saveView("advanced");
  history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: CARDS })));
  // jsdom has no scrolling or modal dialogs. Real browsers are checked separately.
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementFromPoint");
});

async function loadDeck() {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.click(screen.getByLabelText("Archidekt link or decklist"));
  await user.paste(LIST);
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  await screen.findByRole("heading", { name: "Cards by page" });
  return user;
}

const names = (nodes: HTMLElement[]): (string | null)[] => nodes.map((n) => n.getAttribute("aria-label") ?? n.textContent);

function existing<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("It is not on the page");
  return value;
}

/** Opens a topic in Settings, from the list or from another topic. */
async function openTopic(user: ReturnType<typeof userEvent.setup>, topic: string): Promise<void> {
  const settings = within(screen.getByRole("dialog", { name: "Settings" }));
  const back = settings.queryByRole("button", { name: "Back to Settings" });
  if (back) await user.click(back);
  await user.click(settings.getByRole("button", { name: new RegExp(`^${topic}`) }));
}

/** A card's name in the list, which selects it. */
const inList = (name: string): HTMLElement =>
  within(screen.getByRole("region", { name: "Cards by page" })).getByRole("button", { name });

/** The cards on each page, read once from the list and once from the previews. */
function bothViews() {
  const list = within(screen.getByRole("region", { name: "Cards by page" }))
    .getAllByRole("region")
    .map((page) =>
      within(page)
        .getAllByRole("listitem")
        .map((item) => item.querySelector(".card-name")?.textContent),
    );
  const previews = screen
    .getAllByRole("group", { name: /^Cards on page \d+$/ })
    .map((page) => names(within(page).getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed"))));
  return { list, previews };
}

it("shows the same cards on the same pages in the list and the previews", async () => {
  const user = await loadDeck();
  const first = bothViews();
  expect(first.list).toHaveLength(3);
  expect(first.previews).toEqual(first.list);
  expect(first.list[2]).toEqual(["Day // Night"]);

  await user.click(screen.getByRole("button", { name: "Remove Card 3 from page 1" }));
  const second = bothViews();
  expect(second.previews).toEqual(second.list);
  expect(second.list.flat()).not.toContain("Card 3");

  await user.keyboard("{Control>}z{/Control}");
  expect(bothViews()).toEqual(first);
  await user.click(screen.getByRole("button", { name: "Redo" }));
  expect(bothViews()).toEqual(second);
});

it("keeps the full name of a card at hand when the list shortens it", async () => {
  await loadDeck();
  expect(screen.getByText("Day // Night", { selector: ".card-name" }).title).toBe("Day // Night");
});

it("moves a card to another page and keeps focus on it", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Move Card 1 to another page" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Page 2" }));
  const { list, previews } = bothViews();
  expect(list[1]).toContain("Card 1");
  expect(previews).toEqual(list);
  expect(document.activeElement?.textContent).toContain("Card 1");
});

it("drops a dragged card where it is let go, on its own page or another, and undoes it", async () => {
  const user = await loadDeck();
  const row = (name: string): HTMLElement => {
    const found = screen.getByText(name, { selector: ".card-name" }).closest<HTMLElement>(".card-row");
    if (!found) throw new Error(`No row for ${name}`);
    return found;
  };
  const drag = async (from: string, to: string): Promise<void> => {
    const target = row(to);
    // jsdom has no layout, so it cannot tell what is under the pointer.
    Object.defineProperty(document, "elementFromPoint", { value: () => target, configurable: true });
    await user.pointer([
      { keys: "[MouseLeft>]", target: row(from), coords: { clientX: 0, clientY: 0 } },
      { target, coords: { clientX: 0, clientY: 40 } },
      { keys: "[/MouseLeft]", target, coords: { clientX: 0, clientY: 40 } },
    ]);
  };
  const before = bothViews();
  await drag("Card 1", "Card 3");
  expect(bothViews().list[0]?.slice(0, 4)).toEqual(["Card 2", "Card 3", "Card 1", "Card 4"]);
  expect(bothViews().previews).toEqual(bothViews().list);
  await user.keyboard("{Control>}z{/Control}");
  expect(bothViews()).toEqual(before);

  await drag("Card 9", "Card 2");
  expect(bothViews().list[0]?.slice(0, 3)).toEqual(["Card 1", "Card 9", "Card 2"]);
  expect(bothViews().list[1]?.[0]).toBe("Card 8");

  await drag("Card 1", "Day // Night");
  expect(screen.getAllByText("Page 3 is only for double-faced cards")).toHaveLength(2);
  expect(bothViews().list[0]?.[0]).toBe("Card 1");
});

it("moves a card to a chosen spot without dragging", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Move Card 1 to another page" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.selectOptions(dialog.getByLabelText("Spot on the page"), "4");
  await user.click(dialog.getByRole("button", { name: "Page 1 (this page)" }));
  expect(bothViews().list[0]?.[3]).toBe("Card 1");
});

it("adds copies, and basic lands only when asked", async () => {
  const user = await loadDeck();
  expect(bothViews().list.flat()).not.toContain("Forest");
  await user.click(screen.getByRole("button", { name: "Manage" }));
  await user.click(screen.getByRole("checkbox", { name: "Show basic lands (1)" }));
  expect(bothViews().list.flat()).toContain("Forest");
  await user.click(screen.getByRole("button", { name: "Card 1, 1 copy" }));
  await user.keyboard("{ArrowDown}{Enter}");
  expect(screen.getByRole("button", { name: "Card 1, 1 copy" })).toBeTruthy();
  await user.keyboard("{ArrowUp}{Enter}{Enter}");
  // The menu stays open to add several.
  expect(bothViews().previews[0]?.slice(0, 4)).toEqual(["Card 1", "Card 1", "Card 1", "Card 2"]);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Card 1, 3 copies" }));
});

it("selects cards in either view, then regroups, undoes and removes them", async () => {
  const user = await loadDeck();
  const before = bothViews();
  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  await user.click(screen.getByRole("checkbox", { name: "Card 2" }));
  await user.click(within(screen.getByRole("group", { name: "Cards on page 1" })).getByRole("button", { name: "Card 4" }));
  expect(screen.getByText("2 selected", { selector: "strong" })).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Card 4" }).checked).toBe(true);

  await user.click(screen.getByRole("button", { name: "More" }));
  await user.click(screen.getByRole("button", { name: "Regroup into their own sheet" }));
  const after = bothViews();
  expect(after.previews).toEqual(after.list);
  expect(after.list).toContainEqual(["Card 2", "Card 4"]);
  expect(document.activeElement?.textContent).toContain("Card 2");
  expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();

  await user.keyboard("{Control>}z{/Control}");
  expect(bothViews()).toEqual(before);
  await user.click(screen.getByRole("checkbox", { name: "Card 2" }));
  await user.click(screen.getByRole("checkbox", { name: "Card 4" }));
  await user.keyboard("{Delete}");
  expect(bothViews().list.flat()).not.toContain("Card 4");
  expect(bothViews().list.flat()).toContain("Card 3");
});

it("adds a custom card to the list and the pages, marked with an icon", async () => {
  // jsdom cannot decode images.
  vi.stubGlobal("Image", class {
    src = "";
    naturalWidth = 745;
    naturalHeight = 1040;
    decode = () => (this.src ? Promise.resolve() : Promise.reject(new Error("no source")));
  });
  URL.createObjectURL = () => "blob:custom";
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Add card" }));
  await user.click(screen.getByRole("menuitem", { name: "Custom card" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText("Name"), "Early");
  await user.click(dialog.getByRole("button", { name: "Add card" }));
  expect(dialog.getByText("Choose a front image first.")).toBeTruthy();
  await user.clear(dialog.getByLabelText("Name"));

  await user.upload(dialog.getByLabelText("Front image"), new File(["x"], "My Dragon.png", { type: "image/png" }));
  await dialog.findByRole("img", { name: "Front, as cut" });
  expect(dialog.getByLabelText<HTMLInputElement>("Name").value).toBe("My Dragon");
  await user.click(dialog.getByRole("button", { name: "Add card" }));

  const { list, previews } = bothViews();
  expect(list[1]).toContain("My Dragon");
  expect(previews).toEqual(list);
  const row = inList("My Dragon").closest("li");
  expect(row && within(row).getByRole("img", { name: "Custom card" })).toBeTruthy();
  expect(document.activeElement).toBe(row);
});

it("only offers a refresh for decks that came from a link", async () => {
  await loadDeck();
  expect(screen.queryByRole("button", { name: "Re-sync from Archidekt" })).toBeNull();
});

it("shows what changed on Archidekt before changing the deck", async () => {
  const deckRow = (n: number, quantity = 1) => ({
    quantity,
    categories: [],
    card: { uid: `tst-${n}`, collectorNumber: String(n), edition: { editioncode: "tst" }, oracleCard: { name: `Card ${n}` } },
  });
  const archidekt = { ok: true, cards: [deckRow(1), deckRow(2), deckRow(3)] };
  vi.stubGlobal("fetch", (url: string) => {
    if (!url.startsWith("/api/")) return Promise.resolve(Response.json({ data: CARDS }));
    if (!archidekt.ok) return Promise.resolve(Response.json({ error: "Archidekt did not answer." }, { status: 502 }));
    return Promise.resolve(Response.json({ name: "Linked deck", categories: [], cards: archidekt.cards }));
  });
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.type(screen.getByLabelText("Archidekt link or decklist"), "archidekt.com/decks/1");
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  const refresh = await screen.findByRole("button", { name: "Re-sync from Archidekt" });
  await user.click(refresh);
  await screen.findByText("Up to date");

  archidekt.cards = [deckRow(1, 2), deckRow(3), deckRow(5)];
  await user.click(refresh);
  const dialog = within(await screen.findByRole("dialog"));
  expect(bothViews().list).toEqual([["Card 1", "Card 2", "Card 3"]]);
  await user.click(dialog.getByRole("checkbox", { name: /Remove Card 2/ }));
  await user.click(dialog.getByRole("button", { name: "Apply 2 changes" }));
  expect(bothViews().previews).toEqual([["Card 1", "Card 2", "Card 3", "Card 1", "Card 5"]]);
  await user.click(refresh);
  await screen.findByText("Up to date");

  archidekt.ok = false;
  await user.click(refresh);
  await screen.findByText(/Your deck was not changed. Archidekt did not answer/);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(bothViews().list).toEqual([["Card 1", "Card 2", "Card 3"]]);
});

it("leaves a slot empty and says why when a version is missing", async () => {
  await loadDeck();
  expect(screen.getByText(/Needs a version. Scryfall has no card TST 99/)).toBeTruthy();
});

it("warns when a measurement does not work, and can reset it", async () => {
  const user = await loadDeck();
  await chooseInMenu(user, "Settings");
  await openTopic(user, "Sheet measurements");
  const gap = screen.getByLabelText("Gap between cards");
  await user.clear(gap);
  await user.type(gap, "30{Enter}");
  expect(screen.getByText(/do not fit on the paper/)).toBeTruthy();
  // The list says which topics to look at.
  await user.click(screen.getByRole("button", { name: "Back to Settings" }));
  expect(screen.getAllByRole("button", { name: /Needs fixing$/ }).map((b) => b.dataset["topic"])).toEqual(["format", "measurements"]);
  await openTopic(user, "Sheet measurements");
  expect(screen.getByText(/do not fit on the paper/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Reset measurements" }));
  expect(screen.queryByText(/do not fit on the paper/)).toBeNull();
});

it("offers the printer setup before any deck is loaded", async () => {
  render(<App library={createLibrary(tables)} />);
  await screen.findByRole("heading", { level: 1 });
  const user = userEvent.setup();
  await chooseInMenu(user, "Settings");
  expect(screen.queryByRole("button", { name: /^Card back/ })).toBeNull();
  await openTopic(user, "Test sheet and cut files");
  expect(screen.getByText(/255.75 mm wide and 177.25 mm high/)).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Cut file/ })).toHaveLength(2);

  // Only the Cameo uses a cut file.
  await openTopic(user, "Print format");
  await user.click(screen.getByRole("radio", { name: "Hand cut" }));
  await openTopic(user, "Test sheet");
  expect(screen.getByRole("heading", { name: "Test sheet" })).toBeTruthy();
  expect(screen.queryAllByRole("button", { name: /^Cut file/ })).toHaveLength(0);
  expect(screen.queryByText(/Silhouette Studio/)).toBeNull();
});

it("keeps only what has no other home in Settings, and deck actions on the main screen", async () => {
  const user = await loadDeck();
  expect(screen.queryByText("Sheet measurements")).toBeNull();
  expect(screen.getByText("1 basic land hidden")).toBeTruthy();
  await chooseInMenu(user, "Settings");
  const dialog = screen.getByRole("dialog", { name: "Settings" });
  const settings = within(dialog);
  const noProblems = async (): Promise<void> =>
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  expect(settings.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "Print format Silhouette Cameo",
    "Sheet measurements ",
    "Test sheet and cut files ",
    "Card back for this deck Off",
    "Upscaler Smooth art",
    "Theme Same as this device",
    "Backup ",
  ]);
  await noProblems();
  // The pages, the print window and the list already have the other switches.
  const checkboxes: string[] = [];
  for (const [topic, label] of [
    ["Print format", "Square size"],
    ["Sheet measurements", "Gap between cards"],
    ["Test sheet and cut files", null],
    ["Card back for this deck", "Card back image (optional)"],
    ["Theme", "Theme"],
    ["Backup", "Restore a backup file"],
  ] as const) {
    await openTopic(user, topic);
    expect(names(settings.getAllByRole("heading"))).toEqual([topic]);
    if (label) expect(settings.getByLabelText(label)).toBeTruthy();
    checkboxes.push(...settings.queryAllByRole("checkbox").map((box) => (box as HTMLInputElement).labels?.[0]?.textContent ?? ""));
    await noProblems();
  }
  expect(checkboxes).toEqual([
    "Print bleed around the cards",
    "Print the deck name and page number in the margin",
    "Mix two-sided cards with the rest",
  ]);
  await openTopic(user, "Print format");
  await user.click(settings.getByRole("checkbox", { name: /^Print the deck name/ }));
  // The page behind an open dialog is silent to screen readers.
  expect(settings.getByText(/^Sheet labels o/).getAttribute("role")).toBe("status");
  dialog.dispatchEvent(new Event("close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("moves focus into a settings topic and back to where it was in the list", async () => {
  const user = await loadDeck();
  await chooseInMenu(user, "Settings");
  const settings = within(screen.getByRole("dialog", { name: "Settings" }));
  const row = () => settings.getByRole("button", { name: /^Sheet measurements/ });
  row().focus();
  await user.keyboard("{Enter}");
  expect(document.activeElement).toBe(settings.getByRole("heading", { name: "Sheet measurements" }));
  expect(settings.queryByRole("button", { name: /^Theme/ })).toBeNull();

  // A measurement that was typed but not confirmed is kept.
  const gap = settings.getByLabelText("Gap between cards");
  await user.clear(gap);
  await user.type(gap, "2");
  await user.click(settings.getByRole("button", { name: "Back to Settings" }));
  expect(document.activeElement).toBe(row());
  expect(settings.getByRole("heading", { name: "Settings" })).toBeTruthy();
  await user.click(row());
  expect(settings.getByLabelText<HTMLInputElement>("Gap between cards").value).toBe("2");
});

it("opens Print format directly from the print window, and the list from the menu", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  await user.click(screen.getByRole("button", { name: "Change print format in settings" }));
  const settings = within(screen.getByRole("dialog", { name: "Settings" }));
  expect(document.activeElement).toBe(settings.getByRole("heading", { name: "Print format" }));
  await user.click(settings.getByRole("button", { name: "Back to Settings" }));
  expect(document.activeElement).toBe(settings.getByRole("button", { name: /^Print format/ }));
  await user.click(settings.getByRole("button", { name: "Close Settings" }));
  screen.getByRole("dialog", { name: "Print this deck" }).dispatchEvent(new Event("close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await chooseInMenu(user, "Settings");
  expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
});

it("brings the hidden cards line back after it was dismissed", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByText("1 basic land hidden")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Add card" }));
  await user.click(screen.getByRole("menuitem", { name: "Hidden cards" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Manage" }));
  await user.click(screen.getByRole("checkbox", { name: "Show basic lands (1)" }));
  expect(bothViews().list.flat()).toContain("Forest");
});

it("renames the open deck with Save, and changes nothing with Cancel", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Pasted decklist, switch decks" }));
  await user.click(screen.getByRole("button", { name: "Rename Pasted decklist" }));
  expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  await user.type(screen.getByLabelText("Deck name"), "Wrong");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename Pasted decklist" }));
  expect(screen.getByRole("button", { name: "Pasted decklist, switch decks" })).toBeTruthy();

  await user.keyboard("{Enter}");
  await user.clear(screen.getByLabelText("Deck name"));
  await user.type(screen.getByLabelText("Deck name"), "Dragons");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("button", { name: "Dragons, switch decks" })).toBeTruthy();
  // One rename is one step to undo.
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByRole("button", { name: "Pasted decklist, switch decks" })).toBeTruthy();
});

it("keeps a new deck name however the deck menu closes", async () => {
  const user = await loadDeck();
  const rename = async (from: string, to: string): Promise<void> => {
    await user.click(screen.getByRole("button", { name: `${from}, switch decks` }));
    expect(screen.queryByLabelText("Deck name")).toBeNull();
    await user.click(screen.getByRole("button", { name: `Rename ${from}` }));
    expect(document.activeElement).toBe(screen.getByLabelText("Deck name"));
    await user.clear(screen.getByLabelText("Deck name"));
    await user.type(screen.getByLabelText("Deck name"), to);
  };
  await rename("Pasted decklist", "One{Enter}");
  expect(screen.queryByLabelText("Deck name")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename One" }));
  await user.keyboard("{Escape}");
  await rename("One", "Two");
  await user.click(screen.getByRole("main"));
  expect(screen.queryByLabelText("Deck name")).toBeNull();
  await rename("Two", "Three{Escape}");
  await rename("Three", "Four");
  screen.getByRole("button", { name: "Undo" }).focus();
  expect(await screen.findByRole("button", { name: "Four, switch decks" })).toBeTruthy();
  await waitFor(() => expect(screen.queryByLabelText("Deck name")).toBeNull());
});

it("shows the upscale icons on the pages only when asked, and always in the list", async () => {
  const user = await loadDeck();
  const marks = (where: string) => document.querySelectorAll(`${where} .upscale-mark`).length;
  const toggle = within(screen.getByRole("group", { name: "Page view" })).getByRole("button", { name: "Upscale icons" });
  const inTheList = marks(".card-list");
  expect(inTheList).toBeGreaterThan(0);
  expect([marks(".pages"), toggle.getAttribute("aria-pressed")]).toEqual([0, "false"]);
  await user.click(toggle);
  expect(marks(".pages")).toBeGreaterThan(0);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await user.click(toggle);
  expect([marks(".pages"), marks(".card-list")]).toEqual([0, inTheList]);
});

it("names the art, set, upscale status and quantity of a card on hover", async () => {
  const user = await loadDeck();
  const tips = () => [...document.querySelectorAll(".tooltip")].map((tip) => tip.textContent);
  const row = existing(document.querySelectorAll<HTMLElement>(".card-row")[0]);
  await user.hover(existing(row.querySelectorAll("button.thumbnail")[0]));
  expect(tips()).toEqual(["Change art"]);
  await user.hover(within(row).getByRole("link", { name: /on Scryfall/ }));
  expect(tips()).toEqual(["View on Scryfall"]);
  await user.hover(within(row).getByRole("button", { name: /^Not upscaled, compare art/ }));
  expect(tips()).toEqual(["Not upscaled"]);

  const onThePage = within(screen.getByRole("group", { name: "Cards on page 1" })).getAllByRole("button", { name: /^Quantity of/ })[0];
  for (const quantity of [within(row).getByRole("button", { name: /cop(y|ies)$/ }), existing(onThePage)]) {
    await user.hover(quantity);
    expect(tips()).toEqual(["Change quantity"]);
    // The open menu takes the place of the label.
    await user.click(quantity);
    expect(tips()).toEqual([]);
    await user.keyboard("{Escape}");
    await user.unhover(quantity);
  }
});

it("opens decks, printing and settings from the menu, and names the icons", async () => {
  const user = await loadDeck();
  expect(screen.queryByRole("dialog")).toBeNull();
  const menu = within(screen.getByRole("banner"));
  expect(menu.getByText(/^11 cards/).textContent).toBe("11 cards · 3 pages");

  await user.hover(menu.getByRole("button", { name: "Menu" }));
  expect(menu.getByText("Menu").className).toBe("tooltip");
  await user.keyboard("{Escape}");
  expect(menu.queryByText("Menu")).toBeNull();

  await user.click(menu.getByRole("button", { name: "Pasted decklist, switch decks" }));
  await user.click(screen.getByRole("button", { name: "Open new deck" }));
  await user.click(screen.getByRole("button", { name: "Paste a decklist instead" }));
  expect(within(screen.getByRole("dialog", { name: "Decks" })).getByLabelText("Archidekt link or decklist")).toBeTruthy();
  screen.getByRole("dialog").dispatchEvent(new Event("close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.click(menu.getByRole("button", { name: "Print / Export PDF" }));
  await user.click(screen.getByRole("button", { name: "Change print format in settings" }));
  screen.getByRole("dialog", { name: "Settings" }).dispatchEvent(new Event("close"));
  await screen.findByRole("dialog", { name: "Print this deck" });
});

it("explains a failed load and puts focus back in the box", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  expect((await screen.findByText(/Paste an Archidekt deck link/)).getAttribute("role")).toBe("alert");
  expect(document.activeElement).toBe(screen.getByLabelText("Archidekt link or decklist"));
});

it("has no accessibility problems axe can find", async () => {
  await loadDeck();
  // Colour contrast needs a real browser, so it is checked there.
  const { violations } = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});

it("prints a double-faced card on one side, and changes the bleed of a selection", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  expect(screen.getByRole("button", { name: "Two-sided sheets (PDF, 1 sheet)" })).toBeTruthy();
  await user.click(inList("Day // Night"));
  await user.click(screen.getByRole("button", { name: "More" }));
  await user.click(screen.getByRole("button", { name: "Print both faces on one side" }));
  expect(screen.queryByRole("button", { name: /^Two-sided sheets/ })).toBeNull();
  expect(screen.getByText("Check card")).toBeTruthy();
  await user.selectOptions(screen.getByRole("combobox", { name: "Bleed" }), "Mirror art");
  expect(screen.getByText("Art mirrored")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  await user.click(screen.getByRole("checkbox", { name: "Card 1" }));
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Bleed" }).value).toBe("mixed");
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByRole("button", { name: "Two-sided sheets (PDF, 1 sheet)" })).toBeTruthy();
});

it("mixes two-sided cards with the rest from the print window, keeps that after a reload, and undoes it", async () => {
  const user = await loadDeck();
  expect(bothViews().list).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  await user.click(screen.getByRole("button", { name: "Change print format in settings" }));
  await user.click(screen.getByRole("checkbox", { name: "Mix two-sided cards with the rest" }));
  await user.click(screen.getByRole("button", { name: "Close Settings" }));
  expect(screen.getByRole("button", { name: "One-sided sheets (PDF, 1 sheet)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Two-sided sheets (PDF, 1 sheet)" })).toBeTruthy();
  const mixed = bothViews();
  expect(mixed.list).toHaveLength(2);
  await screen.findByText("Saved");
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(bothViews().list).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Redo" }));
  await waitFor(async () => expect(JSON.stringify(await tables.all("decks"))).toContain('"mixSides":true'));
  cleanup();
  render(<App library={createLibrary(tables)} />);
  await screen.findByRole("heading", { name: "Cards by page" });
  expect(bothViews()).toEqual(mixed);
});

it("says which art could not be loaded instead of making a PDF with gaps", async () => {
  const user = await loadDeck();
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(null, { status: 500 })));
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  await user.click(screen.getByRole("button", { name: /^Two-sided sheets/ }));
  expect(await screen.findByText(/^Could not load the art for (Day|Night)\./, {}, { timeout: 4000 })).toBeTruthy();
  expect(screen.getByText("1 slot will print empty, because a card has no art.")).toBeTruthy();
});

it("brings the deck and every change back after a reload, and lists it with the recent decks", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Remove Card 1 from page 1" }));
  await screen.findByText("Saved");
  const before = bothViews();
  cleanup();
  render(<App library={createLibrary(tables)} />);
  await screen.findByRole("heading", { name: "Cards by page" });
  expect(bothViews()).toEqual(before);
  await user.click(screen.getByRole("button", { name: "Pasted decklist, switch decks" }));
  await waitFor(() => expect(screen.getByText("Open now")).toBeTruthy());

  cleanup();
  history.replaceState(null, "", "/");
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await within(screen.getByRole("dialog")).findByRole("button", { name: /^Open Pasted decklist/ });
  // The opening page lists it too.
  await user.click(document.querySelector<HTMLElement>(".recent-decks li button") ?? document.body);
  await screen.findByRole("heading", { name: "Cards by page" });
  expect(bothViews()).toEqual(before);
});

it("deletes a saved deck only after a second click", async () => {
  const user = await loadDeck();
  await screen.findByText("Saved");
  cleanup();
  history.replaceState(null, "", "/");
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.click(await screen.findByRole("button", { name: "Delete Pasted decklist" }));
  expect(document.activeElement?.textContent).toBe("Keep");
  await user.click(screen.getByRole("button", { name: "Delete for good" }));
  await screen.findByText("Pasted decklist deleted");
  expect(await tables.keys("decks")).toEqual([]);
  expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
});

it("says so when a change cannot be saved, and saves again once it can", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const put = tables.put;
  tables.put = () => Promise.reject(new DOMException("", "QuotaExceededError"));
  const user = await loadDeck();
  expect(await screen.findByText(/^Your latest changes are not saved, because this browser's storage is full/)).toBeTruthy();
  expect(screen.getByText("Not saved")).toBeTruthy();
  tables.put = put;
  await user.click(screen.getByRole("button", { name: "Card 1, 1 copy" }));
  await user.click(screen.getByRole("menuitem", { name: "Increase" }));
  await screen.findByText("Saved");
  expect(screen.queryByText(/storage is full/)).toBeNull();
});

it("still works in a browser that blocks storage, and says that nothing is saved", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const blocked = () => Promise.reject(new DOMException("", "SecurityError"));
  tables = { online: false, get: blocked, all: blocked, keys: blocked, put: blocked, remove: blocked, alone: (job) => job() };
  render(<App library={createLibrary(tables)} />);
  await screen.findByText(/^Your changes are not saved/);
  // It must stay, not only flash up while the page opens.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByText(/^Your changes are not saved/)).toBeTruthy();
  cleanup();
  await loadDeck();
  expect(await screen.findByText(/^Your changes are not saved/)).toBeTruthy();
});

it("warns about blurry scans and swaps in a version the person picks", async () => {
  const user = await loadDeck();
  const blurry = scryfallCard("Card 2", "old", "7", { image_status: "lowres" });
  const versions = [scryfallCard("Card 2", "tst", "2"), blurry, scryfallCard("Card 2", "new", "8")];
  vi.stubGlobal("fetch", (url: string) =>
    Promise.resolve(Response.json(url.includes("search") ? { data: versions } : { prints_search_uri: "https://api.scryfall.com/cards/search?q=x" })),
  );
  await user.click(within(screen.getByRole("region", { name: "Cards by page" })).getByRole("button", { name: "Change art of Card 2" }));
  await user.click(await screen.findByRole("radio", { name: /OLD 7/ }));
  await user.click(screen.getByRole("button", { name: "Use this version" }));
  expect(document.activeElement?.textContent).toContain("Card 2");
  await user.click(screen.getByText("1 card has a blurry scan"));

  await user.click(screen.getByRole("button", { name: "Find a sharper version of Card 2" }));
  await screen.findByRole("radio", { name: /NEW 8/ });
  expect(screen.queryByRole("radio", { name: /OLD 7/ })).toBeNull();
  expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  await user.click(screen.getByRole("radio", { name: /NEW 8/ }));
  await user.click(screen.getByRole("button", { name: "Use this version" }));
  expect(screen.queryByText(/blurry scan/)).toBeNull();
});

it("keeps using the paper preset that was in use, now that presets are not in Settings", async () => {
  const papers = withSheet({ ...STARTING_PAPERS, activeId: "matte" }, { ...LETTER_SHEET, gap: 2 });
  await createLibrary(tables).savePapers(papers);
  const user = await loadDeck();
  await chooseInMenu(user, "Settings");
  expect(screen.queryByText(/preset/i)).toBeNull();
  await openTopic(user, "Print format");
  expect(screen.queryByText(/preset/i)).toBeNull();
  await openTopic(user, "Sheet measurements");
  expect(screen.queryByText(/preset/i)).toBeNull();
  const gap = screen.getByLabelText<HTMLInputElement>("Gap between cards");
  expect(gap.value).toBe("2");
  await user.type(gap, "{Control>}a{/Control}3{Enter}");
  // The other preset stays saved, unchanged.
  await waitFor(async () =>
    expect((await createLibrary(tables).papers()).list.map(({ id, sheet }) => [id, sheet.gap])).toEqual([["gloss", 1.25], ["matte", 3]]),
  );
});

it("says whether the print settings in a backup are now in use", async () => {
  const backup = await createLibrary(memoryTables()).backup(withSheet(STARTING_PAPERS, { ...LETTER_SHEET, gap: 2 }));
  const other = await createLibrary(memoryTables()).backup(withSheet(addPaper(STARTING_PAPERS, "new"), { ...LETTER_SHEET, gap: 4 }));
  const user = await loadDeck();
  await chooseInMenu(user, "Settings");
  const restore = async (file: string) => {
    await openTopic(user, "Backup");
    await user.upload(screen.getByLabelText("Restore a backup file"), new File([file], "backup.json", { type: "application/json" }));
  };
  const gap = async () => {
    await openTopic(user, "Sheet measurements");
    return screen.getByLabelText<HTMLInputElement>("Gap between cards").value;
  };
  await restore(backup);
  expect(await screen.findByText(/, print settings restored$/)).toBeTruthy();
  expect(await gap()).toBe("2");
  await restore(other);
  expect(await screen.findByText(/, your current print settings were kept$/)).toBeTruthy();
  expect(await gap()).toBe("2");
});

it("explains every print setting behind a help button", async () => {
  const user = await loadDeck();
  await chooseInMenu(user, "Settings");
  const dialog = screen.getByRole("dialog", { name: "Settings" });
  const settings = within(dialog);
  const helpFor = (): string[] =>
    settings.getAllByRole("button", { name: /^Help: / }).map((b) => b.getAttribute("aria-label")?.slice(6) ?? "");
  const settingLabels = (): string[] =>
    [...dialog.querySelectorAll<HTMLElement>("select, input[type=number]")].map((field) => names([(field as HTMLInputElement).labels?.[0] as HTMLElement])[0] ?? "");
  for (const method of ["Silhouette Cameo", "Hand cut"]) {
    await openTopic(user, "Print format");
    await user.click(settings.getByRole("radio", { name: method }));
    expect(settingLabels().length).toBeGreaterThan(0);
    expect(helpFor().sort()).toEqual([...settingLabels(), "Bleed", "Cutting method", "Deck name and page number", "Mix two-sided cards"].sort());
    await openTopic(user, "Sheet measurements");
    expect(settingLabels()).toContain("Gap between cards");
    expect(helpFor().sort()).toEqual(settingLabels().sort());
  }
  await openTopic(user, "Print format");

  const help = settings.getByRole("button", { name: "Help: Paper direction" });
  const text = () => settings.queryByText(/^Portrait fits one more card/);
  await user.click(help);
  expect(text()?.closest("[role=status]")).toBeTruthy();
  expect(help.getAttribute("aria-expanded")).toBe("true");
  expect((await axe.run(dialog, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  await user.click(help);
  expect(text()).toBeNull();

  // Escape closes the text and not the dialog around it.
  await user.keyboard("{Enter}");
  expect(text()).toBeTruthy();
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  act(() => void help.dispatchEvent(escape));
  expect([text(), escape.defaultPrevented]).toEqual([null, true]);

  await user.click(help);
  await user.click(settings.getByRole("heading", { name: "Print format" }));
  expect(text()).toBeNull();
  await user.click(help);
  await user.tab();
  expect(text()).toBeNull();
});

it("remembers the theme on this device", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await chooseInMenu(user, "Settings");
  await openTopic(user, "Theme");
  await user.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "Dark");
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(savedTheme()).toBe("dark");
  await user.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "Same as this device");
  expect(savedTheme()).toBe("device");
});

it("changes how the pages look from the dock, without changing the deck", async () => {
  const user = await loadDeck();
  const before = bothViews();
  const dock = within(screen.getByRole("group", { name: "Page view" }));
  // How the cards get cut, and whether there is bleed, is only chosen in Settings.
  expect(dock.queryByRole("button", { name: /marks|bleed/i })).toBeNull();
  // The pages start as wide as the space allows, so they can only get smaller.
  expect(dock.getByLabelText("Zoom").textContent).toBe("Fit");
  expect(dock.getByRole("button", { name: "Fit width" }).getAttribute("aria-pressed")).toBe("true");
  expect(dock.getByRole("button", { name: "Zoom in" }).getAttribute("aria-disabled")).toBe("true");
  await user.click(dock.getByRole("button", { name: "Zoom in" }));
  expect(dock.getByLabelText("Zoom").textContent).toBe("Fit");
  vi.spyOn(existing(document.querySelector<HTMLElement>(".page") ?? undefined), "clientWidth", "get").mockReturnValue(912);
  await user.click(dock.getByRole("button", { name: "Zoom out" }));
  expect(dock.getByLabelText("Zoom").textContent).toBe("200%");
  await user.click(dock.getByRole("button", { name: "Zoom in" }));
  expect(dock.getByLabelText("Zoom").textContent).toBe("250%");
  expect(bothViews()).toEqual(before);
});

it("hides the card list for larger pages, and still offers the actions for selected cards", async () => {
  const user = await loadDeck();
  const before = bothViews();
  const toggle = screen.getByRole("button", { name: "Hide card list" });
  const workspace = toggle.closest(".workspace");
  await user.type(screen.getByLabelText("Filter cards"), "Card 1");

  await user.click(toggle);
  expect(toggle.getAttribute("aria-label")).toBe("Show card list");
  expect(document.activeElement).toBe(toggle);
  expect(workspace?.getAttribute("data-list-hidden")).toBe("true");
  await user.click(existing(within(screen.getByRole("group", { name: "Cards on page 1" })).getAllByRole("button", { name: /^Card 1/ })[0]));
  expect(screen.getByRole("region", { name: "Selected cards" })).toBeTruthy();

  await user.click(toggle);
  expect(workspace?.getAttribute("data-list-hidden")).toBe("false");
  expect(screen.getByLabelText<HTMLInputElement>("Filter cards").value).toBe("Card 1");
  await user.clear(screen.getByLabelText("Filter cards"));
  expect(bothViews()).toEqual(before);
});

it("grows the pages into the space the card list leaves, with as many side by side", () => {
  expect(zoomToFill(100, 912, 1352)).toBe(150);
  // One page across.
  expect(zoomToFill(100, 500, 940)).toBe(200);
  expect(zoomToFill("fit", 912, 1352)).toBe("fit");
  // Already wider than the space, so it stays as it is.
  expect(zoomToFill(300, 500, 940)).toBe(300);
});

it("turns bleed off in Settings, for the pages and what prints", async () => {
  const user = await loadDeck();
  const widths = (kind: string) => [...document.querySelectorAll(`.pages .${kind}`)].map((rect) => Number(rect.getAttribute("width")));
  expect(Math.max(...widths("bleed"))).toBeGreaterThan(63);
  const cuts = widths("cut-line");
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  await user.click(screen.getByRole("button", { name: "Change print format in settings" }));
  await user.click(screen.getByRole("checkbox", { name: "Print bleed around the cards" }));
  expect(new Set(widths("bleed"))).toEqual(new Set([63]));
  expect(widths("cut-line")).toEqual(cuts);
  await openTopic(user, "Sheet measurements");
  expect(screen.queryByLabelText("Bleed around the outside")).toBeNull();
  expect(screen.getByLabelText("Gap between cards")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Close Settings" }));
  expect(await screen.findByText("Silhouette Cameo. Landscape, 8 cards a page, with a gap, no bleed")).toBeTruthy();
  screen.getByRole("dialog").dispatchEvent(new Event("close"));

  // It is saved, and there is no other choice about bleed left that would do nothing.
  await waitFor(async () => expect(activePaper(await createLibrary(tables).papers()).sheet.printBleed).toBe(false));
  await user.click(inList("Card 1"));
  await user.click(screen.getByRole("button", { name: "More" }));
  expect(screen.queryByRole("combobox", { name: "Bleed" })).toBeNull();
});

/** A press and a release, at places on the screen. jsdom puts every dialog at 0, 0 with no size. */
function press(from: Element, to: Element, at: { from: number; to: number }): void {
  fireEvent.pointerDown(from, { clientX: at.from, clientY: at.from });
  fireEvent.click(to, { clientX: at.to, clientY: at.to });
}
const OUTSIDE = { from: 50, to: 50 };

it("closes a dialog on a click outside it, but not on a drag that starts or ends inside", async () => {
  const user = await loadDeck();
  await chooseInMenu(user, "Settings");
  const settings = screen.getByRole("dialog", { name: "Settings" });
  press(settings, settings, { from: 0, to: 50 });
  press(settings, settings, { from: 50, to: 0 });
  press(within(settings).getByRole("heading"), settings, OUTSIDE);
  press(settings, within(settings).getByRole("heading"), OUTSIDE);
  expect(screen.getByRole("dialog", { name: "Settings" })).toBe(settings);
  press(settings, settings, OUTSIDE);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.click(screen.getByRole("button", { name: "Group cards" }));
  press(screen.getByRole("dialog"), screen.getByRole("dialog"), OUTSIDE);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps a pasted decklist when someone clicks outside, and says why", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  const dialog = screen.getByRole("dialog", { name: "Decks" });
  const box = screen.getByLabelText<HTMLTextAreaElement>("Archidekt link or decklist");
  await user.click(box);
  await user.paste(LIST);
  press(dialog, dialog, OUTSIDE);
  expect(within(dialog).getByText(/your decklist is not loaded yet/).getAttribute("role")).toBe("alert");
  expect(box.value).toBe(LIST);
  expect((await axe.run(dialog, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  await user.click(box);
  expect(within(dialog).queryByText(/not loaded yet/)).toBeNull();
  await user.clear(box);
  press(dialog, dialog, OUTSIDE);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("names a decklist when it is pasted, and renames it later from the list of decks", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.click(screen.getByLabelText("Archidekt link or decklist"));
  await user.paste(LIST);
  await user.type(screen.getByLabelText("Deck name (optional)"), "  Dragons ");
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  await user.click(await screen.findByRole("button", { name: "Dragons, switch decks" }));
  await user.click(screen.getByRole("button", { name: "Duplicate" }));
  await user.click(await screen.findByRole("button", { name: "Dragons copy, switch decks" }));

  await user.click(await screen.findByRole("button", { name: "Rename Dragons" }));
  const field = screen.getByLabelText<HTMLInputElement>("New name for Dragons");
  expect(document.activeElement).toBe(field);
  expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  await user.clear(field);
  await user.type(field, "Dragons for Friday{Enter}");
  expect(await screen.findByRole("button", { name: /^Open Dragons for Friday 11 cards/ })).toBeTruthy();
  expect((await createLibrary(tables).recent()).map((d) => d.name).sort()).toEqual(["Dragons copy", "Dragons for Friday"]);
  // An empty name changes nothing.
  await user.click(screen.getByRole("button", { name: "Rename Dragons for Friday" }));
  await user.clear(screen.getByLabelText("New name for Dragons for Friday"));
  await user.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: /^Open Dragons for Friday/ })).toBeTruthy();
});

it("switches between the Cameo and cutting by hand in Settings, and only shows the settings for that", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  const print = within(screen.getByRole("dialog", { name: "Print this deck" }));
  expect(print.getByText("Silhouette Cameo. Landscape, 8 cards a page, with a gap")).toBeTruthy();
  expect(print.queryAllByRole("combobox")).toHaveLength(0);
  expect(print.queryAllByRole("checkbox")).toHaveLength(0);
  await user.click(print.getByRole("button", { name: "Change print format in settings" }));

  let dialog = within(screen.getByRole("dialog", { name: "Settings" }));
  const cut = (method: string) => user.click(dialog.getByRole("radio", { name: method }));
  const pick = (label: string, choice: string) => user.selectOptions(dialog.getByRole("combobox", { name: label }), choice);
  expect(dialog.getByRole<HTMLInputElement>("radio", { name: "Silhouette Cameo" }).checked).toBe(true);
  expect(dialog.getByLabelText("Square size")).toBeTruthy();
  expect(dialog.queryByRole("combobox", { name: "Paper direction" })).toBeNull();
  expect(document.querySelectorAll(".mark").length).toBeGreaterThan(0);
  expect(document.querySelectorAll(".hand-mark")).toHaveLength(0);

  await cut("Hand cut");
  expect(dialog.queryByLabelText("Square size")).toBeNull();
  expect(document.querySelectorAll(".mark, .cut-line")).toHaveLength(0);
  expect(document.querySelectorAll(".hand-mark").length).toBeGreaterThan(0);
  await pick("Paper direction", "Portrait, 9 cards a page");
  expect(bothViews().previews[0]).toHaveLength(9);
  expect(dialog.getByText(/up to 1\.3 mm above and below the cards, and 7 mm at the sides/)).toBeTruthy();
  await pick("Space between cards", "None, one shared cut");
  await pick("Distance from bleed edge", "2 mm");
  await pick("Cut mark color", "Magenta");
  expect(document.querySelector<SVGElement>(".hand-mark")?.style.fill).toMatch(/230.*126/);
  const corners = document.querySelectorAll(".hand-mark").length;
  await pick("Where cut marks go", "Paper edges only");
  expect(document.querySelectorAll(".hand-mark").length).toBeLessThan(corners);
  const { violations } = await axe.run(screen.getByRole("dialog"), { rules: { "color-contrast": { enabled: false } } });
  expect(violations.map((v) => v.id)).toEqual([]);

  screen.getByRole("dialog", { name: "Settings" }).dispatchEvent(new Event("close"));
  expect(await screen.findByText("Hand cut. Portrait, 9 cards a page, no gap")).toBeTruthy();
  expect(screen.getByText(/cut down the middle of the mark/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Change print format in settings" }));
  dialog = within(screen.getByRole("dialog", { name: "Settings" }));

  // Each way of cutting comes back the way it was left.
  await cut("Silhouette Cameo");
  expect(document.querySelectorAll(".mark").length).toBeGreaterThan(0);
  expect(document.querySelectorAll(".hand-mark")).toHaveLength(0);
  expect(bothViews().previews[0]).toHaveLength(8);
  await cut("Hand cut");
  expect(bothViews().previews[0]).toHaveLength(9);
  expect(dialog.getByRole<HTMLSelectElement>("combobox", { name: "Cut mark color" }).value).toBe("magenta");

  await pick("Where cut marks go", "No cut marks");
  expect(document.querySelectorAll(".hand-mark")).toHaveLength(0);
  expect(dialog.queryByRole("combobox", { name: "Cut mark color" })).toBeNull();
  screen.getByRole("dialog", { name: "Settings" }).dispatchEvent(new Event("close"));
  expect(await screen.findByText(/Nothing will show where to cut/)).toBeTruthy();
});

it("brings maybeboard cards and basic lands back from the notice", async () => {
  const deckRow = (n: number, category: string) => ({
    quantity: 1,
    categories: [category],
    card: {
      uid: `tst-${n}`,
      collectorNumber: String(n),
      edition: { editioncode: "tst" },
      oracleCard: { name: n === 30 ? "Forest" : `Card ${n}` },
    },
  });
  const cards = [deckRow(1, "Main"), deckRow(2, "Maybeboard"), deckRow(3, "Maybeboard"), deckRow(30, "Main")];
  const categories = [{ name: "Main", includedInDeck: true }, { name: "Maybeboard", includedInDeck: false }];
  vi.stubGlobal("fetch", (url: string) =>
    Promise.resolve(Response.json(url.startsWith("/api/") ? { name: "Linked deck", categories, cards } : { data: CARDS })),
  );
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.type(screen.getByLabelText("Archidekt link or decklist"), "archidekt.com/decks/1");
  await user.click(screen.getByRole("button", { name: "Load deck" }));

  expect(await screen.findByText("2 maybeboard & 1 basic land hidden")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Manage" }));
  await user.click(screen.getByRole("checkbox", { name: "Show Maybeboard (2)" }));
  await waitFor(() => expect(bothViews().list).toEqual([["Card 1", "Card 2", "Card 3"]]));
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: "Show basic lands (1)" }));
  expect(screen.getByText("All cards shown")).toBeTruthy();

  // A refresh keeps the choice.
  await user.click(screen.getByRole("button", { name: "Re-sync from Archidekt" }));
  await screen.findByText("Up to date");
  await user.click(screen.getByRole("checkbox", { name: "Show Maybeboard (2)" }));
  await waitFor(() => expect(bothViews().list.flat()).toEqual(["Card 1", "Forest"]));

  // Anything else that changed on Archidekt is shown first.
  cards.push(deckRow(4, "Main"));
  await user.click(screen.getByRole("checkbox", { name: "Show Maybeboard (2)" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("button", { name: "Apply 3 changes" })).toBeTruthy();
  expect(bothViews().list.flat()).toEqual(["Card 1", "Forest"]);
});

it("filters the list, and closes, selects, moves and clears whole pages", async () => {
  const user = await loadDeck();
  const page = (n: number) => within(within(screen.getByRole("region", { name: "Cards by page" })).getByRole("region", { name: `Page ${n} cards` }));
  await user.type(screen.getByLabelText("Filter cards"), "card 9");
  expect(within(screen.getByRole("region", { name: "Cards by page" })).getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByText("1 card found")).toBeTruthy();
  await user.clear(screen.getByLabelText("Filter cards"));

  await user.click(screen.getByRole("button", { name: "Page 1", expanded: true }));
  expect(screen.queryByText("Card 1", { selector: ".card-name" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Page 1", expanded: false }));

  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  await user.click(screen.getByRole("button", { name: "More for page 2" }));
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "More for page 2" }));
  await user.keyboard("{Enter}{Enter}");
  expect(screen.getByText("2 selected")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Move to page" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Page 1" }));
  expect(bothViews().list[0]).toContain("Card 9");
  expect(bothViews().list[0]).toHaveLength(8);
  expect(page(1).getByText("8/8 slots")).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "More for page 1" }));
  await user.click(screen.getByRole("menuitem", { name: "Clear page" }));
  expect(bothViews().list.flat()).not.toContain("Card 9");
  expect(bothViews().list.flat()).toHaveLength(3);
});

it("switches decks and opens a new link from the deck title", async () => {
  const user = await loadDeck();
  await screen.findByText("Saved");
  await user.click(inList("Card 1"));
  const title = () => screen.getByRole("button", { name: /, switch decks$/ });
  await user.click(title());
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open new deck" }));
  await user.keyboard("{Delete}{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(title());
  // Neither key reached the selected card.
  expect(inList("Card 1").getAttribute("aria-pressed")).toBe("true");

  await user.click(title());
  await user.click(screen.getByRole("button", { name: "Open new deck" }));
  const link = screen.getByLabelText("Archidekt link");
  expect(document.activeElement).toBe(link);
  await user.keyboard("1 Sol Ring{Enter}");
  expect((await screen.findByText(/^Paste an Archidekt deck link/)).getAttribute("role")).toBe("alert");

  const cards = [{
    quantity: 2,
    categories: [],
    card: { uid: "tst-1", collectorNumber: "1", edition: { editioncode: "tst" }, oracleCard: { name: "Card 1" } },
  }];
  vi.stubGlobal("fetch", (url: string) =>
    Promise.resolve(Response.json(url.startsWith("/api/") ? { name: "Linked deck", categories: [], cards } : { data: CARDS })),
  );
  await user.clear(link);
  await user.type(link, "archidekt.com/decks/1{Enter}");
  await screen.findByRole("button", { name: "Linked deck, switch decks" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await screen.findByText("Saved");

  await user.click(title());
  expect((await screen.findByText("Open now")).closest("li")?.textContent).toContain("Linked deck 2 cards, changed");
  await user.click(screen.getByRole("button", { name: /^Open Pasted decklist/ }));
  await screen.findByRole("button", { name: "Pasted decklist, switch decks" });
  expect(screen.getByText(/^11 cards/).textContent).toBe("11 cards · 3 pages");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("makes a correction set from single copies, without changing the deck", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
  await user.click(screen.getByRole("button", { name: "Make a correction set" }));
  const dialog = within(screen.getByRole("dialog", { name: "Make a correction set" }));
  await user.click(dialog.getByRole("button", { name: "Make correction set" }));
  expect(dialog.getByRole("alert").textContent).toBe("Pick at least one card.");
  await user.click(dialog.getByRole("button", { name: "Card 2, page 1, spot 2" }));
  await user.click(dialog.getByRole("button", { name: "Day // Night, page 3, spot 1" }));
  expect(dialog.getByRole("status").textContent).toBe("2 copies picked");
  const { violations } = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
  expect(violations).toEqual([]);
  await user.click(dialog.getByRole("button", { name: "Make correction set" }));

  expect(screen.getByRole("dialog", { name: "Print this deck" })).toBeTruthy();
  expect(bothViews().list).toEqual([["Card 2"], ["Day // Night"]]);
  await user.click(screen.getByRole("button", { name: /corrections, switch decks$/ }));
  await user.click(await screen.findByRole("button", { name: /^Open .* 11 cards, changed/ }));
  expect(bothViews().list).toHaveLength(3);
});

it("saves selected cards as a print list, which can be renamed, copied and filled", async () => {
  const user = await loadDeck();
  await user.click(inList("Card 1"));
  await user.click(screen.getByRole("button", { name: "More" }));
  await user.click(screen.getByRole("button", { name: "Save as print list" }));
  const name = screen.getByLabelText("Name");
  await user.clear(name);
  await user.type(name, "Staples");
  await user.click(screen.getByRole("button", { name: "Save print list" }));
  expect(bothViews().list).toEqual([["Card 1"]]);

  await user.click(screen.getByRole("button", { name: "Card 1, 1 copy" }));
  await user.click(screen.getByRole("menuitem", { name: "Fill the page" }));
  expect(bothViews().previews[0]).toHaveLength(8);

  await user.click(screen.getByRole("button", { name: /switch decks$/ }));
  await user.click(screen.getByRole("button", { name: "Rename Staples" }));
  await user.clear(screen.getByLabelText("Deck name"));
  await user.type(screen.getByLabelText("Deck name"), "Sol Rings{Enter}");
  expect(screen.getByRole("button", { name: "Sol Rings, switch decks" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Duplicate" }));
  await user.click(await screen.findByRole("button", { name: "Sol Rings copy, switch decks" }));
  expect(await screen.findByRole("button", { name: /^Open Sol Rings Print list, 8 cards/ })).toBeTruthy();
});

it("selects one card at a time until several are asked for", async () => {
  const user = await loadDeck();
  const pressed = (name: string) => inList(name).getAttribute("aria-pressed");
  const preview = (name: string) => within(screen.getByRole("group", { name: "Cards on page 1" })).getByRole("button", { name });
  expect(screen.queryByRole("checkbox", { name: "Card 1" })).toBeNull();
  await user.click(inList("Card 1"));
  await user.click(preview("Card 2"));
  expect([pressed("Card 1"), pressed("Card 2")]).toEqual(["false", "true"]);
  expect(screen.getByText("1 selected")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "More for page 1" }));
  expect(screen.queryByRole("menuitem", { name: "Select page" })).toBeNull();
  await user.keyboard("{Escape}");
  await user.click(preview("Card 2"));
  expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();

  await user.click(inList("Card 3"));
  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  await user.click(preview("Card 1"));
  await user.click(screen.getByRole("checkbox", { name: "Card 2" }));
  expect(screen.getByText("3 selected", { selector: "strong" })).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "Card 1" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Select several cards" }));
});

it("selects a card from the empty space of its row, and leaves the controls there alone", async () => {
  const user = await loadDeck();
  const row = (name: string) => existing(inList(name).closest<HTMLElement>(".card-row") ?? undefined);
  const pressed = (name: string) => inList(name).getAttribute("aria-pressed");
  await user.click(row("Card 1"));
  expect(pressed("Card 1")).toBe("true");
  await user.click(existing(row("Card 2").querySelector<HTMLElement>(".card-version") ?? undefined));
  expect([pressed("Card 1"), pressed("Card 2")]).toEqual(["false", "true"]);
  await user.click(row("Card 2"));
  expect(pressed("Card 2")).toBe("false");

  await user.click(within(row("Card 1")).getByRole("button", { name: "Card 1, 1 copy" }));
  await user.click(screen.getByRole("menu"));
  await user.click(screen.getByRole("menuitem", { name: "Increase" }));
  await user.keyboard("{Escape}");
  await user.click(within(row("Card 1")).getByRole("link"));
  expect(pressed("Card 1")).toBe("false");

  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
  const boxRow = (name: string) => existing(box(name).closest<HTMLElement>(".card-row") ?? undefined);
  await user.click(boxRow("Card 1"));
  await user.click(boxRow("Card 2"));
  await user.click(box("Card 3"));
  await user.click(within(boxRow("Card 4")).getByText("Card 4"));
  expect(["Card 1", "Card 2", "Card 3", "Card 4"].map((name) => box(name).checked)).toEqual([true, true, true, true]);
});

it("adds a card found by name, and stays open for the next one", async () => {
  const user = await loadDeck();
  const asked = vi.fn(() => Promise.resolve(Response.json({ data: [scryfallCard("Opt", "xln", "65"), scryfallCard("Opt Out", "xln", "66")] })));
  vi.stubGlobal("fetch", asked);
  await user.click(screen.getByRole("button", { name: "Add card" }));
  await user.click(screen.getByRole("menuitem", { name: "Search by name" }));
  const dialog = within(screen.getByRole("dialog", { name: "Add a card by name" }));
  const field = dialog.getByLabelText("Card name");
  expect(document.activeElement).toBe(field);
  await user.type(field, "opt");
  await dialog.findByText("2 cards found", {}, { timeout: 3000 });
  // One search for three key presses.
  expect(asked).toHaveBeenCalledTimes(1);
  await user.keyboard("{Enter}");
  expect(dialog.getByText(/^Opt added to page \d+$/)).toBeTruthy();
  expect(document.activeElement).toBe(field);
  expect(bothViews().list.flat().filter((name) => name === "Opt")).toHaveLength(1);
});

it("adds a blank slot from the page menu, which is not counted as a card", async () => {
  const user = await loadDeck();
  const count = document.querySelector(".stats")?.textContent;
  await user.click(screen.getByRole("button", { name: "More for page 1" }));
  await user.click(screen.getByRole("menuitem", { name: "Add a blank slot" }));
  const { list, previews } = bothViews();
  expect(list[0]).toContain("Blank slot");
  expect(previews).toEqual(list);
  expect(document.querySelector(".stats")?.textContent).toBe(count);
  expect(screen.queryByRole("button", { name: "Change art of Blank slot" })).toBeNull();
});

it("opens on one field for a deck link, and explains anything else", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  const field = await screen.findByLabelText(LINK_FIELD);
  await waitFor(() => expect(document.activeElement).toBe(field));
  expect(field.nextElementSibling).toBe(screen.getByRole("button", { name: "Get deck" }));
  expect(screen.queryByText("Recent decks")).toBeNull();
  expect(screen.getByRole("button", { name: "Menu" })).toBeTruthy();
  await user.type(field, "not a link{Enter}");
  expect((await screen.findByText(/^Paste an Archidekt deck link/)).getAttribute("role")).toBe("alert");

  vi.stubGlobal("fetch", (url: string) =>
    Promise.resolve(
      Response.json(
        url.startsWith("/api/")
          ? { name: "Linked deck", categories: [], cards: [{ quantity: 1, categories: [], card: { uid: "tst-1", collectorNumber: "1", edition: { editioncode: "tst" }, oracleCard: { name: "Card 1" } } }] }
          : { data: CARDS },
      ),
    ),
  );
  await user.clear(field);
  await user.type(field, "archidekt.com/decks/1");
  await user.click(screen.getByRole("button", { name: "Get deck" }));
  await screen.findByRole("button", { name: "Linked deck, switch decks" });
});

it("points people with a Moxfield or MTGGoldfish link to pasting the list", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  const field = await screen.findByLabelText(LINK_FIELD);
  await user.type(field, "https://moxfield.com/decks/AbC_d-EfGhIjKlMnOpQrSt{Enter}");
  expect((await screen.findByText(/Copy the decklist from Moxfield and paste that instead/)).getAttribute("role")).toBe("alert");
  await user.clear(field);
  await user.type(field, "mtggoldfish.com/deck/123#paper{Enter}");
  await screen.findByText(/Copy the decklist from MTGGoldfish and paste that instead/);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("loads a decklist pasted into the link field", async () => {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByLabelText(LINK_FIELD));
  await user.paste(LIST);
  await screen.findByRole("button", { name: "Pasted decklist, switch decks" });
});

it("shows the shortcuts of the selection bar to the keyboard, not only to a mouse", async () => {
  const user = await loadDeck();
  await user.click(existing(document.querySelectorAll<HTMLElement>("button.card-name")[0]));
  const bar = within(screen.getByRole("region", { name: "Selected cards" }));
  bar.getByRole("button", { name: "Remove" }).focus();
  await user.tab();
  expect(document.activeElement).toBe(bar.getByRole("button", { name: "Clear" }));
  expect(bar.getByText("Esc").className).toBe("tooltip");
});

it("goes back to the opening page from the logo without losing anything", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Remove Card 1 from page 1" }));
  const before = bothViews();
  // Right away, while the change may still be saving.
  await user.click(screen.getByRole("button", { name: "ProxyCut, go to the opening page" }));
  expect(document.activeElement).toBe(screen.getByLabelText(LINK_FIELD));
  await waitFor(() => expect(location.hash).toBe(""));
  await user.keyboard("{Control>}z{/Control}");
  await user.click(await screen.findByRole("button", { name: /^Open Pasted decklist/ }));
  expect(bothViews()).toEqual(before);
  expect(location.hash).toMatch(/^#deck=/);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(bothViews().list.flat()).toContain("Card 1");
});

it("keeps a deck that could not be saved within reach of the opening page", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  tables.put = () => Promise.reject(new DOMException("", "QuotaExceededError"));
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "ProxyCut, go to the opening page" }));
  await user.click(screen.getByRole("button", { name: "Go back to Pasted decklist" }));
  expect(bothViews().list.flat()).toContain("Card 1");
});

it("numbers the two sides of a page as a pair, and jumps to each", async () => {
  const user = await loadDeck();
  const strip = within(screen.getByRole("navigation", { name: "Jump to page" }));
  expect(strip.getAllByRole("button").map((b) => b.textContent)).toEqual(["1", "2", "3F", "3B"]);
  expect(screen.getByRole("heading", { name: "Page 3F, front" })).toBeTruthy();
  const back = strip.getByRole("button", { name: "Page 3B, back" });
  await user.click(back);
  expect(back.getAttribute("aria-current")).toBe("true");
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Page 3B, back (mirrored)" }));
});

it("puts all cards of one kind on their own page, and undoes it", async () => {
  const typed = CARDS.map((c, i) => ([1, 7].includes(i) ? { ...c, type_line: "Land — Gate" } : c));
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: typed })));
  const user = await loadDeck();
  const before = bothViews();
  await user.click(screen.getByRole("button", { name: "Group cards" }));
  const dialog = screen.getByRole("dialog", { name: "Group cards" });
  expect((await axe.run(dialog, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  await user.click(within(dialog).getByRole("button", { name: "Nonbasic lands 2 cards, 1 page" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(bothViews().list).toContainEqual(["Card 2", "Card 8"]);
  expect(document.activeElement?.textContent).toContain("Card 2");
  expect(screen.getByText(/^Nonbasic lands regrouped on page \d$/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(bothViews()).toEqual(before);
});

it("groups nothing by itself, and resets to the fewest pages", async () => {
  const user = await loadDeck();
  expect(screen.queryByText(/: Artifacts/)).toBeNull();
  const before = bothViews();
  const open = () => user.click(screen.getByRole("button", { name: "Group cards" }));
  await open();
  expect(screen.getByText("Your cards already fill the fewest pages.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /^Artifacts/ }));
  expect(screen.getAllByText(/: Artifacts/).length).toBeGreaterThan(0);
  await open();
  await user.click(screen.getByRole("button", { name: /^Reset to fewest pages/ }));
  expect(screen.queryByText(/: Artifacts/)).toBeNull();
  expect(bothViews()).toEqual(before);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getAllByText(/: Artifacts/).length).toBeGreaterThan(0);
});

it("looks up card types for a deck saved without them, and can try again", async () => {
  const library = createLibrary(tables);
  const { id } = await library.save(testDeck([{ key: "tst-1", quantity: 1 }, { key: "tst-2", quantity: 1 }]));
  history.replaceState(null, "", `/#deck=${id}`);
  let answers = 0;
  vi.stubGlobal("fetch", () => {
    answers += 1;
    return Promise.resolve(answers === 1 ? new Response("", { status: 500 }) : Response.json({ data: CARDS.slice(0, 2) }));
  });
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Group cards" }));
  await user.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("button", { name: "Artifacts 2 cards, 1 page" })).toBeTruthy();
  // Looking something up is not a change to undo.
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Undo" }).getAttribute("aria-disabled") ?? "true").toBe("true");
  await waitFor(async () => expect(JSON.stringify(await tables.all("decks"))).toContain('"typeLine":"Artifact"'));
});

it("offers the actions of the list on each card of a page, for the one copy they belong to", async () => {
  const user = await loadDeck();
  const page = (number: number) => within(screen.getByRole("group", { name: `Cards on page ${number}` }));
  const onPage = (name: string) => page(1).queryAllByRole("button", { name }).filter((b) => b.hasAttribute("aria-pressed"));
  const pinned = () => [...document.querySelectorAll(".slot-spot[data-pinned=true] .slot-button")];

  await user.click(page(1).getByRole("button", { name: "Quantity of Card 1, 1" }));
  await user.click(screen.getByRole("menuitem", { name: "Increase" }));
  await user.click(screen.getByRole("menuitem", { name: "Increase" }));
  expect(onPage("Card 1")).toHaveLength(3);
  expect(screen.getAllByRole("menu")).toHaveLength(1);
  await user.keyboard("{Escape}");

  // Every copy is selected, but only the one that was clicked shows its actions.
  await user.click(existing(onPage("Card 1").at(2)));
  expect(onPage("Card 1").map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true", "true"]);
  expect(pinned()).toEqual([onPage("Card 1")[2]]);

  // The menu goes with its copy, rather than on to the next card.
  await user.click(existing(page(1).getAllByRole("button", { name: "Quantity of Card 1, 3" }).at(2)));
  await user.click(screen.getByRole("menuitem", { name: "Decrease" }));
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(onPage("Card 1")[1]);
  expect(pinned()).toEqual([onPage("Card 1")[1]]);

  await user.click(existing(page(1).getAllByRole("button", { name: "Remove one copy of Card 1" }).at(1)));
  expect(onPage("Card 1")).toHaveLength(1);
  await user.click(page(1).getByRole("button", { name: "Remove Card 1" }));
  expect(onPage("Card 1")).toHaveLength(0);
  expect(document.activeElement).toBe(onPage("Card 2")[0]);
});

it("moves one copy from a page preview, and keeps focus on it there", async () => {
  const user = await loadDeck();
  const page = (number: number) => within(screen.getByRole("group", { name: `Cards on page ${number}` }));
  await user.click(page(1).getByRole("button", { name: "Quantity of Card 1, 1" }));
  await user.click(screen.getByRole("menuitem", { name: "Increase" }));
  await user.keyboard("{Escape}");
  await user.click(existing(page(1).getAllByRole("button", { name: "Move one copy of Card 1" }).at(1)));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("heading", { name: "Move one copy of Card 1" })).toBeTruthy();
  await user.click(dialog.getByRole("button", { name: "Page 2" }));
  expect(page(1).getAllByRole("button", { name: "Card 1" })).toHaveLength(1);
  expect(document.activeElement).toBe(page(2).getByRole("button", { name: "Card 1" }));
});

it("leaves the actions to the bar below while several cards are selected", async () => {
  const user = await loadDeck();
  await user.click(inList("Card 2"));
  expect(document.querySelectorAll(".slot-spot[data-pinned=true]")).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  expect(document.querySelectorAll(".slot-spot[data-pinned=true]")).toHaveLength(0);
});

it("renames a page, and goes back to the group's name when the name is cleared", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Group cards" }));
  await user.click(screen.getByRole("button", { name: /^Artifacts/ }));
  expect(screen.getAllByRole("heading", { name: "Page 2: Artifacts" })).toHaveLength(2);
  const rename = async (page: number, to: string): Promise<void> => {
    await user.click(screen.getByRole("button", { name: `More for page ${page}` }));
    await user.click(screen.getByRole("menuitem", { name: "Rename page" }));
    const dialog = screen.getByRole("dialog", { name: `Rename page ${page}` });
    expect((await axe.run(dialog, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.clear(within(dialog).getByLabelText("Page name"));
    await user.keyboard(`${to}{Enter}`);
    expect(screen.queryByRole("dialog")).toBeNull();
  };
  await rename(2, "Shiny things");
  // Once in the list, and once over the preview.
  expect(screen.getAllByText("Page 2: Shiny things")).toHaveLength(2);
  expect(within(screen.getByRole("navigation", { name: "Jump to page" })).getByRole("button", { name: "Page 2: Shiny things" })).toBeTruthy();
  await rename(2, "");
  expect(screen.getAllByText("Page 2: Artifacts")).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getAllByText("Page 2: Shiny things")).toHaveLength(2);
});

it("lifts the focused control above its neighbors, so none covers its outline", async () => {
  const user = await loadDeck();
  const style = document.createElement("style");
  style.textContent = readFileSync("src/ui/styles.css", "utf8");
  document.head.append(style);
  try {
    await chooseInMenu(user, "Settings");
    const topic = screen.getByRole("button", { name: /^Theme/ });
    expect(getComputedStyle(topic).zIndex).not.toBe("1");
    topic.focus();
    expect(getComputedStyle(topic).position).toBe("relative");
    expect(getComputedStyle(topic).zIndex).toBe("1");
  } finally {
    style.remove();
  }
});
