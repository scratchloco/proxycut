/** Downloads a file made in the page. */
export function save(name: string, type: string, content: string | Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Browsers may still be reading the file just after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
