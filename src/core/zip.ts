export interface ZipFile {
  name: string;
  content: Blob;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 255] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Puts files in a ZIP without squeezing them, because pictures are already compressed. */
export async function makeZip(files: readonly ZipFile[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { name, content } of files) {
    const encoded = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await content.arrayBuffer()));
    // Version 2.0, names in UTF-8, stored as is, dated January 1, 1980.
    const shared = [20, 0x0800, 0, 0, 0x21];
    const sizes = [crc, content.size, content.size];
    const header = pack([0x04034b50], shared, sizes, [encoded.length, 0]);
    parts.push(header, encoded, content);
    index.push(pack([0x02014b50], [20, ...shared], sizes, [encoded.length, 0, 0, 0, 0], [0, offset]), encoded);
    offset += header.length + encoded.length + content.size;
  }
  const indexSize = index.reduce((sum, part) => sum + part.length, 0);
  const end = pack([0x06054b50], [0, 0, files.length, files.length], [indexSize, offset], [0]);
  return new Blob([...parts, ...index, end], { type: "application/zip" });
}

/** Little-endian numbers, in runs that take turns between four bytes each and two bytes each. */
function pack(...runs: number[][]): Uint8Array<ArrayBuffer> {
  const bytes = runs.flatMap((run, i) =>
    run.flatMap((value) => Array.from({ length: i % 2 === 0 ? 4 : 2 }, (_, byte) => (value >>> (8 * byte)) & 255)),
  );
  return Uint8Array.from(bytes);
}
