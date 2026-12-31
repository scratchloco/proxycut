import type { CardFace } from "../core/cards";
import type { UpscalerId } from "../core/upscale";
import { hashOf, savedAddress } from "./pictures";
import type { Tables } from "./tables";

/** Bytes instead of a Blob, because some versions of Safari lose saved Blobs. */
interface SavedPicture {
  bytes: ArrayBuffer;
}

/** Put before a key to note that the original is already sharp. */
const SHARP = "sharp ";

/** Put before a key, so that each upscaler keeps its own pictures. The first one came before there was a choice. */
const MADE_BY: Readonly<Record<UpscalerId, string>> = { general: "", winky: "winky " };

/** Put before a key to note that the picture by the second upscaler is the one in use. Otherwise it is the first's. */
const USES_WINKY = "uses winky ";

/** What is saved for one picture. */
export interface SavedArt {
  /** The original was already sharp enough. */
  sharp: boolean;
  /** Whose picture is in use. If that one is not in `has`, the original prints. */
  uses: UpscalerId;
  has: readonly UpscalerId[];
}

export const NO_ART: SavedArt = { sharp: false, uses: "general", has: [] };

/** The same for a picture in every deck and after a reload. Scryfall's addresses change when the scan does. */
export const pictureKey = ({ printUrl }: CardFace): string =>
  printUrl.startsWith("https:") ? printUrl : savedAddress(printUrl);

/** A short code for file names, to match a picture that comes back from another app. */
export const pictureCode = async (face: CardFace): Promise<string> =>
  (await hashOf(new TextEncoder().encode(pictureKey(face)).buffer)).slice(0, 8);

/** Keeps finished pictures, so that each one is only upscaled once on this device. */
export function createUpscaledStore(tables: Tables) {
  /** Pictures that could not be saved. They last until the page closes. */
  const unsaved = new Map<string, Blob>();
  /** Whose pictures were put in use since the page opened. */
  const uses = new Map<string, UpscalerId>();

  const inUse = async (key: string): Promise<UpscalerId> =>
    uses.get(key) ?? ((await tables.get("upscaled", USES_WINKY + key)) === undefined ? "general" : "winky");

  /** Returns false if the choice could only be kept until the page closes. */
  const switchTo = async (face: CardFace, upscaler: UpscalerId): Promise<boolean> => {
    const key = pictureKey(face);
    uses.set(key, upscaler);
    try {
      if (upscaler === "winky") await tables.put("upscaled", USES_WINKY + key, true);
      else await tables.remove("upscaled", USES_WINKY + key);
      return true;
    } catch (problem) {
      console.error(problem);
      return false;
    }
  };

  return {
    /** What is saved for each picture. */
    async list(): Promise<Map<string, SavedArt>> {
      const found = new Map<string, SavedArt>();
      for (const key of await tables.keys("upscaled")) {
        const picture = pictureOfKey(key);
        const art = found.get(picture) ?? NO_ART;
        const start = key.slice(0, key.length - picture.length);
        if (start === SHARP) found.set(picture, { ...art, sharp: true });
        else if (start === USES_WINKY) found.set(picture, { ...art, uses: "winky" });
        else found.set(picture, { ...art, has: [...art.has, start === MADE_BY.winky ? "winky" : "general"] });
      }
      return found;
    },

    switchTo,

    async get(face: CardFace): Promise<Blob | null> {
      const picture = pictureKey(face);
      const key = MADE_BY[await inUse(picture)] + picture;
      const kept = unsaved.get(key);
      if (kept) return kept;
      const saved = await tables.get("upscaled", key);
      return isSaved(saved) ? new Blob([saved.bytes], { type: "image/jpeg" }) : null;
    },

    /** Saves a picture and puts it in use. Returns false if it could only be kept until the page closes. */
    async put(face: CardFace, picture: Blob, upscaler: UpscalerId): Promise<boolean> {
      const key = MADE_BY[upscaler] + pictureKey(face);
      try {
        const saved: SavedPicture = { bytes: await picture.arrayBuffer() };
        await tables.put("upscaled", key, saved);
        unsaved.delete(key);
      } catch (problem) {
        console.error(problem);
        unsaved.set(key, picture);
        await switchTo(face, upscaler);
        return false;
      }
      return switchTo(face, upscaler);
    },

    async markSharp(face: CardFace): Promise<void> {
      // It is only a note, so if it cannot be saved, the picture is checked again next time.
      await tables.put("upscaled", SHARP + pictureKey(face), true).catch(console.error);
    },
  };
}

export type UpscaledStore = ReturnType<typeof createUpscaledStore>;

/** The picture a saved key is for. */
export function pictureOfKey(key: string): string {
  const start = [SHARP, MADE_BY.winky, USES_WINKY].find((words) => key.startsWith(words)) ?? "";
  return key.slice(start.length);
}

const isSaved = (value: unknown): value is SavedPicture =>
  typeof value === "object" && value !== null && "bytes" in value;
