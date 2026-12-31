import type { BleedStyle } from "./bleed";
import type { CardFace, CardRequest, CardTraits, CardVersion, DeckCard, Faces, Printing } from "./cards";
import type { Deck, DeckSource, Entry, PageLabel } from "./deck";
import { mapPrinted, type Printed } from "./printed";
import { STARTING_PAPERS, withSheet, type Papers } from "./papers";
import { CUT_MARK_COLORS, CUT_MARK_DISTANCES, CUT_MARK_STYLES, CUT_MARK_WIDTHS, CUTTING, type SheetSettings } from "./sheet";

/**
 * Decks as they are written down. Plain JSON with lasting ids and pictures kept apart under the hash
 * of their contents, so the same records work in a browser, a backup file or an online store.
 */
export interface SavedDeck {
  format: typeof FORMAT;
  id: string;
  /** Goes up by one with every save, which shows when two tabs change the same deck. */
  revision: number;
  /** ISO 8601 times. */
  createdAt: string;
  updatedAt: string;
  deck: Omit<Deck, "id">;
}

export interface Backup {
  /** The app's first name. It stays, so that backups made before the rename still open. */
  kind: "proxymoxy-backup";
  format: typeof FORMAT;
  createdAt: string;
  /** Null when the paper presets are still the starting ones. */
  papers: Papers | null;
  decks: SavedDeck[];
  /** Pictures as base64, by the hash of their contents. */
  pictures: Record<string, { type: string; data: string }>;
}

/** A custom card that is kept in an account, apart from any deck. */
export interface MyCard {
  format: typeof FORMAT;
  id: string;
  /** ISO 8601 time. */
  addedAt: string;
  name: string;
  faces: Faces;
  /** A small JPEG of the front as a data address, so a list does not need the full pictures. */
  thumb: string | null;
}

export const FORMAT = 1;

/** The address a saved deck uses for one of the person's own pictures. */
export const pictureAddress = (hash: string): string => `picture:${hash}`;
const PICTURE_ADDRESS = /^picture:([0-9a-f]{64})$/;
export const pictureHash = (url: string): string | null => PICTURE_ADDRESS.exec(url)?.[1] ?? null;

/** Something saved that this version cannot read. The message is shown as it is. */
export class SavedDataError extends Error {
  override name = "SavedDataError";
}

/** The person's own faces: custom cards and the card back. */
export function ownFaces(deck: Omit<Deck, "id">): CardFace[] {
  const custom = Object.values(deck.cards).flatMap(({ version }) => (version.status === "custom" ? [...version.faces] : []));
  return deck.cardBack ? [...custom, deck.cardBack] : custom;
}

/** Changes the address of each of the person's own pictures. */
export function mapOwnPictures<D extends Omit<Deck, "id">>(deck: D, address: (url: string) => string): D {
  const change = (face: CardFace): CardFace => ({
    ...face,
    previewUrl: address(face.previewUrl),
    printUrl: address(face.printUrl),
  });
  const cards = Object.fromEntries(
    Object.entries(deck.cards).map(([key, card]): [string, DeckCard] => {
      if (card.version.status !== "custom") return [key, card];
      const [front, back] = card.version.faces;
      const faces: Faces = back ? [change(front), change(back)] : [change(front)];
      return [key, { ...card, version: { status: "custom", faces } }];
    }),
  );
  return {
    ...deck,
    cards,
    cardBack: deck.cardBack && change(deck.cardBack),
    ...(deck.printed && { printed: mapPrinted(deck.printed, address) }),
  };
}

/* Reading. Saved data can be damaged, or edited by hand, so every part is checked. */

type Fields = Record<string, unknown>;

const damaged = (what: string): never => {
  throw new SavedDataError(`The saved data is damaged (${what}).`);
};

function fields(value: unknown, what: string): Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : damaged(what);
}

const text = (value: unknown, what: string): string => (typeof value === "string" ? value : damaged(what));
const flag = (value: unknown, what: string): boolean => (typeof value === "boolean" ? value : damaged(what));
const list = (value: unknown, what: string): unknown[] => (Array.isArray(value) ? value : damaged(what));

function whole(value: unknown, least: number, what: string): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least ? value : damaged(what);
}

