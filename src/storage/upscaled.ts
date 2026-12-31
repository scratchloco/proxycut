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
const OWNER: Readonly<Record<UpscalerId, string>> = { general: "", winky: "winky " };

/** The same for a picture in every deck and after a reload. Scryfall's addresses change when the scan does. */
export const pictureKey = ({ printUrl }: CardFace): string =>
  printUrl.startsWith("https:") ? printUrl : savedAddress(printUrl);

/** A short code for file names, to match a picture that comes back from another app. */
export const pictureCode = async (face: CardFace): Promise<string> =>
  (await hashOf(new TextEncoder().encode(pictureKey(face)).buffer)).slice(0, 8);

/** Keeps the finished pictures of one upscaler, so that each one is only upscaled once on this device. */
export function createUpscaledStore(tables: Tables, upscaler: UpscalerId) {
  const keyOf = (face: CardFace): string => OWNER[upscaler] + pictureKey(face);
  /** Pictures that could not be saved. They last until the page closes. */
  const unsaved = new Map<string, Blob>();

  return {
    /** Which pictures are finished, and which needed nothing. */
    async list(): Promise<Map<string, "upscaled" | "sharp">> {
      const keys = await tables.keys("upscaled");
      return new Map(
        keys.flatMap((key): [string, "upscaled" | "sharp"][] => {
          const picture = pictureOfKey(key);
          // A sharp original needs no upscaler, so that note is for all of them.
          if (key === SHARP + picture) return [[picture, "sharp"]];
          return key === OWNER[upscaler] + picture ? [[picture, "upscaled"]] : [];
        }),
      );
    },

    async get(face: CardFace): Promise<Blob | null> {
      const key = keyOf(face);
      const kept = unsaved.get(key);
      if (kept) return kept;
      const saved = await tables.get("upscaled", key);
      return isSaved(saved) ? new Blob([saved.bytes], { type: "image/jpeg" }) : null;
    },

    /** Returns false if the picture could only be kept until the page closes. */
    async put(face: CardFace, picture: Blob): Promise<boolean> {
      const key = keyOf(face);
      try {
        const saved: SavedPicture = { bytes: await picture.arrayBuffer() };
        await tables.put("upscaled", key, saved);
        unsaved.delete(key);
        return true;
      } catch (problem) {
        console.error(problem);
        unsaved.set(key, picture);
        return false;
      }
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
  const start = [SHARP, OWNER.winky].find((words) => key.startsWith(words)) ?? "";
  return key.slice(start.length);
}

const isSaved = (value: unknown): value is SavedPicture =>
  typeof value === "object" && value !== null && "bytes" in value;
