import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STARTING_PAPERS, withPaper } from "../src/core/papers";
import type { Account } from "../src/storage/account";
import { createLibrary } from "../src/storage/library";
import type { Tables } from "../src/storage/tables";
import { App } from "../src/ui/App";
import { saveCuttingAnswer } from "../src/ui/cuttingAnswer";
import { savedView, saveView } from "../src/ui/view";
import { chooseInMenu, memoryTables, scryfallCard, testDeck } from "./helpers";

const CARDS = [
  scryfallCard("Card 1", "tst", "1"),
  scryfallCard("Card 2", "tst", "2"),
  scryfallCard("Forest", "tst", "30", { type_line: "Basic Land — Forest" }),
];

let tables: Tables;
beforeEach(() => {
  tables = memoryTables();
  localStorage.clear();
  saveCuttingAnswer("answered");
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

type User = ReturnType<typeof userEvent.setup>;

async function openApp(account?: Account): Promise<User> {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} {...(account && { account })} />);
  await screen.findByLabelText("Archidekt deck link");
  return user;
}

async function pasteDeck(user: User): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Paste a decklist instead" }));
  await user.click(screen.getByLabelText("Archidekt link or decklist"));
  await user.paste(CARDS.map((c) => `1 ${c.name} (tst) ${c.collector_number}`).join("\n"));
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  await screen.findByRole("heading", { name: "Cards by page" });
}

async function choose(user: User, view: "Simple" | "Advanced"): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Menu" }));
  const toggle = screen.getByRole("menuitemcheckbox", { name: /^Advanced view/ });
  expect(toggle.getAttribute("aria-checked")).toBe(String(view === "Simple"));
  await user.click(toggle);
  // It stays open, to show what changed.
  expect(toggle.getAttribute("aria-checked")).toBe(String(view === "Advanced"));
  expect(document.activeElement).toBe(toggle);
  expect(await problems()).toEqual([]);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
}

