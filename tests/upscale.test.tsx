import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pixels } from "../src/core/bleed";
import { changeDeck } from "../src/core/deck";
import { paginate } from "../src/core/pagination";
import { artKey, placeCards } from "../src/core/printPlan";
import { cardStatuses, isCardSettled, picturesToUpscale } from "../src/core/upscale";
import { crc32, makeZip } from "../src/core/zip";
import { createLibrary } from "../src/storage/library";
import type { Tables } from "../src/storage/tables";
import { App } from "../src/ui/App";
import { saveCuttingAnswer } from "../src/ui/cuttingAnswer";
import { saveView } from "../src/ui/view";
import { UpscaleMark } from "../src/ui/UpscaleMark";
import { readFileSync } from "node:fs";
import { winky } from "../src/upscale/winky";
import { EngineError, halvesToFloats, looksAlike, startEngine } from "../src/upscale/engine";
import { memoryTables, scryfallCard, testDeck } from "./helpers";

vi.mock("../src/upscale/engine", async (original) => ({
  ...(await original<typeof import("../src/upscale/engine")>()),
  canUpscale: () => true,
  startEngine: vi.fn(),
}));
// jsdom cannot read or write pictures. Real browsers are checked separately.
vi.mock("../src/upscale/pictures", () => ({
  loadOriginal: (face: { printUrl: string }) =>
    face.printUrl.includes("tst-3") ? Promise.reject(new Error("broken")) : Promise.resolve(new Blob(["art"])),
  readyToUpscale: (_: Blob, face: { printUrl: string }) =>
    Promise.resolve(face.printUrl.includes("tst-2") ? null : { width: 1, height: 1, data: new Uint8ClampedArray(4) }),
  toJpeg: () => Promise.resolve(new Blob(["larger art"])),
  fromOtherApp: () => Promise.resolve(new Blob(["art from Upscayl"])),
}));

const CARDS = [1, 2, 3].map((n) => scryfallCard(`Card ${n}`, "tst", String(n)));
let tables: Tables;

beforeEach(() => {
  tables = memoryTables();
  localStorage.clear();
  // The question for new people has its own tests, in cuttingQuestion.test.tsx.
  saveCuttingAnswer("answered");
  // The Simple view, where new people start, has its own tests in view.test.tsx.
  saveView("advanced");
  history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ data: CARDS })));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  URL.createObjectURL = () => "blob:art";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  vi.mocked(startEngine).mockResolvedValue({ upscale: (picture) => Promise.resolve(picture), close: () => undefined });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function loadDeck() {
  const user = userEvent.setup();
  render(<App library={createLibrary(tables)} />);
  await user.click(await screen.findByRole("button", { name: "Paste a decklist instead" }));
  await user.click(screen.getByLabelText("Archidekt link or decklist"));
  await user.paste(CARDS.map((c) => `1 ${c.name} (tst) ${c.collector_number}`).join("\n"));
  await user.click(screen.getByRole("button", { name: "Load deck" }));
  await screen.findByRole("heading", { name: "Cards by page" });
  return user;
}

