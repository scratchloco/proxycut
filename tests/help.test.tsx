import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLibrary } from "../src/storage/library";
import { App } from "../src/ui/App";
import { saveCuttingAnswer } from "../src/ui/cuttingAnswer";
import { deckSteps, hasSeenTour, placeText } from "../src/ui/tourSteps";
import { saveView, type View } from "../src/ui/view";
import { memoryTables, scryfallCard } from "./helpers";

beforeEach(() => {
  localStorage.clear();
  saveCuttingAnswer("answered");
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

async function openApp() {
  const user = userEvent.setup();
  render(<App library={createLibrary(memoryTables())} />);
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

const problems = async (): Promise<unknown[]> =>
  (await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations;

const click = (user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> =>
  user.click(within(screen.getByRole("dialog")).getByRole("button", { name }));

it.each<View>(["simple", "advanced"])("starts the tour on the opening page, and goes on once a deck is open, in the %s view", async (view) => {
  saveView(view);
  const steps = deckSteps(view);
  const user = await openApp();
  await user.click(screen.getByRole("button", { name: "Take the tour" }));
  expect(screen.getByRole("dialog", { name: "Start with a deck" })).toBeTruthy();
  expect(await problems()).toEqual([]);
  await click(user, "Next");
  await click(user, "Got it");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText("Archidekt deck link"));
  expect(hasSeenTour()).toBe(false);

  await pasteDeck(user);
  for (const [i, { title, target, text }] of steps.entries()) {
    const heading = screen.getByRole("heading", { name: title });
    expect(screen.getByText(text)).toBeTruthy();
    // Each step has something to point at.
    expect(document.querySelector(target), title).toBeTruthy();
    if (i > 0) expect(document.activeElement).toBe(heading);
    expect(await problems()).toEqual([]);
    await click(user, i === steps.length - 1 ? "Got it" : "Next");
  }
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Help" }));
  expect(hasSeenTour()).toBe(true);
  expect(screen.queryByRole("button", { name: "Take the tour" })).toBeNull();
});

it("offers the tour with the first deck, until it is dismissed or skipped", async () => {
  const user = await openApp();
  await pasteDeck(user);
  // It never starts by itself.
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Take the tour" }));
  await click(user, "Next");
  await click(user, "Back");
  await click(user, "Skip tour");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("New to ProxyCut?")).toBeNull();

  cleanup();
  localStorage.clear();
  saveCuttingAnswer("answered");
  history.replaceState(null, "", "/");
  const again = await openApp();
  await pasteDeck(again);
  await again.click(screen.getByRole("button", { name: "Dismiss the tour" }));
  expect(screen.queryByText("New to ProxyCut?")).toBeNull();
  expect(hasSeenTour()).toBe(true);
});

it.each<View>(["simple", "advanced"])("opens every help topic, and plays the tour again from there, in the %s view", async (view) => {
  saveView(view);
  const user = await openApp();
  await pasteDeck(user);
  await user.click(screen.getByRole("button", { name: "Dismiss the tour" }));
  await user.click(screen.getByRole("button", { name: "Hide card list" }));
  await user.click(screen.getByRole("button", { name: "Help" }));
  const help = within(screen.getByRole("dialog", { name: "Help" }));
  expect(await problems()).toEqual([]);
  const topics = help.getAllByRole("listitem").map((item) => item.textContent.trim());
  expect(topics).toHaveLength(10);
  for (const topic of topics) {
    await user.click(help.getByRole("button", { name: topic }));
    expect(help.getByRole("heading", { level: 2, name: topic })).toBeTruthy();
    expect(await problems()).toEqual([]);
    await user.click(help.getByRole("button", { name: "Back to Help" }));
  }
  await user.click(help.getByRole("button", { name: "Take the tour" }));
  expect(screen.getByRole("dialog", { name: "Your cards" })).toBeTruthy();
  // The first step is about the list, so it has to be there.
  expect(screen.getByRole("button", { name: "Hide card list" })).toBeTruthy();
});

it("goes from a help topic to the setting it is about", async () => {
  const user = await openApp();
  await user.click(screen.getByRole("button", { name: "Help" }));
  await click(user, "Make art sharper");
  // There is no art to upscale yet.
  expect(screen.queryByRole("button", { name: "Open Upscale art" })).toBeNull();
  await click(user, "Back to Help");
  await click(user, "Cut by hand");
  await click(user, "Open print format settings");
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy());
  expect(screen.getByRole("heading", { name: "Print format" })).toBeTruthy();
});

it("places the text of a step beside what it is about, and always on the screen", () => {
  const text = { width: 340, height: 180 };
  const screenSize = { width: 1280, height: 800 };
  expect(placeText({ top: 8, left: 1200, width: 40, height: 40 }, text, screenSize)).toEqual({ top: 62, left: 926 });
  expect(placeText({ top: 700, left: 500, width: 40, height: 40 }, text, screenSize).top).toBe(506);
  expect(placeText({ top: 6, left: 6, width: 440, height: 788 }, text, screenSize).left).toBe(460);
  expect(placeText({ top: 6, left: 460, width: 814, height: 788 }, text, screenSize).left).toBe(106);
  // Nothing is free around something that fills a phone.
  expect(placeText({ top: 6, left: 6, width: 378, height: 832 }, text, { width: 390, height: 844 })).toEqual({ top: 650, left: 25 });
  expect(placeText(null, text, screenSize)).toEqual({ top: 310, left: 470 });
});
