import { useEffect, useRef } from "react";
import type { Sides } from "../core/cards";
import type { Page } from "../core/pagination";
import { plural } from "../import/request";

interface MoveDialogProps {
  /** What moves, such as a card's name. */
  subject: string;
  count: number;
  /** Left out when the cards are of both kinds, which cannot share a page. */
  sides: Sides | undefined;
  /** Null when the cards come from several pages. */
  from: Page | null;
  pages: readonly Page[];
  /** How many cards can still be placed by hand on a page. */
  roomOn: (page: Page) => number;
  onMove: (toPage: number) => void;
  /** Lets go of the page the card was placed on. Left out when it was not placed by hand. */
  onUnpin?: () => void;
  onClose: () => void;
}

export function MoveDialog({ subject, count, sides, from, pages, roomOn, onMove, onUnpin, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const matching = pages.filter((page) => page.sides === sides);
  const others = matching.filter((page) => page !== from);
  const alone = from !== null && from.rows.length === 1 && from === matching.at(-1);
  return (
    <dialog ref={dialog} className="move-dialog" aria-labelledby="move-title" onClose={onClose}>
      <h2 id="move-title">Move {subject}</h2>
      <p>
        {sides
          ? `${count === 1 ? "The card stays" : "They stay"} on the page you choose. Other cards shift to make room.`
          : "You selected both single-faced and double-faced cards. They print on different pages, so move one kind at a time."}
        {sides === "two-sided" && " Double-faced cards can only go on two-sided pages."}
      </p>
      <ul>
        {others.map((page) => {
          const fits = roomOn(page) >= count;
          return (
            <li key={page.index}>
              <button type="button" disabled={!fits} onClick={() => onMove(page.index)}>
                Page {page.number}
                {!fits && ` (only ${plural(roomOn(page), "slot")} not already placed by hand)`}
              </button>
            </li>
          );
        })}
        {sides && !alone && (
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
      {others.length === 0 && alone && !onUnpin && <p>This card is already on the only page.</p>}
      <button type="button" onClick={() => dialog.current?.close()}>
        Cancel
      </button>
    </dialog>
  );
}
