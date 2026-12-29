import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/ui/App";
import { scryfallCard, twoFacedCard } from "./helpers";

const CARDS = [
  ...Array.from({ length: 9 }, (_, i) => scryfallCard(`Card ${i + 1}`, "tst", String(i + 1))),
  twoFacedCard("Day // Night", "tst", "20"),
  scryfallCard("Forest", "tst", "30", { type_line: "Basic Land — Forest" }),
];
const LIST = [...CARDS.map((c) => `1 ${c.name} (tst) ${c.collector_number}`), "1 Nobody (tst) 99"].join("\n");

beforeEach(() => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: CARDS })));
  // jsdom has no scrolling or modal dialogs. Real browsers are checked separately.
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function loadDeck() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByLabelText("Archidekt link or decklist"));
  await user.paste(LIST);
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  await screen.findByRole("heading", { name: "Cards by page" });
  return user;
}

const names = (nodes: HTMLElement[]): (string | null)[] => nodes.map((n) => n.getAttribute("aria-label") ?? n.textContent);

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
    .map((page) => names(within(page).getAllByRole("button")));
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

it("moves a card to another page and keeps focus on it", async () => {
  const user = await loadDeck();
  await user.click(screen.getByRole("button", { name: "Move Card 1 to another page" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Page 2" }));
  const { list, previews } = bothViews();
  expect(list[1]).toContain("Card 1");
  expect(previews).toEqual(list);
  expect(document.activeElement?.textContent).toContain("Card 1");
});

it("adds copies, and basic lands only when asked", async () => {
  const user = await loadDeck();
  expect(bothViews().list.flat()).not.toContain("Forest");
  await user.click(screen.getByRole("checkbox", { name: "Print basic lands (1)" }));
  expect(bothViews().list.flat()).toContain("Forest");
  await user.click(screen.getByRole("button", { name: "One more Card 1" }));
  expect(bothViews().previews[0]?.slice(0, 2)).toEqual(["Card 1", "Card 1"]);
});

it("leaves a slot empty and says why when a version is missing", async () => {
  await loadDeck();
  expect(screen.getByText(/Needs a version. Scryfall has no card TST 99/)).toBeTruthy();
});

it("warns when a measurement does not work, and can reset it", async () => {
  const user = await loadDeck();
  await user.click(screen.getByText("Sheet measurements"));
  const gap = screen.getByLabelText("Gap between cards");
  await user.clear(gap);
  await user.type(gap, "30{Enter}");
  expect(screen.getByText(/do not fit on the paper/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Reset measurements" }));
  expect(screen.queryByText(/do not fit on the paper/)).toBeNull();
});

it("offers the printer setup before any deck is loaded", async () => {
  render(<App />);
  await userEvent.setup().click(screen.getByText("Test sheet"));
  expect(screen.getByText(/255.75 mm wide and 177.25 mm high/)).toBeTruthy();
});

it("explains a failed load and puts focus back in the box", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  expect((await screen.findByText(/Paste an Archidekt deck link/)).getAttribute("role")).toBe("alert");
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
});

it("has no accessibility problems axe can find", async () => {
  await loadDeck();
  // Colour contrast needs a real browser, so it is checked there.
  const { violations } = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});
