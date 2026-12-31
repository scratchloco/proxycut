import { useId, useRef, useState, type KeyboardEvent } from "react";
import { cardName, hasVersions, isBlank, type CardFace, type DeckCard } from "../core/cards";
import { CardImage } from "./CardImage";
import { IconButton } from "./IconButton";
import { QuantityMenu } from "./QuantityMenu";
import { cutMarks, markColor } from "../core/cutMarks";
import { labelAfter, type Page, type PageRow } from "../core/pagination";
import { checkCardPlaces, hasBack, pageName, placeCards, type SlotArt } from "../core/printPlan";
import { printsCutMarks, type Rect, type SheetLayout, type SheetSettings } from "../core/sheet";
import { cardStatuses, type StateOf, type UpscaleStatus } from "../core/upscale";
import { mainStatus, STATUS_WORDS, UpscaleMark } from "./UpscaleMark";

interface PagePreviewProps {
  page: Page;
  layout: SheetLayout;
  cardBack: CardFace | null;
  sheet: SheetSettings;
  stateOf: StateOf;
  showStatus: boolean;
  /** Ids of the selected entries. */
  selected: ReadonlySet<string>;
  /** Several cards can be selected at once. */
  selecting: boolean;
  onToggle: (row: PageRow, page: Page) => void;
  onPickVersion: (row: PageRow) => void;
  onUpscale: (row: PageRow) => void;
  /** These act on the one copy in a slot, counted from 0. */
  /** Null in the Simple view, which does not move cards. */
  onMove: ((row: PageRow, page: Page) => void) | null;
  onRemove: (row: PageRow, page: Page, slot: number) => void;
  onQuantity: (row: PageRow, quantity: number, page: Page, slot: number) => void;
  /** How much of the picture being upscaled now is finished, from 0 to 1. */
  upscaleShare: number;
}

export function PagePreview(props: PagePreviewProps) {
  const { page } = props;
  const twoSided = hasBack(page, props.cardBack);
  return (
    <section className="page" data-page={page.number} tabIndex={-1} aria-labelledby={`preview-page-${page.number}`}>
      <h2 id={`preview-page-${page.number}`}>
        Page {pageName(page, "front", props.cardBack)}
        {twoSided && <span className="visually-hidden">, front</span>}
        {labelAfter(page) || (page.ownSheet && ", own sheet")}
      </h2>
      <Sheet {...props} side="front" />
      {twoSided && (
        <>
          <h3 tabIndex={-1}>
            Page {pageName(page, "back", props.cardBack)}
            <span className="visually-hidden">, back</span>
            {labelAfter(page)} (mirrored)
          </h3>
          <Sheet {...props} side="back" />
        </>
      )}
    </section>
  );
}