function record<T>(value: unknown, what: string, read: (item: unknown, key: string) => T): Record<string, T> {
  return Object.fromEntries(Object.entries(fields(value, what)).map(([key, item]) => [key, read(item, key)]));
}

const optionalText = <K extends string>(from: Fields, key: K): Partial<Record<K, string>> =>
  from[key] === undefined ? {} : ({ [key]: text(from[key], key) } as Record<K, string>);

function time(value: unknown): string {
  const written = text(value, "time");
  return Number.isNaN(Date.parse(written)) ? damaged("time") : written;
}

/** Only Scryfall's addresses, so a changed backup file cannot send the browser anywhere else. */
function scryfallUrl(value: unknown): string {
  const url = text(value, "address");
  const { protocol, hostname } = URL.canParse(url) ? new URL(url) : { protocol: "", hostname: "" };
  return protocol === "https:" && /(^|\.)scryfall\.(com|io)$/.test(hostname) ? url : damaged("address");
}

function ownUrl(value: unknown): string {
  const url = text(value, "picture");
  return pictureHash(url) ? url : damaged("picture");
}

function readFace(value: unknown, readUrl: (url: unknown) => string): CardFace {
  const face = fields(value, "face");
  const { bleed } = face;
  if (bleed !== undefined && !(typeof bleed === "number" && bleed >= 0 && bleed <= 20)) damaged("bleed");
  return {
    name: text(face["name"], "face name"),
    previewUrl: readUrl(face["previewUrl"]),
    printUrl: readUrl(face["printUrl"]),
    ...(typeof bleed === "number" && { bleed }),
  };
}

function readFaces(value: unknown, readUrl: (url: unknown) => string): Faces {
  const [front, back, ...others] = list(value, "faces").map((face) => readFace(face, readUrl));
  if (!front || others.length > 0) return damaged("faces");
  return back ? [front, back] : [front];
}

function readTraits(value: unknown): CardTraits {
  const traits = fields(value, "traits");
  return { typeLine: text(traits["typeLine"], "traits"), fullArt: flag(traits["fullArt"], "traits") };
}

function readPrinting(value: unknown): Printing {
  const p = fields(value, "printing");
  return {
    scryfallId: text(p["scryfallId"], "printing"),
    name: text(p["name"], "printing"),
    setCode: text(p["setCode"], "printing"),
    setName: text(p["setName"], "printing"),
    collectorNumber: text(p["collectorNumber"], "printing"),
    scryfallUrl: scryfallUrl(p["scryfallUrl"]),
    borderColor: text(p["borderColor"], "printing"),
    lowResolution: flag(p["lowResolution"], "printing"),
    isBasicLand: flag(p["isBasicLand"], "printing"),
    ...(p["traits"] !== undefined && { traits: readTraits(p["traits"]) }),
    faces: readFaces(p["faces"], scryfallUrl),
  };
}

function readVersion(value: unknown): CardVersion {
  const version = fields(value, "version");
  switch (version["status"]) {
    case "exact":
    case "unconfirmed":
      return { status: version["status"], printing: readPrinting(version["printing"]) };
    case "custom":
      return { status: "custom", faces: readFaces(version["faces"], ownUrl) };
    case "missing":
      return { status: "missing", reason: text(version["reason"], "version") };
    case "blank": {
      const sides = version["sides"];
      return sides === "one-sided" || sides === "two-sided" ? { status: "blank", sides } : damaged("version");
    }
    default:
      return damaged("version");
  }
}

function readCard(value: unknown, key: string): DeckCard {
  const card = fields(value, "card");
  if (card["key"] !== key) damaged("card");
  const asked = fields(card["request"], "card");
  const request: CardRequest = {
    name: text(asked["name"], "card name"),
    ...optionalText(asked, "scryfallId"),
    ...optionalText(asked, "setCode"),
    ...optionalText(asked, "collectorNumber"),
  };
  const style = card["bleedStyle"];
  if (style !== undefined && style !== "extend" && style !== "mirror") damaged("bleed");
  return {
    key,
    request,
    version: readVersion(card["version"]),
    ...(card["picked"] === true && { picked: true }),
    ...(card["asCheckCard"] === true && { asCheckCard: true }),
    ...(card["keepOriginal"] === true && { keepOriginal: true }),
    ...(style !== undefined && { bleedStyle: style as BleedStyle }),
  };
}

