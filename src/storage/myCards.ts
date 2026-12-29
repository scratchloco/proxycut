import { cardName, facesOf, OWN, type CardFace, type DeckCard, type Faces } from "../core/cards";
import { FORMAT, pictureHash, readMyCard, readSavedDeck, SavedDataError, type MyCard } from "../core/savedDeck";
import { addressesIn, openPicture } from "./library";
import { ask, put, REMOVE, sendPicture } from "./online";
import { hashOf, pictureBlob, savedAddress } from "./pictures";
import type { Tables } from "./tables";

/** Makes the small picture for the list. Null if that does not work here. */
export type MakeThumb = (face: CardFace) => Promise<string | null>;

const withAddress = (faces: Faces, address: (url: string) => string): Faces => {
  const change = (face: CardFace): CardFace => ({ ...face, previewUrl: address(face.previewUrl), printUrl: address(face.printUrl) });
  const [front, back] = faces;
  return back ? [change(front), change(back)] : [change(front)];
};

/** The same card always gets the same id, so saving it twice keeps one. */
const idOf = (name: string, faces: Faces): Promise<string> =>
  hashOf(new TextEncoder().encode(JSON.stringify([name, ...faces.map((f) => [f.printUrl, f.bleed ?? null])])).buffer);

/**
 * The person's own cards, kept in their account apart from any deck. `tables` are those of the account,
 * and `here` is this browser, which notes the pictures so that their upscaled copies are not tidied away.
 */
export function createMyCards(email: string, tables: Tables, here: Tables, now: () => Date = () => new Date()) {
  const list = async (): Promise<MyCard[]> => {
    const cards = ((await ask("cards")) as unknown[]).flatMap((stored) => {
      try {
        return [readMyCard(stored)];
      } catch (problem) {
        console.error(problem);
        return [];
      }
    });
    // Only a note, so a full browser does not hide the cards.
    await here.put("settings", `account-cards ${email}`, addressesIn(cards.map((card) => card.faces))).catch(console.error);
    return cards.sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.name.localeCompare(b.name));
  };

  /** Gives a card the addresses of its pictures on this page. Null if a picture is nowhere to be found. */
  const openFaces = async (faces: Faces): Promise<Faces | null> => {
    const urls = new Map<string, string>();
    for (const { printUrl } of faces) {
      const hash = pictureHash(printUrl);
      const url = hash && (await openPicture(tables, hash));
      if (!url) return null;
      urls.set(printUrl, url);
    }
    return withAddress(faces, (url) => urls.get(url) ?? url);
  };

  const add = async (card: DeckCard, makeThumb: MakeThumb): Promise<void> => {
    const onPage = card.version.status === "custom" ? facesOf(card) : null;
    if (!onPage) throw new Error("Only custom cards can be saved to My cards");
    const name = cardName(card);
    const faces = withAddress(onPage, savedAddress);
    const saved: MyCard = {
      format: FORMAT,
      id: await idOf(name, faces),
      addedAt: now().toISOString(),
      name,
      faces,
      thumb: await makeThumb(onPage[0]),
    };
    // The account says which pictures it still needs. Another device could delete one in the meantime.
    for (let tries = 0; tries < 3; tries += 1) {
      const answer = (await ask(`cards/${saved.id}`, put(saved))) as { missing: string[] } | undefined;
      if (!answer) return;
      for (const hash of answer.missing) {
        const picture = pictureBlob(hash);
        if (!picture) throw new SavedDataError("The image of this card is not in this browser.");
        await sendPicture(hash, picture);
      }
    }
    throw new SavedDataError("The image of this card did not arrive in your account. Try again.");
  };

  return {
    list,
    add,

    remove: async (id: string): Promise<void> => void (await ask(`cards/${id}`, REMOVE)),

    /** A card that can go in a deck, with its full pictures. */
    async open({ id, name, faces }: MyCard): Promise<DeckCard> {
      const opened = await openFaces(faces);
      if (!opened) throw new SavedDataError(`The image of ${name} is missing. Delete the card and add it again.`);
      return { key: `${OWN}${id}`, request: { name }, version: { status: "custom", faces: opened } };
    },

    /** Saves the custom cards of every deck in the account and in this browser. `missing` ones have no image here. */
    async addFromDecks(makeThumb: MakeThumb): Promise<{ added: number; missing: number }> {
      const known = new Set((await list()).map(({ id }) => id));
      let added = 0;
      let missing = 0;
      for (const stored of [...(await here.all("decks")), ...(await tables.all("decks"))]) {
        let deck;
        try {
          ({ deck } = readSavedDeck(stored));
        } catch (problem) {
          console.error(problem);
          continue;
        }
        for (const key of new Set(deck.entries.map((entry) => entry.cardKey))) {
          const card = deck.cards[key];
          if (card?.version.status !== "custom") continue;
          const id = await idOf(cardName(card), card.version.faces);
          if (known.has(id)) continue;
          known.add(id);
          const faces = await openFaces(card.version.faces);
          if (faces) {
            await add({ ...card, version: { status: "custom", faces } }, makeThumb);
            added += 1;
          } else missing += 1;
        }
      }
      return { added, missing };
    },
  };
}

export type MyCards = ReturnType<typeof createMyCards>;
