import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STARTING_PAPERS, withPaper } from "../src/core/papers";
import { createLibrary } from "../src/storage/library";
import { isArriving, NEW_ADDRESS, OLD_ADDRESS, receiveDecks, sendDecks } from "../src/storage/move";
import { App } from "../src/ui/App";
import { memoryTables, testDeck } from "./helpers";

/** Two pages at two addresses. Both listen on the test's one window, so each message says who sent it. */
let oldPage: Window;
let newPage: Window;
const pageAt = (): Window => {
  const frame = document.body.appendChild(document.createElement("iframe"));
  if (!frame.contentWindow) throw new Error("The frame has no window");
  return frame.contentWindow;
};
const say = (source: Window, origin: string, data: unknown): boolean => window.dispatchEvent(new MessageEvent("message", { source, origin, data }));

beforeEach(() => {
  oldPage = pageAt();
  newPage = pageAt();
  newPage.postMessage = ((data: unknown, target: string) => {
    if (target === NEW_ADDRESS) queueMicrotask(() => say(oldPage, OLD_ADDRESS, data));
  }) as Window["postMessage"];
  oldPage.postMessage = ((data: unknown, target: string) => {
    if (target === OLD_ADDRESS) queueMicrotask(() => say(newPage, NEW_ADDRESS, data));
  }) as Window["postMessage"];
  vi.stubGlobal("opener", oldPage);
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const deck = testDeck([{ key: "a", quantity: 2 }]);

it("brings decks and print settings, leaves the old ones, and adds nothing twice", async () => {
  const here = createLibrary(memoryTables());
  const there = createLibrary(memoryTables());
  await here.save(deck);
  await here.savePapers(withPaper(STARTING_PAPERS, { notes: "Mine" }));
  const open = vi.spyOn(window, "open").mockReturnValue(newPage);

  const move = async () => {
    const sent = sendDecks(here);
    return Promise.all([sent, receiveDecks(there)]);
  };
  expect(await move()).toEqual([{ added: 1, alreadyHere: 0 }, { added: 1, alreadyHere: 0 }]);
  expect(open).toHaveBeenCalledWith("https://proxycut.com/#bring-decks", "_blank");
  expect((await there.recent()).map((d) => d.name)).toEqual(["Test deck"]);
  expect((await there.papers()).list[0].notes).toBe("Mine");
  expect(await here.recent()).toHaveLength(1);
  expect((await move())[0]).toEqual({ added: 0, alreadyHere: 1 });
});

it("takes decks only from the page that opened it, at the old address", async () => {
  history.replaceState(null, "", "/#bring-decks");
  expect(isArriving()).toBe(true);
  const from = createLibrary(memoryTables());
  await from.save(deck);
  const decks = { kind: "decks", file: await from.backup(null) };
  const there = createLibrary(memoryTables());
  const arrival = receiveDecks(there);
  expect(isArriving()).toBe(false);
  say(oldPage, "https://example.com", decks);
  say(newPage, OLD_ADDRESS, decks);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(await there.recent()).toEqual([]);
  say(oldPage, OLD_ADDRESS, decks);
  expect(await arrival).toEqual({ added: 1, alreadyHere: 0 });
});

it("says on both sides when the decks cannot be saved", async () => {
  const there = createLibrary(memoryTables());
  vi.spyOn(there, "restore").mockRejectedValue(new Error("full"));
  vi.spyOn(window, "open").mockReturnValue(newPage);
  const sent = sendDecks(createLibrary(memoryTables()));
  const [here, arrival] = await Promise.allSettled([sent, receiveDecks(there)]);
  expect(here).toMatchObject({ status: "rejected", reason: { message: "The new page could not save your decks." } });
  expect(arrival.status).toBe("rejected");
});

it("stops waiting for a page that never answers", async () => {
  vi.useFakeTimers();
  vi.spyOn(window, "open").mockReturnValue(newPage);
  const sent = expect(sendDecks(createLibrary(memoryTables()))).rejects.toThrow("The new page did not answer");
  await vi.advanceTimersByTimeAsync(30_000);
  await sent;
});

it("shows the new address on the old one only, and says when the browser blocks the page", async () => {
  const library = createLibrary(memoryTables());
  const { unmount } = render(<App library={library} />);
  await screen.findByRole("button", { name: "Get Deck" });
  expect(screen.queryByText(/ProxyCut is now at/)).toBeNull();
  unmount();

  vi.spyOn(window, "open").mockReturnValue(null);
  const view = render(<App library={library} oldDecks={library} />);
  expect((await screen.findByRole("link", { name: "Go to proxycut.com" })).getAttribute("href")).toBe(NEW_ADDRESS);
  await userEvent.setup().click(screen.getByRole("button", { name: "Copy my decks to proxycut.com" }));
  expect(await screen.findByText(/^Your browser blocked the new page/)).toBeTruthy();
  const { violations } = await axe.run(view.container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(violations).toEqual([]);
});
