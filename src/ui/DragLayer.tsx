import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { facesOf } from "../core/cards";
import type { Page, PageRow } from "../core/pagination";
import type { Spot } from "../core/place";
import type { SheetLayout } from "../core/sheet";
import { plural } from "../import/request";

export interface Dragged {
  row: PageRow;
  from: Page;
  /** One copy from a page preview, or every copy on the page from the list. */
  count: number;
}

/** Where a card would land if it were let go now. */
export type Landing = { slot: number } | { stays: true } | { refused: string };

interface DragLayerProps {
  /** Holds everything that can be dragged or dropped on. */
  root: RefObject<HTMLElement | null>;
  pages: readonly Page[];
  layout: SheetLayout;
  plan: (dragged: Dragged, page: Page, spot: Spot) => Landing;
  onDrop: (dragged: Dragged, page: Page, spot: Spot) => void;
  /** Tells screen readers why a drop did nothing. */
  onRefused: (reason: string) => void;
}

interface Target {
  page: Page;
  spot: Spot;
  landing: Landing;
  /** The sheet, or the row in the list, that shows the marker. */
  element: Element;
  isSheet: boolean;
}

interface View {
  dragged: Dragged;
  x: number;
  y: number;
  isTouch: boolean;
  target: Target | null;
}

/** How far a mouse moves before a press becomes a drag, in pixels. */
const MOUSE_SLACK = 5;
/** A finger that moves this far before the hold is over is scrolling. */
const TOUCH_SLACK = 10;
const HOLD_MS = 350;
/** Scrolling starts this close to an edge, in pixels. */
const EDGE = 56;
const FASTEST_SCROLL = 16;

/**
 * Drags cards with a mouse, a pen or a finger, which has to hold a card for a moment so that it can
 * still scroll. The browser's own dragging is not used: it does not work in every browser or on every
 * phone, and it cannot say why a card may not land somewhere.
 */