function Sheet({
  page,
  layout,
  sheet,
  cardBack,
  stateOf,
  showStatus,
  selected,
  selecting,
  onToggle,
  onPickVersion,
  onUpscale,
  onMove,
  onRemove,
  onQuantity,
  upscaleShare,
  side,
}: PagePreviewProps & { side: "front" | "back" }) {
  const id = useId();
  const [focused, setFocused] = useState(0);
  /** The copy last clicked. Every copy of a card is selected at once, but only one shows its actions. */
  const [clicked, setClicked] = useState({ entryId: "", copy: 0 });
  const cards = useRef<HTMLDivElement>(null);
  const { paper, cornerRadius } = layout;
  const { columns, rows } = sheet;
  const placed = placeCards(page, side, columns, cardBack);
  const forHand = side === "front" && printsCutMarks(sheet) ? cutMarks(layout, placed.filter((p) => !isBlank(p.row.card)).map((p) => p.slot), sheet) : null;
  const handColor = `rgb(${markColor(sheet).join(" ")})`;
  const isSelected = (row: PageRow): boolean => selected.has(row.entry.id);

  /** The status of what this slot prints, which on the back can be the card back. */
  const statusOf = (row: PageRow, art: SlotArt | null): UpscaleStatus | null => {
    if (!art) return null;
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

  const label = `Cards on page ${page.number}${side === "back" ? ", back" : ""}`;
  return (
    <div className="sheet" data-side={side} style={{ aspectRatio: `${paper.width} / ${paper.height}` }}>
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
        {placed.map(({ slot }) => <rect key={slot} className="bleed" {...rectAt(layout.bleeds, slot)} />)}
        {layout.slots.map((slot, i) => (
          <rect key={i} className="slot" {...slot} rx={cornerRadius} />
        ))}
        {placed.map(({ row, slot, art }) => {
          const rect = rectAt(layout.slots, slot);
          const status = statusOf(row, art);
          return (
            <g key={slot}>
              <text className="slot-name" x={rect.x + rect.width / 2} y={rect.y + rect.height / 2}>
                {art ? "Loading art" : side === "back" ? "Blank" : emptyReason(row.card)}
              </text>
              {art && <SlotPicture art={art} rect={rect} clipPath={`url(#${id}-${slot})`} faceClip={`url(#${id}-face)`} />}
              {showStatus && status && <UpscaleMark status={status} place={{ x: rect.x + rect.width - 14, y: rect.y + rect.height - 14, width: 12, height: 12 }} />}
              {isSelected(row) && <rect className="selected" {...rect} rx={cornerRadius} />}
            </g>
          );
        })}
        {forHand?.black.map((mark, i) => <rect key={`black-${i}`} className="hand-mark" {...mark} />)}
        {forHand?.white.map((mark, i) => <rect key={`white-${i}`} className="hand-mark white" {...mark} />)}
        {forHand?.colored.map((mark, i) => (
          <rect key={`colored-${i}`} className="hand-mark" style={{ fill: handColor, stroke: handColor }} {...mark} />
        ))}
        {sheet.cutting === "cameo" && (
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
          const { id: entryId, quantity } = row.entry;
          const name = cardName(row.card);
          const copy = placed.slice(0, i).filter((p) => p.row === row).length;
          const shownCopy = clicked.entryId === entryId ? Math.min(clicked.copy, row.quantity - 1) : 0;
          const column = slot % columns;
          const isLastRow = rows > 1 && Math.floor(slot / columns) === rows - 1;
          return (
            <div
              // Follows the card, so an open menu never ends up on another one.
              key={`${entryId}:${copy}`}
              className="slot-spot"
              data-pinned={isSelected(row) && !selecting && copy === shownCopy}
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
                onClick={() => {
                  setClicked({ entryId, copy });
                  onToggle(row, page);
                }}
              />
              {side === "front" && (
                <div className="slot-actions" data-last-row={isLastRow} data-opens={2 * column + 1 < columns ? "right" : "left"}>
                  {(status === "none" || status === "failed") && (
                    <IconButton
                      icon="upscale"
                      label={status === "failed" ? `Try upscaling ${name} again` : `Upscale ${name}`}
                      tip={status === "failed" ? "Try again" : "Upscale"}
                      tabIndex={tabIndex}
                      onClick={() => {
                        // This button is about to go, so focus needs somewhere to be.
                        cards.current?.querySelectorAll<HTMLElement>(".slot-button").item(i).focus();
                        onUpscale(row);
                      }}
                    />
                  )}
                  {hasVersions(row.card) && (
                    <IconButton icon="art" label={`Change art of ${name}`} tip="Change art" tabIndex={tabIndex} onClick={() => onPickVersion(row)} />
                  )}
                  {onMove && (
                    <IconButton
                      icon="move"
                      label={quantity > 1 ? `Move one copy of ${name}` : `Move ${name}`}
                      tip={quantity > 1 ? "Move this copy, or drag it" : "Move, or drag the card"}
                      tabIndex={tabIndex}
                      onClick={() => onMove(row, page)}
                    />
                  )}
                  <IconButton
                    icon="remove"
                    label={quantity > 1 ? `Remove one copy of ${name}` : `Remove ${name}`}
                    tip={quantity > 1 ? "Remove this copy" : "Remove"}
                    tabIndex={tabIndex}
                    onClick={() => onRemove(row, page, i)}
                  />
                  <QuantityMenu
                    row={row}
                    label={`Quantity of ${name}, ${quantity}`}
                    free={layout.slots.length - page.slots.length}
                    tabIndex={tabIndex}
                    onQuantity={(next) => onQuantity(row, next, page, i)}
                  />
                </div>
              )}
              {(status === "waiting" || status === "working") && (
                <div className="upscale-progress" aria-hidden="true">
                  {status === "waiting" ? "Waiting" : `${Math.round(upscaleShare * 100)}%`}
                  <div>
                    <div style={{ width: status === "waiting" ? 0 : `${upscaleShare * 100}%` }} />
                  </div>
                </div>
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

const emptyReason = (card: DeckCard): string =>
  isBlank(card) ? "Blank slot" : hasVersions(card) ? "Needs a version" : "Needs a picture";

const centered = ({ width, height }: Rect): Rect => ({ x: -width / 2, y: -height / 2, width, height });

function rectAt(rects: readonly Rect[], index: number): Rect {
  const rect = rects[index];
  if (!rect) throw new Error(`The sheet has no slot ${index}`);
  return rect;
}

const percent = (part: number, whole: number): string => `${(part / whole) * 100}%`;
