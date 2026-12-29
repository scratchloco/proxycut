/**
 * The deck sites whose links ProxyMoxy recognizes. A new site needs an entry here, and one that lets
 * ProxyMoxy fetch its decks also needs a reader in `src/import`.
 */
export type SiteId = "archidekt" | "moxfield" | "mtggoldfish";

/** One deck on a deck site. */
export interface DeckLink {
  site: SiteId;
  /** What the site calls the deck. */
  id: string;
}

/** How the person copies a deck that ProxyMoxy may not fetch. */
export interface CopySteps {
  /** The first step, which is a link. */
  label: string;
  url: string;
  /** What comes between opening the link and pasting the list. */
  then: string;
  /** The site hands over a file, not text to paste. */
  isFile: boolean;
}

interface DeckSite {
  name: string;
  /** The id in a link to a deck, or null when the text is not one. */
  readId: (text: string) => string | null;
  url: (id: string) => string;
  /** Null when ProxyMoxy can fetch the deck itself. */
  copySteps: ((id: string) => CopySteps) | null;
}

const ARCHIDEKT = /^(?:https?:\/\/)?(?:www\.)?archidekt\.com\/(?:api\/)?decks\/(\d{1,12})(?:[/?#]\S*)?$/i;
// Shorter words are other pages, such as moxfield.com/decks/public.
const MOXFIELD = /^(?:https?:\/\/)?(?:www\.)?moxfield\.com\/decks\/([\w-]{10,40})(?:[/?#]\S*)?$/i;
const GOLDFISH = /^(?:https?:\/\/)?(?:www\.)?mtggoldfish\.com\/(?:deck\/(?:[a-z_]+\/)?(\d{1,12})|archetype\/([\w-]{1,120}))(?:[/?#]\S*)?$/i;

const moxfieldUrl = (id: string): string => `https://moxfield.com/decks/${id}`;
const goldfishUrl = (id: string): string => `https://www.mtggoldfish.com/${id}`;

export const SITES: Readonly<Record<SiteId, DeckSite>> = {
  archidekt: {
    name: "Archidekt",
    readId: (text) => ARCHIDEKT.exec(text)?.[1] ?? null,
    url: (id) => `https://archidekt.com/decks/${id}`,
    copySteps: null,
  },
  // Its terms do not allow automated access without permission.
  moxfield: {
    name: "Moxfield",
    readId: (text) => MOXFIELD.exec(text)?.[1] ?? null,
    url: moxfieldUrl,
    copySteps: (id) => ({
      label: "Open the deck on Moxfield",
      url: moxfieldUrl(id),
      then: "Choose More, then Export, then Copy for Moxfield. That copy names the exact versions.",
      isFile: false,
    }),
  },
  // Its robots.txt keeps automated visitors away from the deck downloads.
  mtggoldfish: {
    name: "MTGGoldfish",
    readId: (text) => {
      const [, deck, archetype] = GOLDFISH.exec(text) ?? [];
      return deck ? `deck/${deck}` : archetype ? `archetype/${archetype}` : null;
    },
    url: goldfishUrl,
    copySteps: (id) =>
      id.startsWith("deck/")
        ? {
            label: "Download the list from MTGGoldfish",
            url: `${goldfishUrl(id.replace("deck/", "deck/download/"))}?output=mtggoldfish&type=tabletop`,
            then: "Your browser saves a text file that names the versions.",
            isFile: true,
          }
        : {
            // The number that the download needs is not in this kind of link.
            label: "Open the deck on MTGGoldfish",
            url: goldfishUrl(id),
            then: "Choose Download, then Exact Card Versions (Tabletop). Your browser saves a text file.",
            isFile: true,
          },
  },
};

export const SITE_IDS = Object.keys(SITES) as SiteId[];

/** "Archidekt, Moxfield or MTGGoldfish" */
export const SITE_NAMES = SITE_IDS.map((id) => SITES[id].name)
  .join(", ")
  .replace(/, ([^,]*)$/, " or $1");

/** The deck a link leads to, or null when the text is not a link to a deck on a site listed here. */
export function readDeckLink(text: string): DeckLink | null {
  for (const site of SITE_IDS) {
    const id = SITES[site].readId(text.trim());
    if (id) return { site, id };
  }
  return null;
}