const isSimple = (): boolean => screen.queryByRole("button", { name: "Add card" }) === null;
const inList = (name: string): HTMLElement => within(screen.getByRole("region", { name: "Cards by page" })).getByRole("button", { name });
const problems = async (): Promise<unknown[]> =>
  (await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations;

const ADVANCED_ONLY = [
  "Add card",
  "Group cards",
  "Select several cards",
  "Upscale icons",
  "More for page 1",
  "Move Card 1",
  "Move Card 1 to another page",
];

it("starts new people in Simple, and keeps it once they have a deck", async () => {
  const user = await openApp();
  await pasteDeck(user);
  for (const name of ADVANCED_ONLY) expect(screen.queryByRole("button", { name }), name).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
  for (const name of ["Undo", "Upscale art", "Menu", "Print / Export PDF", "Change art of Card 1", "Remove Card 1 from page 1"]) {
    expect(screen.getAllByRole("button", { name }).length, name).toBeGreaterThan(0);
  }
  expect(await problems()).toEqual([]);

  await waitFor(async () => expect(await tables.keys("decks")).toHaveLength(1));
  cleanup();
  history.replaceState(null, "", "/");
  await pasteDeck(await openApp());
  expect(isSimple()).toBe(true);
});

it("starts people who have a deck or print settings in Advanced", async () => {
  await createLibrary(tables).save(testDeck([{ key: "a", quantity: 1 }]));
  await pasteDeck(await openApp());
  for (const name of ADVANCED_ONLY) expect(screen.getByRole("button", { name }), name).toBeTruthy();

  cleanup();
  localStorage.clear();
  saveCuttingAnswer("answered");
  history.replaceState(null, "", "/");
  tables = memoryTables();
  await createLibrary(tables).savePapers(withPaper(STARTING_PAPERS, { notes: "Mine" }));
  await pasteDeck(await openApp());
  expect(isSimple()).toBe(false);
});

it("does not settle on Simple before a deck is open, because a login can bring decks", async () => {
  await openApp();
  expect(savedView()).toBeNull();
  cleanup();
  const account = { status: "in", email: "a@example.com", cards: {}, toCopy: () => Promise.resolve(1), copy: vi.fn() } as unknown as Account;
  await pasteDeck(await openApp(account));
  expect(isSimple()).toBe(false);
});

it("switches in the menu, and remembers the choice", async () => {
  const user = await openApp();
  await choose(user, "Advanced");
  await pasteDeck(user);
  expect(isSimple()).toBe(false);
  await choose(user, "Simple");
  expect(isSimple()).toBe(true);
  expect(savedView()).toBe("simple");
  // It is not a change to the deck.
  expect(screen.getByRole("button", { name: "Undo" }).getAttribute("aria-disabled")).toBe("true");
});

it("shows every card and selects none after a switch to Simple", async () => {
  saveView("advanced");
  const user = await openApp();
  await pasteDeck(user);
  await user.type(screen.getByRole("searchbox"), "Card 2");
  expect(screen.queryByRole("button", { name: "Remove Card 1 from page 1" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Select several cards" }));
  await user.click(screen.getByRole("checkbox", { name: "Card 2" }));
  expect(screen.getByRole("region", { name: "Selected cards" })).toBeTruthy();

  await choose(user, "Simple");
  expect(screen.getByRole("button", { name: "Remove Card 1 from page 1" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();
  expect(inList("Card 2").getAttribute("aria-pressed")).toBe("false");
});

it("has no shortcut to regroup and no dragging in Simple, but still removes a chosen card", async () => {
  const user = await openApp();
  await pasteDeck(user);
  const undo = screen.getByRole("button", { name: "Undo" });
  const target = inList("Card 2").closest("li");
  if (!target) throw new Error("Card 2 has no row");
  Object.defineProperty(document, "elementFromPoint", { value: () => target, configurable: true });
  await user.pointer([
    { keys: "[MouseLeft>]", target: inList("Card 1"), coords: { clientX: 0, clientY: 0 } },
    { target, coords: { clientX: 0, clientY: 40 } },
    { keys: "[/MouseLeft]", target, coords: { clientX: 0, clientY: 40 } },
  ]);
  expect(undo.getAttribute("aria-disabled")).toBe("true");

  await user.click(inList("Card 1"));
  expect(inList("Card 1").getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();
  await user.keyboard("{Control>}g{/Control}");
  expect(undo.getAttribute("aria-disabled")).toBe("true");
  await user.keyboard("{Delete}");
  expect(screen.queryByRole("button", { name: "Remove Card 1 from page 1" })).toBeNull();
});

it("always shows the line about hidden cards in Simple, which has no other way to bring it back", async () => {
  saveView("advanced");
  const user = await openApp();
  await pasteDeck(user);
  await user.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("region", { name: "Hidden cards" })).toBeNull();
  await choose(user, "Simple");
  const line = within(screen.getByRole("region", { name: "Hidden cards" }));
  expect(line.queryByRole("button", { name: "Dismiss" })).toBeNull();
  await user.click(line.getByRole("button", { name: "Manage" }));
  await user.click(line.getByRole("checkbox", { name: "Show basic lands (1)" }));
  expect(inList("Forest")).toBeTruthy();
});

it("reaches the switch with the arrow keys, and says in Help where it is", async () => {
  const user = await openApp();
  screen.getByRole("button", { name: "Menu" }).focus();
  await user.keyboard("{Enter}{ArrowDown}{ArrowDown}{ArrowDown}");
  const toggle = screen.getByRole("menuitemcheckbox", { name: /^Advanced view/, checked: false });
  expect(document.activeElement).toBe(toggle);
  await user.keyboard(" ");
  expect(savedView()).toBe("advanced");
  await user.keyboard(" {Escape}");
  expect(savedView()).toBe("simple");

  await chooseInMenu(user, "Help");
  await user.click(screen.getByRole("button", { name: "Change and arrange cards" }));
  expect(screen.getByText(/open the menu at the top right and turn on Advanced view/)).toBeTruthy();
  expect(await problems()).toEqual([]);
});
