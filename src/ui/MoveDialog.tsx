import { useRef, useState } from "react";
import type { PageSides } from "../core/cards";
import { labelAfter, type Page } from "../core/pagination";
import { plural } from "../import/request";
import { Modal } from "./Modal";
import { Select } from "./Select";

interface MoveDialogProps {
  /** What moves, such as a card's name. */
  subject: string;
  count: number;
  /** Left out when the cards are of both kinds, which cannot share a page. */
  sides: PageSides | undefined;
  /** Null when the cards come from several pages. */
  from: Page | null;
  pages: readonly Page[];
  /** How many cards can still be placed by hand on a page. */
  roomOn: (page: Page) => number;
  onMove: (toPage: number) => void;
  /** Moves to a slot, counted from 0, on this page or another. Left out when several cards move. */
  onPlace?: (page: Page, slot: number) => void;
  /** How many slots a page has. */
  capacity: number;
  /** Lets go of the page the card was placed on. Left out when it was not placed by hand. */
  onUnpin?: () => void;
  onClose: () => void;
}

export function MoveDialog({ subject, count, sides, from, pages, roomOn, onMove, onPlace, capacity, onUnpin, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  const [slot, setSlot] = useState<number | null>(null);
  const matching = pages.filter((page) => page.sides === sides);
  const others = matching.filter((page) => page !== from);
  const offered = slot === null ? others : matching;
  const alone = from !== null && from.slots.length === count && from === matching.at(-1);
  return (
    <Modal ref={dialog} className="move-dialog" aria-labelledby="move-title" onClose={onClose}>
      <h2 id="move-title">Move {subject}</h2>
      <p>
        {sides
          ? slot !== null
            ? "Pick a page. The cards around that spot shift along in order."
            : `${count === 1 ? "The card stays" : "They stay"} on the page you choose. Other cards shift to make room.`
          : "You selected both single-faced and double-faced cards. They print on different pages, so move one kind at a time."}
        {sides === "two-sided" && " Double-faced cards can only go on two-sided pages."}
      </p>
      {onPlace && (
        <label className="field-inline spot">
          Spot on the page
          <Select
            value={slot ?? ""}
            onChange={({ target }) => setSlot(target.value === "" ? null : Number(target.value))}
          >
            <option value="">Any</option>
            {Array.from({ length: capacity }, (_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </Select>
        </label>
      )}
      <ul>
        {offered.map((page) => {
          const fits = page === from || roomOn(page) >= count;
          return (
            <li key={page.index}>
              <button type="button" disabled={!fits} onClick={() => (slot === null || !onPlace ? onMove(page.index) : onPlace(page, slot))}>
                Page {page.number}
                {labelAfter(page)}
                {page === from && " (this page)"}
                {!fits && ` (only ${plural(roomOn(page), "slot")} not already placed by hand)`}
              </button>
            </li>
          );
        })}
        {sides && !alone && slot === null && (
          <li>
            <button type="button" onClick={() => onMove(matching.length)}>
              New page
            </button>
          </li>
        )}
        {onUnpin && (
          <li>
            <button type="button" onClick={onUnpin}>
              Place it automatically
            </button>
          </li>
        )}
      </ul>
      {offered.length === 0 && alone && !onUnpin && <p>This card is already on the only page.</p>}
      <button type="button" onClick={() => dialog.current?.close()}>
        Cancel
      </button>
    </Modal>
  );
}
