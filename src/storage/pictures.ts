import { pictureAddress, pictureHash } from "../core/savedDeck";

interface Kept {
  hash: string;
  blob: Blob;
}

/** Every picture of the person's own that this tab has open, by its address in the page. */
const byUrl = new Map<string, Kept>();
const byHash = new Map<string, string>();

export async function hashOf(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Keeps a picture for as long as the tab is open, and gives it an address the page can show. */
export async function keepPicture(bytes: ArrayBuffer, type: string): Promise<string> {
  const hash = await hashOf(bytes);
  const known = byHash.get(hash);
  if (known) return known;
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  byUrl.set(url, { hash, blob });
  byHash.set(hash, url);
  return url;
}

/** The address to save for a picture on the page. A picture that was already lost keeps its address. */
export function savedAddress(url: string): string {
  if (pictureHash(url)) return url;
  const kept = byUrl.get(url);
  if (!kept) throw new Error("A picture was used without being kept");
  return pictureAddress(kept.hash);
}

/** The address on the page for a saved picture, or null if this tab has not opened it. */
export const pageAddress = (hash: string): string | null => byHash.get(hash) ?? null;

export function pictureBlob(hash: string): Blob | null {
  const url = byHash.get(hash);
  return (url && byUrl.get(url)?.blob) || null;
}
