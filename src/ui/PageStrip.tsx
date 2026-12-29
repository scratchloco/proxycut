import { useEffect, useRef, useState } from "react";
import type { Page } from "../core/pagination";

/** Page numbers down the edge of the canvas, to jump around a large deck. */
export function PageStrip({ pages }: { pages: readonly Page[] }) {
  const strip = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(1);

  useEffect(() => {
    const canvas = strip.current?.parentElement?.querySelector<HTMLElement>(".pages");
    if (!canvas) return;
    const onScroll = (): void => {
      const top = canvas.getBoundingClientRect().top;
      const inView = [...canvas.querySelectorAll<HTMLElement>("[data-page]")].find(
        (page) => page.getBoundingClientRect().bottom > top + 80,
      );
      setCurrent(Number(inView?.dataset["page"] ?? 1));
    };
    canvas.addEventListener("scroll", onScroll, { passive: true });
    return () => canvas.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <nav ref={strip} className="page-strip" aria-label="Jump to page">
      {pages.map(({ number }) => (
        <button
          key={number}
          type="button"
          aria-label={`Page ${number}`}
          aria-current={number === current ? "true" : undefined}
          onClick={() => {
            const page = document.querySelector<HTMLElement>(`[data-page="${number}"]`);
            page?.scrollIntoView({ block: "start" });
            // Tab then carries on from that page.
            page?.focus({ preventScroll: true });
          }}
        >
          {number}
        </button>
      ))}
    </nav>
  );
}
