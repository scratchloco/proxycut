import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { zoomToFill, type Zoom } from "./CanvasDock";

/** The page in view, and how far down it the top of the canvas is, as a share of its height. */
function placeIn(canvas: HTMLElement): { page: HTMLElement; share: number } | null {
  const top = canvas.getBoundingClientRect().top;
  const page = [...canvas.querySelectorAll<HTMLElement>(".page")].find((p) => p.getBoundingClientRect().bottom > top + 80);
  if (!page || canvas.scrollTop === 0) return null;
  const box = page.getBoundingClientRect();
  return { page, share: (top - box.top) / box.height };
}

function innerWidthOf(element: HTMLElement): number {
  const { paddingLeft, paddingRight } = getComputedStyle(element);
  return element.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0);
}

/**
 * Hides the card list to give the pages the whole window. They grow into the space, and go back to
 * the size they had when the list returns, unless the person changed the zoom in between.
 */
export function useSidebar(zoom: Zoom, onZoom: (zoom: Zoom) => void): { isHidden: boolean; toggle: () => void } {
  const [isHidden, setHidden] = useState(false);
  const grown = useRef<{ from: Zoom; to: Zoom } | null>(null);

  /** Where the list was scrolled to, which hiding it would lose. */
  const listTop = useRef(0);

  const toggle = (): void => {
    const list = document.querySelector<HTMLElement>(".sidebar");
    if (list && !isHidden) listTop.current = list.scrollTop;
    const canvas = document.querySelector<HTMLElement>(".pages");
    const place = canvas && placeIn(canvas);
    const before = canvas ? innerWidthOf(canvas) : 0;
    // The new width can only be measured once the list is gone or back.
    flushSync(() => setHidden(!isHidden));
    if (!isHidden) {
      const to = zoomToFill(zoom, before, canvas ? innerWidthOf(canvas) : 0);
      grown.current = { from: zoom, to };
      flushSync(() => onZoom(to));
    } else {
      const { from, to } = grown.current ?? {};
      grown.current = null;
      if (from !== undefined && zoom === to) flushSync(() => onZoom(from));
    }
    if (list && isHidden) list.scrollTop = listTop.current;
    if (!canvas || !place) return;
    const box = place.page.getBoundingClientRect();
    canvas.scrollTop += box.top + place.share * box.height - canvas.getBoundingClientRect().top;
  };

  return { isHidden, toggle };
}
