import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { customCard } from "../src/core/customCard";
import { STARTING_PAPERS, withPaper } from "../src/core/papers";
import { connect } from "../src/storage/account";
import { createLibrary } from "../src/storage/library";
import { keepPicture } from "../src/storage/pictures";
import type { Tables } from "../src/storage/tables";
import { App } from "../src/ui/App";
import { saveCuttingAnswer } from "../src/ui/cuttingAnswer";
import { saveView } from "../src/ui/view";
import { accountServer } from "./accountServer";
import { memoryTables, testDeck } from "./helpers";

let who: string | null;
let isDown: boolean;
beforeEach(async () => {
  who = "casper@example.com";
  isDown = false;
  // The question for new people has its own tests, in cuttingQuestion.test.tsx.
  saveCuttingAnswer("answered");
  // The Simple view, where new people start, has its own tests in view.test.tsx.
  saveView("advanced");
  history.replaceState(null, "", "/");
  const passOn = (await accountServer()).fetchAs(() => who);
  vi.stubGlobal("fetch", ((input, init) => (isDown ? Promise.reject(new TypeError("Load failed")) : passOn(input, init))) as typeof fetch);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openApp(here: Tables = memoryTables()) {
  const { library, account } = await connect(here);
  const view = render(<App library={library} account={account} />);
  return { library, view, user: userEvent.setup() };
}
const comeBack = (): boolean => document.dispatchEvent(new Event("visibilitychange"));
const deck = testDeck([{ key: "a", quantity: 2 }]);
const APP_ITEMS = ["Advanced view Add, group and move cards", "Settings", "Help"];

it("offers a login, and works without one", async () => {
  who = null;
  const here = memoryTables();
  await createLibrary(here).save(deck);
  const { view } = await openApp(here);
  expect((await screen.findByRole("link", { name: "Log in" })).getAttribute("href")).toBe("/api/account/login");
  expect(await screen.findByRole("button", { name: /^Open Test deck/ })).toBeTruthy();
  const { violations } = await axe.run(view.container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(violations).toEqual([]);
});

it("has the view, Settings and Help in a menu after the login, or in the account menu", async () => {
  const items = () => [...document.querySelectorAll("[role^=menuitem]")].map((item) => item.textContent);
  const { user, view } = await openApp();
  await user.click(await screen.findByRole("button", { name: "Account" }));
  expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
  expect(items()).toEqual(["My decks", "My cards", "Copy decklists to my account", ...APP_ITEMS, "Log out"]);
  await user.click(screen.getByRole("menuitem", { name: "Settings" }));
  expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
  view.unmount();
  who = null;
  await openApp();
  const logIn = await screen.findByRole("link", { name: "Log in" });
  const menu = screen.getByRole("button", { name: "Menu" });
  expect(logIn.compareDocumentPosition(menu)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  await user.click(menu);
  expect(items()).toEqual(APP_ITEMS);
});

it("says nothing about accounts where they are not set up", async () => {
  render(<App library={createLibrary(memoryTables())} />);
  await screen.findByRole("button", { name: "Get deck" });
  expect(screen.queryByRole("link", { name: "Log in" })).toBeNull();
  expect(screen.getByRole("button", { name: "Menu" })).toBeTruthy();
});

it("copies the decks and presets of this browser after a login", async () => {
  const here = memoryTables();
  await createLibrary(here).save(deck);
  await createLibrary(here).savePapers(withPaper(STARTING_PAPERS, { notes: "Mine" }));
  const { user, library, view } = await openApp(here);
  await user.click(await screen.findByRole("button", { name: "Account" }));
  expect(screen.getByText("casper@example.com")).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "Log out" }).getAttribute("href")).toMatch(/^\/cdn-cgi\/access\/logout\?returnTo=http/);
  const { violations } = await axe.run(view.container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(violations).toEqual([]);
  expect(screen.queryByRole("group", { name: "Recent decks" })).toBeNull();
  await user.click(await screen.findByRole("menuitem", { name: "Copy 1 decklist to my account" }));
  expect(await screen.findByText("1 decklist copied to your account")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Account" }));
  await user.click(screen.getByRole("button", { name: "Account" }));
  await user.click(screen.getByRole("menuitem", { name: "Copy decklists to my account" }));
  expect(await screen.findByText("Every decklist in this browser is already in your account")).toBeTruthy();
  await waitFor(async () => expect((await library.papers()).list[0].notes).toBe("Mine"));
});

it("shows what another device changed when the person comes back to the tab", async () => {
  const other = (await connect(memoryTables())).library;
  await other.save(deck);
  history.replaceState(null, "", "/#deck=test");
  await openApp();
  await screen.findByRole("button", { name: "Test deck, switch decks" });
  await screen.findByText("Saved");
  await other.save({ ...deck, name: "Renamed on the phone" });
  comeBack();
  expect(await screen.findByRole("button", { name: "Renamed on the phone, switch decks" })).toBeTruthy();
  expect(await other.recent()).toHaveLength(1);
});

it("keeps trying while the account is out of reach, and offers a login when it ran out", async () => {
  const other = (await connect(memoryTables())).library;
  await other.save({ ...deck, name: "Before" });
  history.replaceState(null, "", "/#deck=test");
  const { user } = await openApp();
  await user.click(await screen.findByRole("button", { name: "Before, switch decks" }));
  isDown = true;
  await user.click(screen.getByRole("button", { name: "Rename Before" }));
  const name = screen.getByLabelText("Deck name");
  await user.clear(name);
  await user.type(name, "After{Enter}");
  expect(await screen.findByText(/cannot reach your account/)).toBeTruthy();
  expect(screen.getByText("Not saved")).toBeTruthy();
  isDown = false;
  who = null;
  comeBack();
  expect(await screen.findByRole("link", { name: "Log in (opens in a new tab)" })).toBeTruthy();
  who = "casper@example.com";
  comeBack();
  await waitFor(() => expect(screen.queryByRole("link", { name: /^Log in/ })).toBeNull());
  expect((await other.recent()).map((d) => d.name)).toEqual(["After"]);
});

it("does not start with empty presets when the account cannot be opened", async () => {
  const { library, account } = await connect(memoryTables());
  isDown = true;
  render(<App library={library} account={account} />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/cannot reach your account/);
  expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
});

it("keeps the decks of someone who is logged in inside the account menu", async () => {
  const other = (await connect(memoryTables())).library;
  await other.save(deck);
  await other.save({ ...deck, id: "second", name: "Second deck" });
  const { user, view } = await openApp();
  const button = await screen.findByRole("button", { name: "Account" });
  expect(screen.queryByRole("heading", { name: "Recent decks" })).toBeNull();
  await user.click(button);
  await screen.findByRole("group", { name: "Recent decks" });
  const { violations } = await axe.run(view.container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(violations).toEqual([]);
  await user.click(screen.getByRole("menuitem", { name: /^Test deck 2 cards/ }));
  await screen.findByRole("button", { name: "Test deck, switch decks" });
  // The open deck is not offered again.
  await user.click(screen.getByRole("button", { name: "Account" }));
  expect(await screen.findByRole("menuitem", { name: /^Second deck/ })).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("menuitem", { name: /^Test deck/ })).toBeNull());
  await user.click(screen.getByRole("menuitem", { name: "My decks" }));
  const dialog = await screen.findByRole("dialog", { name: "Decks" });

  // The saved decks come first, and the form for a new one waits for its button.
  expect(await within(dialog).findByRole("button", { name: /^Open Second deck/ })).toBeTruthy();
  const box = () => within(dialog).queryByLabelText("Archidekt link or decklist");
  expect(box()).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Add new deck" }));
  expect(document.activeElement).toBe(box());
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(box()).toBeNull();
  expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Add new deck" }));
});

async function openWithCards() {
  const here = memoryTables();
  const { library, account } = await connect(here);
  if (account.status !== "in") throw new Error("Not logged in");
  let made = 0;
  URL.createObjectURL = () => `blob:cards/${(made += 1)}`;
  for (const name of ["Dragon", "Griffin"]) {
    const url = await keepPicture(new TextEncoder().encode(name).buffer as ArrayBuffer, "image/png");
    await account.cards.add(customCard(name, name, { url, width: 1, height: 1 }, null, 0), () => Promise.resolve(null));
  }
  const view = render(<App library={library} account={account} />);
  return { account, view, user: userEvent.setup() };
}

it("prints saved cards without a deck", async () => {
  const { user, view } = await openWithCards();
  await user.click(await screen.findByRole("button", { name: "Account" }));
  await user.click(screen.getByRole("menuitem", { name: "My cards" }));
  await screen.findByRole("dialog", { name: "My cards" });
  const copies = await screen.findByLabelText("Copies of Dragon");
  expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Print without a deck" }));
  expect(screen.getByText("Set how many copies you want first.")).toBeTruthy();
  const { violations } = await axe.run(view.container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(violations).toEqual([]);
  await user.type(copies, "3");
  await user.type(screen.getByLabelText("Copies of Griffin"), "2");
  await user.click(screen.getByRole("button", { name: "Print 5 without a deck" }));
  expect(await screen.findByRole("dialog", { name: "Print this deck" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Custom cards, switch decks" })).toBeTruthy();
  expect(document.querySelector(".stats")?.textContent).toBe("5 cards · 1 page");
});

it("adds saved cards to the open deck in one step, and deletes them for good", async () => {
  await (await connect(memoryTables())).library.save(deck);
  history.replaceState(null, "", "/#deck=test");
  const { user, account } = await openWithCards();
  const open = async (): Promise<void> => {
    await user.click(await screen.findByRole("button", { name: "Add card" }));
    await user.click(screen.getByRole("menuitem", { name: "My cards" }));
  };
  const stats = () => document.querySelector(".stats")?.textContent;
  for (const total of ["5 cards · 1 page", "8 cards · 1 page"]) {
    await open();
    await user.type(await screen.findByLabelText("Copies of Dragon"), "2");
    await user.type(screen.getByLabelText("Copies of Griffin"), "1");
    await user.click(screen.getByRole("button", { name: "Add 3 to Test deck" }));
    await waitFor(() => expect(stats()).toBe(total));
  }
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(stats()).toBe("5 cards · 1 page");
  await open();
  await user.click(await screen.findByRole("button", { name: "Delete Dragon" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep" }));
  await user.click(screen.getByRole("button", { name: "Delete for good" }));
  await screen.findByText("Dragon deleted from My cards");
  expect((await account.cards.list()).map((c) => c.name)).toEqual(["Griffin"]);
});

it("saves a new custom card to My cards, unless the person says not to", async () => {
  vi.stubGlobal("Image", class {
    src = "";
    naturalWidth = 745;
    naturalHeight = 1040;
    decode = () => Promise.resolve();
  });
  await (await connect(memoryTables())).library.save(deck);
  history.replaceState(null, "", "/#deck=test");
  const { user, account } = await openWithCards();
  const add = async (name: string, keep: boolean): Promise<void> => {
    await user.click(await screen.findByRole("button", { name: "Add card" }));
    await user.click(screen.getByRole("menuitem", { name: "Custom card" }));
    await user.upload(screen.getByLabelText("Front image"), new File([name], `${name}.png`, { type: "image/png" }));
    await screen.findByRole("img", { name: "Front, as cut" });
    if (!keep) await user.click(screen.getByLabelText(/^Also save it to My cards/));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add card" }));
  };
  await add("Private", false);
  await add("Hydra", true);
  await screen.findByText("Hydra saved to My cards");
  expect((await account.cards.list()).map((c) => c.name).sort()).toEqual(["Dragon", "Griffin", "Hydra"]);
  isDown = true;
  await add("Offline", true);
  expect(await screen.findByText(/^Offline is in this deck, but not in My cards/)).toBeTruthy();
});
