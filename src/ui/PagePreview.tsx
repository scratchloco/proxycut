import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { cardName, printingOf } from "../core/cards";
import type { Page, PageRow } from "../core/pagination";
import { backSlot, type Rect, type SheetLayout } from "../core/sheet";
import type { Selection } from "./App";

interface PagePreviewProps {
  page: Page;
  layout: SheetLayout;
  columns: number;
  showGuides: boolean;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  /** Whether a dragged card may land here. */
  canDrop: (entryId: string) => boolean;
  onDrop: (entryId: string) => void;
}

/** The card being dragged. Browsers hide drag data until the drop, so it is kept here. */
let dragged: string | null = null;

export function PagePreview(props: PagePreviewProps) {
  const { page } = props;
  return (
    <section className="page" data-page={page.number} aria-labelledby={`preview-page-${page.number}`}>
      <h2 id={`preview-page-${page.number}`}>
        Page {page.number}
        {page.sides === "two-sided" && ", front"}
      </h2>
      <Sheet {...props} side="front" />
      {page.sides === "two-sided" && (
        <>
          <h3>Page {page.number}, back (mirrored)</h3>
          <Sheet {...props} side="back" />
        </>
      )}
    </section>
  );
}

function Sheet({
  page,
  layout,
  columns,
  showGuides,
  selection,
  onSelect,
  canDrop,
  onDrop,
  side,
}: PagePreviewProps & { side: "front" | "back" }) {
  const id = useId();
  const [isOver, setIsOver] = useState(false);
  const [focused, setFocused] = useState(0);
  const cards = useRef<HTMLDivElement>(null);
  const { paper, cornerRadius } = layout;
  // On the back, each card sits behind its own front once the sheet is turned over.
  const placed = page.slots.map((row, i) => ({ row, slot: side === "front" ? i : backSlot(i, columns) }));
  const isSelected = (row: PageRow): boolean =>
    selection?.cardKey === row.card.key && selection.page === page.number;

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = focused + step;
    if (next < 0 || next >= placed.length) return;
    setFocused(next);
    cards.current?.querySelectorAll<HTMLElement>("button").item(next).focus();
  };

  const dropHandlers =
    side === "front"
      ? {
          onDragOver: (event: DragEvent) => {
            if (!dragged || !canDrop(dragged)) return;
            event.preventDefault();
            setIsOver(true);
          },
          onDragLeave: () => setIsOver(false),
          onDrop: (event: DragEvent) => {
            event.preventDefault();
            setIsOver(false);
            if (dragged) onDrop(dragged);
          },
        }
      : {};

  const label = `Cards on page ${page.number}${side === "back" ? ", back" : ""}`;
  return (
    <div className="sheet" data-over={isOver} style={{ aspectRatio: `${paper.width} / ${paper.height}` }} {...dropHandlers}>
      <svg viewBox={`0 0 ${paper.width} ${paper.height}`} aria-hidden="true">
        <defs>
          {layout.slots.map((slot, i) => (
            <clipPath key={i} id={`${id}-${i}`}>
              <rect {...slot} rx={cornerRadius} />
            </clipPath>
          ))}
        </defs>
        {showGuides && placed.map(({ slot }) => <rect key={slot} className="bleed" {...rectAt(layout.bleeds, slot)} />)}
        {layout.slots.map((slot, i) => (
          <rect key={i} className="slot" {...slot} rx={cornerRadius} />
        ))}
        {placed.map(({ row, slot }) => {
          const face = printingOf(row.card)?.faces[side === "front" ? 0 : 1];
          const rect = rectAt(layout.slots, slot);
          return (
            <g key={slot}>
              <text className="slot-name" x={rect.x + rect.width / 2} y={rect.y + rect.height / 2}>
                {face ? "Loading art" : "Needs a version"}
              </text>
              {face && (
                <image {...rect} href={face.previewUrl} preserveAspectRatio="none" clipPath={`url(#${id}-${slot})`} />
              )}
              {isSelected(row) && <rect className="selected" {...rect} rx={cornerRadius} />}
            </g>
          );
        })}
        {showGuides && (
          <>
            {layout.slots.map((slot, i) => (
              <rect key={i} className="cut-line" {...slot} rx={cornerRadius} />
            ))}
            {side === "front" && layout.marks.map((mark, i) => <rect key={i} className="mark" {...mark} />)}
          </>
        )}
      </svg>
      {/* Arrow keys move between cards, so each sheet is one stop for the Tab key. */}
      <div ref={cards} role="group" aria-label={label}>
        {placed.map(({ row, slot }, i) => {
          const rect = rectAt(layout.slots, slot);
          return (
            <button
              key={slot}
              type="button"
              className="slot-button"
              aria-label={cardName(row.card)}
              aria-pressed={isSelected(row)}
              tabIndex={i === Math.min(focused, placed.length - 1) ? 0 : -1}
              draggable={side === "front"}
              style={{
                left: percent(rect.x, paper.width),
                top: percent(rect.y, paper.height),
                width: percent(rect.width, paper.width),
                height: percent(rect.height, paper.height),
              }}
              onKeyDown={onKeyDown}
              onFocus={() => setFocused(i)}
              onClick={() => onSelect({ cardKey: row.card.key, page: page.number })}
              onDragStart={(event) => {
                dragged = row.entry.id;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", cardName(row.card));
              }}
              onDragEnd={() => {
                dragged = null;
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function rectAt(rects: readonly Rect[], index: number): Rect {
  const rect = rects[index];
  if (!rect) throw new Error(`The sheet has no slot ${index}`);
  return rect;
}

const percent = (part: number, whole: number): string => `${(part / whole) * 100}%`;
