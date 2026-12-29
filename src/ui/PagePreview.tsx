import { useId, useRef, useState, type KeyboardEvent } from "react";
import { cardName, isCustom, type CardFace } from "../core/cards";
import { CardImage } from "./CardImage";
import { dragSource, dropTarget, type Dragged } from "./drag";
import { IconButton } from "./IconButton";
import type { Page, PageRow } from "../core/pagination";
import { checkCardPlaces, hasBack, placeCards, type SlotArt } from "../core/printPlan";
import type { Rect, SheetLayout } from "../core/sheet";
import { cardStatuses, type StateOf, type UpscaleStatus } from "../core/upscale";
import { mainStatus, STATUS_WORDS, UpscaleMark } from "./UpscaleMark";

interface PagePreviewProps {
  page: Page;
  layout: SheetLayout;
  columns: number;
  cardBack: CardFace | null;
  showCuts: boolean;
  showBleed: boolean;
  /** Null hides the upscale marks. */
  stateOf: StateOf | null;
  /** Ids of the selected entries. */
  selected: ReadonlySet<string>;
  onToggle: (row: PageRow, page: Page) => void;
  /** Whether a dragged card may land here. */
  canDrop: (dragged: Dragged) => boolean;
  onDrop: (dragged: Dragged) => void;
  onPickVersion: (row: PageRow) => void;
}

export function PagePreview(props: PagePreviewProps) {
  const { page } = props;
  const twoSided = hasBack(page, props.cardBack);
  return (
    <section className="page" data-page={page.number} tabIndex={-1} aria-labelledby={`preview-page-${page.number}`}>
      <h2 id={`preview-page-${page.number}`}>
        Page {page.number}
        {page.ownSheet && ", own sheet"}
        {twoSided && ", front"}
      </h2>
      <Sheet {...props} side="front" />
      {twoSided && (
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
  cardBack,
  showCuts,
  showBleed,
  stateOf,
  selected,
  onToggle,
  canDrop,
  onDrop,
  onPickVersion,
  side,
}: PagePreviewProps & { side: "front" | "back" }) {
  const id = useId();
  const [isOver, setIsOver] = useState(false);
  const [focused, setFocused] = useState(0);
  const cards = useRef<HTMLDivElement>(null);
  const { paper, cornerRadius } = layout;
  const placed = placeCards(page, side, columns, cardBack);
  const isSelected = (row: PageRow): boolean => selected.has(row.entry.id);

  /** The status of what this slot prints, which on the back can be the card back. */
  const statusOf = (row: PageRow, art: SlotArt | null): UpscaleStatus | null => {
    if (!stateOf || !art) return null;
    return art.kind === "check" || art.original ? mainStatus(cardStatuses(row.card, stateOf)) : stateOf(art.face);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = focused + step;
    if (next < 0 || next >= placed.length) return;
    setFocused(next);
    cards.current?.querySelectorAll<HTMLElement>(".slot-button").item(next).focus();
  };

  const dropHandlers = side === "front" ? dropTarget({ canDrop, onDrop, setOver: setIsOver }) : {};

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
          <clipPath id={`${id}-face`}>
            <rect {...centered(rectAt(layout.slots, 0))} rx={cornerRadius} />
          </clipPath>
        </defs>
        {showBleed && placed.map(({ slot }) => <rect key={slot} className="bleed" {...rectAt(layout.bleeds, slot)} />)}
        {layout.slots.map((slot, i) => (
          <rect key={i} className="slot" {...slot} rx={cornerRadius} />
        ))}
        {placed.map(({ row, slot, art }) => {
          const rect = rectAt(layout.slots, slot);
          const status = statusOf(row, art);
          return (
            <g key={slot}>
              <text className="slot-name" x={rect.x + rect.width / 2} y={rect.y + rect.height / 2}>
                {art ? "Loading art" : side === "front" ? "Needs a version" : "Blank"}
              </text>
              {art && <SlotPicture art={art} rect={rect} clipPath={`url(#${id}-${slot})`} faceClip={`url(#${id}-face)`} />}
              {status && <UpscaleMark status={status} place={{ x: rect.x + rect.width - 9, y: rect.y + rect.height - 9, width: 7, height: 7 }} />}
              {isSelected(row) && <rect className="selected" {...rect} rx={cornerRadius} />}
            </g>
          );
        })}
        {showCuts && (
          <>
            {layout.slots.map((slot, i) => (
              <rect key={i} className="cut-line" {...slot} rx={cornerRadius} />
            ))}
            {side === "front" && layout.marks.map((mark, i) => <rect key={i} className="mark" {...mark} />)}
          </>
        )}
      </svg>
      {/* Arrow keys move between cards, so the Tab key only stops at one card per sheet. */}
      <div ref={cards} role="group" aria-label={label}>
        {placed.map(({ row, slot, art }, i) => {
          const rect = rectAt(layout.slots, slot);
          const tabIndex = i === Math.min(focused, placed.length - 1) ? 0 : -1;
          const status = statusOf(row, art);
          return (
            <div
              key={slot}
              className="slot-spot"
              data-spot={`${page.number}:${row.entry.id}`}
              style={{
                left: percent(rect.x, paper.width),
                top: percent(rect.y, paper.height),
                width: percent(rect.width, paper.width),
                height: percent(rect.height, paper.height),
              }}
            >
              <button
                type="button"
                className="slot-button"
                aria-label={cardName(row.card)}
                title={status ? STATUS_WORDS[status] : undefined}
                aria-pressed={isSelected(row)}
                tabIndex={tabIndex}
                onKeyDown={onKeyDown}
                onFocus={() => setFocused(i)}
                onClick={() => onToggle(row, page)}
                {...(side === "front" && dragSource(row, 1))}
              />
              {side === "front" && !isCustom(row.card) && (
                <IconButton
                  icon="art"
                  label={`Change art of ${cardName(row.card)}`}
                  tip="Change art"
                  tabIndex={tabIndex}
                  onClick={() => onPickVersion(row)}
                />
              )}
              {side === "front" && (
                <svg className="drag-hint" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
                </svg>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface SlotPictureProps {
  art: SlotArt;
  rect: Rect;
  clipPath: string;
  /** Rounds the corners of a face drawn around the middle of the slot. */
  faceClip: string;
}

function SlotPicture({ art, rect, clipPath, faceClip }: SlotPictureProps) {
  if (art.kind === "face") return <CardImage face={art.face} rect={rect} clipPath={clipPath} />;
  const places = checkCardPlaces(rect);
  return (
    <g clipPath={clipPath}>
      <rect className="check-card" {...rect} />
      {art.faces.map((face, i) => {
        const place = places[i];
        return (
          place && (
            <g key={i} transform={`translate(${place.x} ${place.y}) rotate(90) scale(${place.scale})`}>
              <CardImage face={face} rect={centered(rect)} clipPath={faceClip} />
            </g>
          )
        );
      })}
    </g>
  );
}

const centered = ({ width, height }: Rect): Rect => ({ x: -width / 2, y: -height / 2, width, height });

function rectAt(rects: readonly Rect[], index: number): Rect {
  const rect = rects[index];
  if (!rect) throw new Error(`The sheet has no slot ${index}`);
  return rect;
}

const percent = (part: number, whole: number): string => `${(part / whole) * 100}%`;