const closeDialog = async () => {
  screen.getByRole("dialog").dispatchEvent(new Event("close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};

describe("upscaling a deck", () => {
  it("marks every card, keeps finished pictures after a reload, and lets one keep its original", async () => {
    const user = await loadDeck();
    expect(screen.getByText("3/8 slots")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Print / Export PDF" }));
    expect(screen.getByText(/3 pictures are not upscaled/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "upscale them first" }));
    await user.click(screen.getByRole("button", { name: "Upscale 3 pictures" }));
    await screen.findByRole("button", { name: "Upscale 1 picture" });
    await closeDialog().catch(() => undefined);
    await closeDialog();

    expect(screen.getByText("3/8 slots, 2 upscaled")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Already sharp, compare art of Card 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upscaling failed, compare art of Card 3" })).toBeTruthy();
    const preview = within(screen.getByRole("group", { name: "Cards on page 1" }));
    expect(preview.getByRole("button", { name: "Card 1" }).title).toBe("Upscaled");

    await user.click(screen.getByRole("checkbox", { name: "Only show cards that are not upscaled" }));
    expect(screen.queryByText("Card 1", { selector: ".card-name" })).toBeNull();
    expect(screen.getByText("Card 3", { selector: ".card-name" })).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: "Only show cards that are not upscaled" }));

    await screen.findByText("Saved");
    cleanup();
    render(<App library={createLibrary(tables)} />);
    await user.click(await screen.findByRole("button", { name: "Upscaled, compare art of Card 1" }));
    expect(await screen.findByAltText("Upscaled art on the right")).toBeTruthy();
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.click(screen.getByRole("checkbox", { name: "Print the original art for this card" }));
    await closeDialog();
    expect(screen.getByRole("button", { name: "Original kept, compare art of Card 1" })).toBeTruthy();
  });

  it("upscales one card from its page, and lines up selected cards behind it", async () => {
    let finish = (): void => undefined;
    vi.mocked(startEngine).mockResolvedValue({
      upscale: (picture, _, onProgress) => {
        onProgress?.(0.5);
        return new Promise((resolve) => (finish = () => resolve(picture)));
      },
      close: () => undefined,
    });
    const user = await loadDeck();
    const preview = within(screen.getByRole("group", { name: "Cards on page 1" }));
    await user.click(preview.getByRole("button", { name: "Upscale Card 1" }));
    expect(await preview.findByText("50%")).toBeTruthy();
    expect(preview.queryByRole("button", { name: "Upscale Card 1" })).toBeNull();
    expect(document.activeElement).toBe(preview.getByRole("button", { name: "Card 1" }));

    await user.click(screen.getByRole("button", { name: "Select several cards" }));
    await user.click(screen.getByRole("checkbox", { name: "Card 1" }));
    await user.click(screen.getByRole("checkbox", { name: "Card 2" }));
    const bar = within(screen.getByRole("region", { name: "Selected cards" }));
    await user.click(bar.getByRole("button", { name: "Upscale" }));
    expect(preview.getByText("Waiting")).toBeTruthy();
    expect(bar.getByRole("button", { name: "Upscale" }).getAttribute("aria-disabled")).toBe("true");

    finish();
    await screen.findByText("3/8 slots, 2 upscaled");
    expect(vi.mocked(startEngine)).toHaveBeenCalledTimes(1);
    expect(preview.getByRole("button", { name: "Upscale Card 3" })).toBeTruthy();
  });

  it("says why on the main screen when a single card cannot be upscaled", async () => {
    vi.mocked(startEngine).mockRejectedValue(new EngineError("This browser cannot upscale."));
    const user = await loadDeck();
    await user.click(screen.getByRole("button", { name: "Upscale Card 1" }));
    expect((await screen.findByText("This browser cannot upscale.")).getAttribute("role")).toBe("alert");
    expect(screen.getByRole("button", { name: "Upscale Card 1" })).toBeTruthy();
  });

  it("says why it cannot upscale and leaves the cards as they were", async () => {
    vi.mocked(startEngine).mockRejectedValue(new EngineError("This browser cannot upscale."));
    const user = await loadDeck();
    await user.click(screen.getByRole("button", { name: "Upscale art" }));
    await user.click(screen.getByRole("button", { name: "Upscale 3 pictures" }));
    expect(await screen.findByText("This browser cannot upscale.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upscale 3 pictures" }).getAttribute("aria-disabled")).toBe("false");
  });

  it("tries again with simpler numbers when the graphics chip fails", async () => {
    vi.mocked(startEngine).mockResolvedValueOnce({ upscale: () => Promise.reject(new Error("noise")), close: () => undefined });
    const user = await loadDeck();
    await user.click(screen.getByRole("button", { name: "Not upscaled, compare art of Card 1" }));
    await user.click(screen.getByRole("button", { name: "Upscale this card" }));
    expect(await screen.findByAltText("Upscaled art on the right")).toBeTruthy();
    expect(vi.mocked(startEngine)).toHaveBeenLastCalledWith("general", ["f32"]);
  });

  it("matches pictures from Upscayl by the code in their names", async () => {
    const saved: { name: string }[] = [];
    HTMLAnchorElement.prototype.click = function () {
      saved.push({ name: this.download });
    };
    const user = await loadDeck();
    await user.click(screen.getByRole("button", { name: "Upscale art" }));
    const { pictureCode } = await import("../src/storage/upscaled");
    const code = await pictureCode({ name: "", previewUrl: "", printUrl: "https://cards.scryfall.io/tst-1.png" });
    const file = (name: string) => new File(["x"], name, { type: "image/png" });
    await user.upload(screen.getByLabelText("Add upscaled pictures"), [file(`card-1-${code}_upscayl_4x.png`), file("holiday.png")]);
    expect(await screen.findByText(/^1 picture added. 1 file was skipped/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upscale 2 pictures" })).toBeTruthy();
  });
});

describe("choosing an upscaler", () => {
  const openChoice = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(screen.getByRole("button", { name: /^Upscaler/ }));
  };

  const upscaleCard1 = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Upscale Card 1" }));
    await screen.findByText("3/8 slots, 1 upscaled");
  };

  it("changes nothing in the deck until it is started over, which can be undone", async () => {
    const user = await loadDeck();
    await upscaleCard1(user);
    await openChoice(user);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Smooth art" }).checked).toBe(true);
    expect(screen.queryByRole("button", { name: /^Start this deck over/ })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Crisp text" }));
    expect(screen.getByText(/^1 picture in this deck was upscaled with Smooth art. If you start over, 1 picture will need/)).toBeTruthy();
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    expect(screen.getByText("3/8 slots, 1 upscaled")).toBeTruthy();
    expect(screen.getByText("Smooth art", { selector: ".tag" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Start this deck over with Crisp text" }));
    expect(await screen.findByText("3/8 slots")).toBeTruthy();
    const undo = await screen.findByRole("button", { name: "Undo starting over" });
    expect(document.activeElement).toBe(undo);
    await user.click(undo);
    expect(await screen.findByText("3/8 slots, 1 upscaled")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start this deck over with Crisp text" }));

    await user.click(screen.getByRole("button", { name: "Start this deck over with Crisp text" }));
    await closeDialog();
    await upscaleCard1(user);
    expect(vi.mocked(startEngine)).toHaveBeenLastCalledWith("winky");
    expect(screen.queryByText("Smooth art", { selector: ".tag" })).toBeNull();

    // Both pictures are kept, so going back needs no work.
    await openChoice(user);
    await user.click(screen.getByRole("radio", { name: "Smooth art" }));
    expect(screen.getByText(/If you start over, 1 picture that Smooth art made before comes back. Nothing/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Start this deck over with Smooth art" }));
    await screen.findByRole("button", { name: "Undo starting over" });
    expect(screen.getByText("3/8 slots, 1 upscaled")).toBeTruthy();
    expect(vi.mocked(startEngine)).toHaveBeenCalledTimes(2);
  });

  it("remembers the choice and whose picture is in use", async () => {
    const user = await loadDeck();
    await upscaleCard1(user);
    await openChoice(user);
    await user.click(screen.getByRole("radio", { name: "Crisp text" }));
    await closeDialog();
    await user.click(screen.getByRole("button", { name: "Upscaled, compare art of Card 1" }));
    expect(screen.getByText("This picture was upscaled with Smooth art.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Redo with Crisp text" }));
    expect(await screen.findByText("This picture was upscaled with Crisp text.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Redo with Crisp text" })).toBeNull();
    await closeDialog();

    await screen.findByText("Saved");
    cleanup();
    render(<App library={createLibrary(tables)} />);
    await user.click(await screen.findByRole("button", { name: "Upscaled, compare art of Card 1" }));
    expect(screen.getByText("This picture was upscaled with Crisp text.")).toBeTruthy();
    await closeDialog();
    await openChoice(user);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Crisp text" }).checked).toBe(true);
  });

  it("keeps the picture a card had when redoing it fails", async () => {
    const user = await loadDeck();
    await upscaleCard1(user);
    await openChoice(user);
    await user.click(screen.getByRole("radio", { name: "Crisp text" }));
    await closeDialog();
    vi.mocked(startEngine).mockResolvedValue({ upscale: () => Promise.reject(new Error("noise")), close: () => undefined });
    await user.click(screen.getByRole("button", { name: "Upscaled, compare art of Card 1" }));
    await user.click(screen.getByRole("button", { name: "Redo with Crisp text" }));
    expect(await screen.findByText("Could not upscale Card 1 again. It keeps the picture it had.")).toBeTruthy();
    expect(screen.getByText("This picture was upscaled with Smooth art.")).toBeTruthy();
  });

  it("waits until upscaling is finished", async () => {
    let finish = (): void => undefined;
    vi.mocked(startEngine).mockResolvedValue({
      upscale: (picture) => new Promise((resolve) => (finish = () => resolve(picture))),
      close: () => undefined,
    });
    const user = await loadDeck();
    await user.click(screen.getByRole("button", { name: "Upscale Card 1" }));
    await openChoice(user);
    await user.click(screen.getByRole("radio", { name: "Crisp text" }));
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Smooth art" }).checked).toBe(true);
    expect(screen.getByText(/^Pictures are being upscaled/)).toBeTruthy();
    finish();
    await waitFor(() => expect(screen.queryByText(/^Pictures are being upscaled/)).toBeNull());
    await user.click(screen.getByRole("radio", { name: "Crisp text" }));
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Crisp text" }).checked).toBe(true);
  });

  it("can be reached from the upscaling window, which names the model in use", async () => {
    const user = await loadDeck();
    await user.click(screen.getByRole("button", { name: "Upscale art" }));
    expect(screen.getByText(/Real-ESRGAN/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Change upscaler" }));
    await user.click(screen.getByRole("radio", { name: "Crisp text" }));
    await closeDialog();
    await user.click(screen.getByRole("button", { name: "Upscale art" }));
    expect(screen.getByText(/WinkyUpscaler 2/).querySelector("a")?.getAttribute("href")).toBe("/winky-model-license.txt");
  });

  it("prints the picture that is in use, or the original if there is none", async () => {
    const { upscaled } = createLibrary(tables);
    const face = { name: "a", previewUrl: "", printUrl: "https://cards.scryfall.io/a.png" };
    await upscaled.put(face, new Blob(["one"]), "general");
    await upscaled.switchTo(face, "winky");
    expect(await upscaled.get(face)).toBeNull();
    await upscaled.put(face, new Blob(["three"]), "winky");
    const later = createLibrary(tables).upscaled;
    expect((await later.get(face))?.size).toBe(5);
    expect(await later.list()).toEqual(new Map([[face.printUrl, { sharp: false, uses: "winky", has: ["general", "winky"] }]]));
    await later.switchTo(face, "general");
    expect((await later.get(face))?.size).toBe(3);
  });
});

describe("finished pictures", () => {
  const face = (n: string) => ({ name: n, previewUrl: "", printUrl: `https://cards.scryfall.io/${n}.png` });

  it("are deleted with the last deck that uses them", async () => {
    const library = createLibrary(tables);
    const deck = testDeck([{ key: "a", quantity: 1 }]);
    await library.save(deck);
    const [used] = picturesToUpscale(paginate(deck, 8), null);
    if (!used) throw new Error("The deck has no pictures");
    await library.upscaled.put(used.face, new Blob(["a"]), "general");
    await library.upscaled.put(used.face, new Blob(["a"]), "winky");
    await library.upscaled.put(face("gone"), new Blob(["b"]), "general");
    await library.upscaled.put(face("gone"), new Blob(["b"]), "winky");
    await library.upscaled.markSharp(face("gone-too"));
    await library.tidy();
    expect(await tables.keys("upscaled")).toEqual([used.face.printUrl, `winky ${used.face.printUrl}`, `uses winky ${used.face.printUrl}`]);
  });

  it("still work until the page closes when there is no room to save them", async () => {
    tables.put = () => Promise.reject(new DOMException("", "QuotaExceededError"));
    const { upscaled } = createLibrary(tables);
    expect(await upscaled.put(face("a"), new Blob(["abc"]), "winky")).toBe(false);
    expect((await upscaled.get(face("a")))?.size).toBe(3);
  });
});

it("prints the original of a card that keeps it, and drops that choice with the art", () => {
  const deck = testDeck([{ key: "a", quantity: 1 }]);
  const kept = changeDeck(deck, { type: "keep-original", cardKey: "a", on: true }, 8);
  const [page] = paginate(kept, 8);
  const card = kept.cards["a"];
  const printing = card?.version.status === "exact" ? card.version.printing : null;
  const art = page && placeCards(page, "front", 4, null)[0]?.art;
  if (!card || !printing || !art) throw new Error("The test deck has no art");
  expect(artKey(art)).toMatch(/^original /);
  expect(cardStatuses(card, () => "none")).toEqual(["original"]);
  expect(isCardSettled(card, () => "none")).toBe(true);
  expect(picturesToUpscale(paginate(kept, 8), null)).toEqual([]);

  const other = { ...printing, faces: [{ ...printing.faces[0], printUrl: "https://cards.scryfall.io/new.png" }] as const };
  const swapped = changeDeck(kept, { type: "pick-version", cardKey: "a", printing: other }, 8);
  expect(swapped.cards["a"]?.keepOriginal).toBeUndefined();
  expect(changeDeck(kept, { type: "keep-original", cardKey: "a", on: false }, 8).cards["a"]?.keepOriginal).toBeUndefined();
});

it("marks art with a wand and a check or an x, and keeps the wand off a failure", () => {
  const { container } = render(
    <>
      <UpscaleMark status="upscaled" />
      <UpscaleMark status="none" />
      <UpscaleMark status="failed" />
    </>,
  );
  const marks = [...container.querySelectorAll(".upscale-mark")];
  expect(marks.map((mark) => mark.querySelector(".wand") !== null)).toEqual([true, true, false]);
  expect(new Set(marks.map((mark) => mark.lastElementChild?.getAttribute("d"))).size).toBe(3);
});

describe("engine checks", () => {
  it("read every weight in the second model's file, and no more", async () => {
    const planFor = await winky.prepare(() => Promise.resolve({} as GPUComputePipeline), "f16");
    const { steps, buffers } = planFor(304, 304);
    const last = steps.at(-1);
    const bytes = readFileSync("src/upscale/winky.bin").byteLength;
    // The last layer has 4 x 4 positions, two groups in, one group out, and a bias.
    expect(((last?.start ?? 0) + 16 * 2 * 4 + 1) * 8).toBe(bytes);
    // Phones only allow so much in one buffer.
    expect(Math.max(...Object.values(buffers))).toBeLessThan(128 * 2 ** 20);
  });

  const picture = (size: number, value: (x: number, y: number) => number): Pixels => ({
    width: size,
    height: size,
    data: Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => value((i >> 2) % size, Math.floor((i >> 2) / size))),
  });

  it("accept a picture without its printed dots, and refuse noise or black", () => {
    const dots = picture(64, (x, y) => ((x + y) % 2 ? 180 : 60));
    expect(looksAlike(dots, picture(128, () => 120))).toBe(true);
    expect(looksAlike(dots, picture(128, () => 0))).toBe(false);
  });

  it("read 16-bit floats", () => {
    expect([...halvesToFloats(Uint16Array.of(0x3c00, 0xc000, 0x3555, 0x0001, 0x8000))]).toEqual([1, -2, 0.333251953125, 2 ** -24, -0]);
  });
});

it("makes a ZIP with a correct checksum and sizes", async () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  const zip = await makeZip([{ name: "a.txt", content: new Blob(["hello"]) }]);
  expect(zip.size).toBe(30 + 5 + 5 + 46 + 5 + 22);
});
