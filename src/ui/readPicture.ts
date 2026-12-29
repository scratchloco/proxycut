import type { Picture } from "../core/customCard";
import { keepPicture } from "../storage/pictures";

/** Copies the picture into the page, so it still works if the file is moved. Null if it is not an image. */
export async function readPicture(file: File): Promise<Picture | null> {
  const url = await keepPicture(await file.arrayBuffer(), file.type);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { url, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    return null;
  }
}
