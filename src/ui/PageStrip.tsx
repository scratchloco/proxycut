import { useEffect, useRef, useState } from "react";
import type { CardFace } from "../core/cards";
import { labelAfter, type Page } from "../core/pagination";
import { hasBack, SIDE_LETTERS, type Side } from "../core/printPlan";

interface PageStripProps {
  pages: readonly Page[];
  cardBack: CardFace | null;
}

/** One side of a page, such as "3 back". */
const sideKey = (page: number | string, side: Side | string): string => `${page} ${side}`;

/** Page numbers down the edge of the canvas, to jump around a large deck. A page with a back has one for each side. */
export function PageStrip({ pages, cardBack }: PageStripProps) {
  const strip = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(sideKey(1, "front"));
  /** Where the last jump left the canvas. Until it scrolls on, the number that was chosen stays marked. */
  const jumpedTo = useRef<number | null>(null);
  const entries = pages.flatMap((page) =>
    hasBack(page, cardBack)
      ? (["front", "back"] as const).map((side) => ({ number: page.number, side, letter: SIDE_LETTERS[side], label: labelAfter(page) }))
      : [{ number: page.number, side: "front" as const, letter: "", label: labelAfter(page) }],
  );
  const isShown = entries.length > 1;

  useEffect(() => {
    const canvas = strip.current?.parentElement?.querySelector<HTMLElement>(".pages");
    if (!canvas) return;
    const onScroll = (): void => {
      if (canvas.scrollTop === jumpedTo.current) return;
      jumpedTo.current = null;
      const top = canvas.getBoundingClientRect().top;
      const inView = [...canvas.querySelectorAll<HTMLElement>(".sheet")].find(
        (sheet) => sheet.getBoundingClientRect().bottom > top + 80,
      );
      const page = inView?.closest<HTMLElement>("[data-page]")?.dataset["page"] ?? 1;
      setCurrent(sideKey(page, inView?.dataset["side"] ?? "front"));
    };
    canvas.addEventListener("scroll", onScroll, { passive: true });
    return () => canvas.removeEventListener("scroll", onScroll);
  }, [isShown]);

  useEffect(() => {
    // The strip scrolls by itself on a long deck, so the marked number has to be brought into view.
    const nav = strip.current;
    const marked = nav?.querySelector<HTMLElement>("[aria-current]");
    if (!nav || !marked) return;
    const [above, below] = [marked.offsetTop - nav.scrollTop, marked.offsetTop + marked.offsetHeight - nav.scrollTop - nav.clientHeight];
    if (above < 0) nav.scrollTop += above;
    else if (below > 0) nav.scrollTop += below;
  }, [current]);

  if (!isShown) return null;

  const jump = (number: number, side: Side): void => {
    const page = document.querySelector<HTMLElement>(`[data-page="${number}"]`);
    const target = side === "back" ? page?.querySelector<HTMLElement>("h3") : page;
    target?.scrollIntoView({ block: "start" });
    // Tab then carries on from that page.
    target?.focus({ preventScroll: true });
    jumpedTo.current = target?.closest(".pages")?.scrollTop ?? null;
    setCurrent(sideKey(number, side));
  };

  return (
    <nav ref={strip} className="page-strip" aria-label="Jump to page" data-letters={entries.some((entry) => entry.letter)}>
      {entries.map(({ number, side, letter, label }) => {
        const key = sideKey(number, side);
        const name = `${letter ? `Page ${number}${letter}, ${side}` : `Page ${number}`}${label}`;
        return (
          <button
            key={key}
            type="button"
            aria-label={name}
            title={name}
            aria-current={key === current ? "true" : undefined}
            onClick={() => jump(number, side)}
          >
            <span className="page-number">
              <span>{number}</span>
              {letter && <span className="side-letter">{letter}</span>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