function readEntry(value: unknown, cards: Deck["cards"]): Entry {
  const entry = fields(value, "entry");
  const cardKey = text(entry["cardKey"], "entry");
  if (!Object.hasOwn(cards, cardKey)) damaged("entry");
  return {
    id: text(entry["id"], "entry"),
    cardKey,
    quantity: whole(entry["quantity"], 1, "quantity"),
    pinnedPage: entry["pinnedPage"] === null ? null : whole(entry["pinnedPage"], 0, "page"),
    ...(entry["ownSheet"] === true && { ownSheet: true }),
  };
}

function readPageLabel(value: unknown): PageLabel {
  const label = fields(value, "page name");
  const sides = label["sides"];
  if (sides !== "one-sided" && sides !== "two-sided" && sides !== "mixed") return damaged("page name");
  return {
    sides,
    page: whole(label["page"], 0, "page name"),
    ...optionalText(label, "name"),
    ...optionalText(label, "group"),
  };
}

function readSource(value: unknown): DeckSource | null {
  if (value === null) return null;
  const source = fields(value, "source");
  // Links to Moxfield and MTGGoldfish worked for a while. Those decks came from a pasted list, so now they are one.
  if (source["site"] === "moxfield" || source["site"] === "mtggoldfish") return null;
  // Decks saved during that time have the number under another name.
  const archidektId = text(source["site"] === "archidekt" ? source["id"] : source["archidektId"], "source");
  if (!/^\d+$/.test(archidektId)) damaged("source");
  const leftOut = source["leftOut"];
  return {
    archidektId,
    copies: record(source["copies"], "source", (copies) => whole(copies, 0, "source")),
    ...(leftOut !== undefined && {
      leftOut: list(leftOut, "source").map((item) => {
        const group = fields(item, "source");
        return {
          name: text(group["name"], "source"),
          count: whole(group["count"], 1, "source"),
          included: flag(group["included"], "source"),
        };
      }),
    }),
  };
}

function readPrinted(value: unknown): Printed {
  const printed = fields(value, "printed");
  return { at: time(printed["at"]), copies: record(printed["copies"], "printed", (copies) => whole(copies, 1, "printed")) };
}

function checkFormat(value: Fields): void {
  const format = whole(value["format"], 1, "format");
  if (format > FORMAT) throw new SavedDataError("A newer version of ProxyCut saved this. Reload the page and try again.");
}

export function readSavedDeck(value: unknown): SavedDeck {
  const saved = fields(value, "deck");
  checkFormat(saved);
  const deck = fields(saved["deck"], "deck");
  const cards = record(deck["cards"], "cards", readCard);
  return {
    format: FORMAT,
    id: text(saved["id"], "id"),
    revision: whole(saved["revision"], 1, "revision"),
    createdAt: time(saved["createdAt"]),
    updatedAt: time(saved["updatedAt"]),
    deck: {
      name: text(deck["name"], "deck name"),
      cards,
      entries: list(deck["entries"], "entries").map((entry) => readEntry(entry, cards)),
      includeBasicLands: flag(deck["includeBasicLands"], "basic lands"),
      cardBack: deck["cardBack"] === null ? null : readFace(deck["cardBack"], ownUrl),
      notes: list(deck["notes"], "notes").map((note) => text(note, "notes")),
      source: readSource(deck["source"]),
      ...(deck["mixSides"] === true && { mixSides: true as const }),
      ...(deck["pageLabels"] !== undefined && { pageLabels: list(deck["pageLabels"], "page name").map(readPageLabel) }),
      ...(deck["printed"] !== undefined && { printed: readPrinted(deck["printed"]) }),
      ...(deck["isList"] === true && { isList: true as const }),
      ...(deck["named"] === true && { named: true as const }),
    },
  };
}

const MAX_THUMB = 100_000;

export function readMyCard(value: unknown): MyCard {
  const card = fields(value, "card");
  checkFormat(card);
  const { thumb } = card;
  const isThumb = typeof thumb === "string" && thumb.length <= MAX_THUMB && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(thumb);
  return {
    format: FORMAT,
    id: text(card["id"], "id"),
    addedAt: time(card["addedAt"]),
    name: text(card["name"], "card name"),
    faces: readFaces(card["faces"], ownUrl),
    thumb: thumb === null || isThumb ? thumb : damaged("small picture"),
  };
}