export function DragLayer({ root, pages, layout, plan, onDrop, onRefused }: DragLayerProps) {
  const [view, setView] = useState<View | null>(null);
  const [note, setNote] = useState("");
  const now = useRef<View | null>(null);

  const show = (next: View | null): void => {
    now.current = next;
    setView(next);
  };

  const findDragged = useEffectEvent((source: Element): Dragged | null => {
    if (source.closest("[role=menu]")) return null;
    const spot = source.closest<HTMLElement>(".card-row, .sheet[data-side=front] .slot-spot");
    const [, number, entryId] = /^(\d+):(.*)$/s.exec(spot?.dataset["spot"] ?? "") ?? [];
    const from = pages.find((p) => p.number === Number(number));
    const row = from?.rows.find((r) => r.entry.id === entryId);
    if (!spot || !from || !row) return null;
    return { row, from, count: spot.matches(".card-row") ? row.quantity : 1 };
  });

  const findTarget = (dragged: Dragged, x: number, y: number): Target | null => {
    const under = document.elementFromPoint(x, y);
    const sheet = under?.closest<HTMLElement>(".sheet[data-side=front]");
    const section = under?.closest<HTMLElement>("[data-list-page]");
    const number = Number(sheet?.closest<HTMLElement>("[data-page]")?.dataset["page"] ?? section?.dataset["listPage"]);
    const page = pages.find((p) => p.number === number);
    if (!page) return null;
    if (sheet) {
      const spot = nearestSlot(layout, sheet.getBoundingClientRect(), x, y);
      return { page, spot, landing: plan(dragged, page, spot), element: sheet, isSheet: true };
    }
    const line = under?.closest<HTMLElement>(".card-row");
    const row = page.rows.find((r) => `${page.number}:${r.entry.id}` === line?.dataset["spot"]);
    const own = page.rows.findIndex((r) => r.entry.id === dragged.row.entry.id);
    const spot: Spot =
      row ? { beside: row.entry.id, after: page.number === dragged.from.number && own < page.rows.indexOf(row) } : layout.slots.length;
    const element = line ?? section;
    return element ? { page, spot, landing: plan(dragged, page, spot), element, isSheet: false } : null;
  };

  const moveTo = useEffectEvent((dragged: Dragged, x: number, y: number, isTouch: boolean): void =>
    show({ dragged, x, y, isTouch, target: findTarget(dragged, x, y) }),
  );

  const letGo = useEffectEvent((): void => {
    const { dragged, target } = now.current ?? {};
    show(null);
    if (!dragged || !target) return;
    if ("refused" in target.landing) {
      setNote(target.landing.refused);
      onRefused(target.landing.refused);
    } else if ("slot" in target.landing) onDrop(dragged, target.page, target.spot);
  });

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let press: { dragged: Dragged; id: number; x: number; y: number; isTouch: boolean; hold: number } | null = null;
    let frame = 0;
    let pane: Element | null = null;

    const lift = (): void => {
      if (!press) return;
      clearTimeout(press.hold);
      document.documentElement.classList.add("is-dragging");
      getSelection()?.removeAllRanges();
      moveTo(press.dragged, press.x, press.y, press.isTouch);
      frame = requestAnimationFrame(scroll);
    };
    const end = (): void => {
      if (press) clearTimeout(press.hold);
      press = null;
      pane = null;
      cancelAnimationFrame(frame);
      document.documentElement.classList.remove("is-dragging");
    };
    const cancel = (): void => {
      end();
      if (now.current) show(null);
    };

    /** Scrolls the list or the pages while a card is held near an edge. */
    const scroll = (): void => {
      const held = now.current;
      if (!held) return;
      pane = scrollPane(document.elementFromPoint(held.x, held.y)) ?? pane;
      const isPage = pane === document.scrollingElement;
      const box = pane?.getBoundingClientRect();
      const top = isPage ? 0 : (box?.top ?? 0);
      const bottom = isPage ? innerHeight : (box?.bottom ?? innerHeight);
      const near = held.y < top + EDGE ? held.y - top - EDGE : Math.max(0, held.y - bottom + EDGE);
      const before = pane?.scrollTop;
      if (near !== 0) pane?.scrollBy(0, Math.max(-1, Math.min(1, near / EDGE)) * FASTEST_SCROLL);
      if (pane?.scrollTop !== before) moveTo(held.dragged, held.x, held.y, held.isTouch);
      frame = requestAnimationFrame(scroll);
    };

    const stopClick = (click: MouseEvent): void => {
      click.preventDefault();
      click.stopPropagation();
      allowClicks();
    };
    const allowClicks = (): void => window.removeEventListener("click", stopClick, { capture: true });

    const onDown = (event: PointerEvent): void => {
      allowClicks();
      setNote("");
      if (press || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
      const dragged = element.contains(event.target) ? findDragged(event.target) : null;
      if (!dragged) return;
      const isTouch = event.pointerType === "touch";
      // The move button is only for moving, so a finger does not need to hold it first.
      const isHandle = event.target.closest(":is(.card-row, .slot-actions) [data-icon=move]") !== null;
      const hold = isTouch && !isHandle ? window.setTimeout(lift, HOLD_MS) : 0;
      press = { dragged, id: event.pointerId, x: event.clientX, y: event.clientY, isTouch, hold };
    };
    const onMove = (event: PointerEvent): void => {
      if (press?.id !== event.pointerId) return;
      if (now.current) return moveTo(press.dragged, event.clientX, event.clientY, press.isTouch);
      const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
      if (press.hold && distance > TOUCH_SLACK) end();
      else if (!press.hold && distance > MOUSE_SLACK) {
        press = { ...press, x: event.clientX, y: event.clientY };
        lift();
      }
    };
    const onUp = (event: PointerEvent): void => {
      if (press?.id !== event.pointerId) return;
      end();
      if (!now.current) return;
      // Letting go also clicks what the press began on, which would select the card.
      window.addEventListener("click", stopClick, { capture: true });
      setTimeout(allowClicks, 50);
      letGo();
    };
    const onCancel = (event: PointerEvent): void => {
      if (press?.id === event.pointerId) cancel();
    };
    const onKey = (event: KeyboardEvent): void => {
      setNote("");
      if (event.key !== "Escape" || !now.current) return;
      event.stopImmediatePropagation();
      cancel();
    };
    const onTouchMove = (event: TouchEvent): void => {
      if (now.current) event.preventDefault();
    };
    const onMenu = (event: Event): void => {
      if (press?.isTouch) event.preventDefault();
    };
    /** Links and pictures would start the browser's own drag. */
    const onNativeDrag = (event: Event): void => {
      if (press) event.preventDefault();
    };

    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, { capture: true });
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("contextmenu", onMenu);
    element.addEventListener("dragstart", onNativeDrag);
    return () => {
      end();
      allowClicks();
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, { capture: true });
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("contextmenu", onMenu);
      element.removeEventListener("dragstart", onNativeDrag);
    };
  }, [root]);

  if (!view) return note ? <p className="drag-note" aria-hidden="true">{note}</p> : null;
  const { dragged, target } = view;
  const { card } = dragged.row;
  const art = facesOf(card)?.[0].previewUrl;
  const landing = target?.landing;
  return (
    <>
      {target && landing && "slot" in landing && createPortal(<Marker target={target} slot={landing.slot} count={dragged.count} layout={layout} />, target.element)}
      <div
        className="drag-ghost"
        data-touch={view.isTouch}
        data-refused={landing !== undefined && "refused" in landing}
        aria-hidden="true"
        style={{ left: view.x, top: view.y }}
      >
        {art && <img src={art} alt="" width={50} height={70} />}
        <p>
          {dragged.count > 1 && <strong>{plural(dragged.count, "copy", "copies")}. </strong>}
          {words(target)}
        </p>
      </div>
    </>
  );
}

function words(target: Target | null): string {
  if (!target) return "Drop on a page";
  if ("refused" in target.landing) return target.landing.refused;
  if ("stays" in target.landing) return "Stays here";
  return `Page ${target.page.number}, spot ${target.landing.slot + 1}`;
}

/** Outlines the slots the cards will fill, or draws a line between two rows of the list. */
function Marker({ target, slot, count, layout }: { target: Target; slot: number; count: number; layout: SheetLayout }) {
  if (!target.isSheet) {
    const after = typeof target.spot === "number" || target.spot.after;
    return <div className="drop-line" data-after={after} />;
  }
  const { paper } = layout;
  return layout.slots.slice(slot, slot + count).map((rect, i) => (
    <div
      key={i}
      className="drop-slot"
      style={{
        left: `${(rect.x / paper.width) * 100}%`,
        top: `${(rect.y / paper.height) * 100}%`,
        width: `${(rect.width / paper.width) * 100}%`,
        height: `${(rect.height / paper.height) * 100}%`,
      }}
    />
  ));
}

function nearestSlot({ slots, paper }: SheetLayout, sheet: DOMRect, x: number, y: number): number {
  const scale = paper.width / sheet.width;
  const away = slots.map((slot) =>
    Math.hypot((x - sheet.left) * scale - slot.x - slot.width / 2, (y - sheet.top) * scale - slot.y - slot.height / 2),
  );
  return away.indexOf(Math.min(...away));
}

/** On a phone the list and the pages scroll together, as one page. */
function scrollPane(under: Element | null): Element | null {
  const pane = under?.closest(".pages, .sidebar");
  if (!pane) return null;
  return getComputedStyle(pane).overflowY === "auto" ? pane : document.scrollingElement;
}
