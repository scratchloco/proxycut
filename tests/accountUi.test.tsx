import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STARTING_PAPERS, withPaper } from "../src/core/papers";
import { connect } from "../src/storage/account";
import { createLibrary } from "../src/storage/library";
import type { Tables } from "../src/storage/tables";
import { App } from "../src/ui/App";
import { accountServer } from "./accountServer";
import { memoryTables, testDeck } from "./helpers";

let who: string | null;
let isDown: boolean;
beforeEach(async () => {
  who = "casper@example.com";
  isDown = false;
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

it("says nothing about accounts where they are not set up", async () => {
  render(<App library={createLibrary(memoryTables())} />);
  await screen.findByRole("button", { name: "Get Deck" });
  expect(screen.queryByRole("link", { name: "Log in" })).toBeNull();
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
  const name = screen.getByLabelText("Deck name");
  await user.clear(name);
  await user.type(name, "After");
  await user.tab();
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
  await user.click(screen.getByRole("menuitem", { name: "All saved decks" }));
  expect(await screen.findByRole("dialog", { name: "Decks" })).toBeTruthy();
});