/** Reads sheet measurements, using the starting value for any that did not exist when they were saved. */
export function readSheet(value: unknown, starting: SheetSettings): SheetSettings {
  const sheet = withSavedDistance(withSavedMarks(fields(value, "measurements"), fillIn(value, starting) as SheetSettings), starting);
  if (!Object.hasOwn(CUTTING, sheet.cutting)) damaged("cutting");
  const { style, color, width, distance } = sheet.cutMarkLook;
  const known =
    Object.hasOwn(CUT_MARK_STYLES, style) &&
    Object.hasOwn(CUT_MARK_COLORS, color) &&
    Object.hasOwn(CUT_MARK_WIDTHS, width) &&
    Object.hasOwn(CUT_MARK_DISTANCES, distance);
  return known ? sheet : damaged("cut marks");
}

/** The two kinds of marks used to be switched on and off by themselves. Sheets with Cameo Marks were for the Cameo. */
function withSavedMarks({ cutting, cameoMarks, cutMarks }: Fields, sheet: SheetSettings): SheetSettings {
  if (cutting !== undefined || cameoMarks !== false) return sheet;
  return { ...sheet, cutting: "hand", cutMarkLook: { ...sheet.cutMarkLook, ...(cutMarks !== true && { style: "none" }) } };
}

/**
 * "Near the paper's edge" used to be the starting distance, saved as "auto" whether or not the person picked it.
 * Those sheets move to the starting distance of today. Anyone who picks it now has "edge" saved, which stays.
 */
function withSavedDistance(sheet: SheetSettings, starting: SheetSettings): SheetSettings {
  const saved: string = sheet.cutMarkLook.distance;
  return saved === "auto" ? { ...sheet, cutMarkLook: { ...sheet.cutMarkLook, distance: starting.cutMarkLook.distance } } : sheet;
}

function fillIn(value: unknown, starting: unknown): unknown {
  if (value === undefined) return starting;
  if (typeof starting === "object" && starting !== null) {
    const saved = fields(value, "measurements");
    return Object.fromEntries(Object.entries(starting).map(([key, inner]) => [key, fillIn(saved[key], inner)]));
  }
  return typeof value === typeof starting && (typeof value !== "number" || Number.isFinite(value))
    ? value
    : damaged("measurements");
}

export function readPapers(value: unknown, starting: SheetSettings): Papers {
  const papers = fields(value, "papers");
  const [first, ...others] = list(papers["list"], "papers").map((item) => {
    const paper = fields(item, "paper");
    return {
      id: text(paper["id"], "paper"),
      name: text(paper["name"], "paper"),
      notes: text(paper["notes"], "paper"),
      sheet: readSheet(paper["sheet"], starting),
      ...(paper["resting"] !== undefined && { resting: readSheet(paper["resting"], starting) }),
    };
  });
  if (!first) return damaged("papers");
  const all = [first, ...others];
  const activeId = text(papers["activeId"], "papers");
  if (new Set(all.map((p) => p.id)).size !== all.length || !all.some((p) => p.id === activeId)) damaged("papers");
  return { list: [first, ...others], activeId };
}

/** The first backups held one set of measurements instead of paper presets. */
function readBackupPapers(backup: Fields, starting: SheetSettings): Papers | null {
  if (backup["papers"]) return readPapers(backup["papers"], starting);
  return backup["sheet"] ? withSheet(STARTING_PAPERS, readSheet(backup["sheet"], starting)) : null;
}

export function readBackup(json: string, starting: SheetSettings): Backup {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    value = null;
  }
  const isBackup = typeof value === "object" && value !== null && "kind" in value && value.kind === "proxymoxy-backup";
  if (!isBackup) throw new SavedDataError("That file is not a ProxyCut backup.");
  const backup = fields(value, "backup");
  checkFormat(backup);
  return {
    kind: "proxymoxy-backup",
    format: FORMAT,
    createdAt: time(backup["createdAt"]),
    papers: readBackupPapers(backup, starting),
    decks: list(backup["decks"], "decks").map(readSavedDeck),
    pictures: record(backup["pictures"], "pictures", (item) => {
      const picture = fields(item, "picture");
      const type = text(picture["type"], "picture");
      return { type: /^image\/[\w.+-]+$/.test(type) ? type : damaged("picture"), data: text(picture["data"], "picture") };
    }),
  };
}
