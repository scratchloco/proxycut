import { useEffect, type RefObject } from "react";

/**
 * Pointing at or focusing a card in the list also marks it on its page, and the other way round. It
 * changes the page directly, because redrawing every sheet on each move would be slow.
 */
export function useLinkedHover(root: RefObject<HTMLElement | null>, isReady: boolean): void {
  useEffect(() => {
    const element = root.current;
    if (!isReady || !element) return;
    const clear = (): void =>
      element.querySelectorAll("[data-linked]").forEach((marked) => marked.removeAttribute("data-linked"));
    const mark = (event: Event): void => {
      const spot = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-spot]") : null;
      const name = spot?.dataset["spot"];
      clear();
      if (name === undefined) return;
      element.querySelectorAll(`[data-spot="${CSS.escape(name)}"]`).forEach((match) => match.setAttribute("data-linked", ""));
    };
    element.addEventListener("pointerover", mark);
    element.addEventListener("focusin", mark);
    element.addEventListener("pointerleave", clear);
    element.addEventListener("focusout", clear);
    return () => {
      element.removeEventListener("pointerover", mark);
      element.removeEventListener("focusin", mark);
      element.removeEventListener("pointerleave", clear);
      element.removeEventListener("focusout", clear);
    };
  }, [root, isReady]);
}
