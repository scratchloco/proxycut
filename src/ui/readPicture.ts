import type { Picture } from "../core/customCard";

/** Copies the picture into the page, so it still works if the file is moved. Null if it is not an image. */
export async function readPicture(file: File): Promise<Picture | null> {
  const url = URL.createObjectURL(new Blob([await file.arrayBuffer()], { type: file.type }));
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { url, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}
