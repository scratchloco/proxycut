import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { activePaper, STARTING_PAPERS, withPaper } from "../src/core/papers";
import { createLibrary } from "../src/storage/library";
import type { Account } from "../src/storage/account";
import type { Tables } from "../src/storage/tables";
import { App } from "../src/ui/App";
import { memoryTables, scryfallCard, testDeck } from "./helpers";

const QUESTION = "How will you cut your cards?";

let tables: Tables;
beforeEach(() => {
  tables = memoryTables();
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: [scryfallCard("Card 1", "tst", "1")] })));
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
});

async function openApp(account?: Account) {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} {...(account && { account })} />);
  await screen.findByLabelText("Archidekt deck link");
  return user;
}

async function pasteDeck(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Paste a decklist instead" }));
  await user.click(screen.getByLabelText("Archidekt link or decklist"));
  await user.paste("1 Card 1 (tst) 1");
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  await screen.findByRole("heading", { name: "Cards by page" });
}

/** Closes the app and opens it on its first page, as on a later visit. */
async function comeBack() {
  cleanup();
  history.replaceState(null, "", "/");
  return openApp();
}

const savedCutting = async (): Promise<string> => activePaper(await createLibrary(tables).papers()).sheet.cutting;
const question = (): HTMLElement | null => screen.queryByRole("dialog", { name: QUESTION });

it("asks with the first deck, keeps Hand cut for later decks, and never asks again", async () => {
  const user = await openApp();
  expect(question()).toBeNull();
  await pasteDeck(user);
  const { violations } = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
  expect(violations).toEqual([]);
  const choices = within(screen.getByRole("dialog", { name: QUESTION })).getAllByRole("button");
  expect(choices.map((choice) => choice.querySelector("strong")?.textContent)).toEqual(["Hand cut", "Silhouette Cameo"]);
  await user.click(within(screen.getByRole("dialog", { name: QUESTION })).getByRole("button", { name: "Hand cut" }));
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("region", { name: "Cards by page" }));
  // Undo is for the deck, and must not quietly bring the Cameo back.
  expect(screen.getByRole("button", { name: "Undo" }).getAttribute("aria-disabled")).toBe("true");
  await waitFor(async () => expect(await savedCutting()).toBe("hand"));

  await pasteDeck(await comeBack());
  expect(question()).toBeNull();
  expect(await savedCutting()).toBe("hand");
});

it("keeps the starting settings for the Cameo, and never asks again", async () => {
  const user = await openApp();
  await pasteDeck(user);
  await user.click(screen.getByRole("button", { name: "Silhouette Cameo" }));
  expect(question()).toBeNull();
  // Untouched settings are not saved, so better starting values still reach this person.
  expect(await tables.keys("settings")).toEqual([]);
  await pasteDeck(await comeBack());
  expect(question()).toBeNull();
});

it("asks again after a reload that came before the answer", async () => {
  await pasteDeck(await openApp());
  expect(question()).toBeTruthy();
  await waitFor(async () => expect(await tables.keys("decks")).toHaveLength(1));
  cleanup();
  render(<App library={createLibrary(tables)} />);
  expect(await screen.findByRole("dialog", { name: QUESTION })).toBeTruthy();
});

it("comes before the tour, not on top of it", async () => {
  const user = await openApp();
  await user.click(screen.getByRole("button", { name: "Take the tour" }));
  await user.click(screen.getByRole("button", { name: "Next" }));
  await user.click(screen.getByRole("button", { name: "Got it" }));
  await pasteDeck(user);
  expect(screen.getAllByRole("dialog")).toEqual([question()]);
  await user.click(screen.getByRole("button", { name: "Hand cut" }));
  expect(screen.getByRole("dialog", { name: "Your cards" })).toBeTruthy();
});

it("does not ask someone who has a deck or print settings already", async () => {
  await createLibrary(tables).save(testDeck([{ key: "a", quantity: 1 }]));
  await pasteDeck(await openApp());
  expect(question()).toBeNull();

  tables = memoryTables();
  await createLibrary(tables).savePapers(withPaper(STARTING_PAPERS, { notes: "Mine" }));
  await pasteDeck(await comeBack());
  expect(question()).toBeNull();
});

it("does not ask someone who just logged in and has decks in this browser", async () => {
  const account = { status: "in", email: "a@example.com", cards: {}, toCopy: () => Promise.resolve(1), copy: vi.fn() } as unknown as Account;
  await pasteDeck(await openApp(account));
  expect(question()).toBeNull();
});

it("does not ask someone who chose in Settings before their first deck", async () => {
  const user = await openApp();
  await user.click(screen.getByRole("button", { name: "Settings" }));
  await user.click(screen.getByRole("button", { name: /^Print format/ }));
  await user.click(screen.getByRole("radio", { name: "Hand cut" }));
  await user.click(screen.getByRole("button", { name: "Close Settings" }));
  await pasteDeck(user);
  expect(question()).toBeNull();
});
