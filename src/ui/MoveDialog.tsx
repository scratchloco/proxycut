import { useEffect, useRef } from "react";
import { cardName, isCustom } from "../core/cards";
import type { Page, PageRow } from "../core/pagination";
import { plural } from "../import/request";

interface MoveDialogProps {
  row: PageRow;
  from: Page;
  pages: readonly Page[];
  /** How many cards can still be placed by hand on a page. */
  roomOn: (page: Page) => number;
  onMove: (toPage: number) => void;
  onUnpin: () => void;
  onClose: () => void;
}

export function MoveDialog({ row, from, pages, roomOn, onMove, onUnpin, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const matching = pages.filter((page) => page.sides === from.sides);
  const others = matching.filter((page) => page !== from);
  const alone = from.rows.length === 1 && from === matching.at(-1);
  const subject = row.quantity === 1 ? cardName(row.card) : `${row.quantity} copies of ${cardName(row.card)}`;
  return (
    <dialog ref={dialog} className="move-dialog" aria-labelledby="move-title" onClose={onClose}>
      <h2 id="move-title">Move {subject}</h2>
      <p>
        The card stays on the page you choose. Other cards shift to make room.
        {from.sides === "two-sided" && " Double-faced cards can only go on two-sided pages."}
      </p>
      <ul>
        {others.map((page) => {
          const fits = roomOn(page) >= row.quantity;
          return (
            <li key={page.index}>
              <button type="button" disabled={!fits} onClick={() => onMove(page.index)}>
                Page {page.number}
                {!fits && ` (only ${plural(roomOn(page), "slot")} not already placed by hand)`}
              </button>
            </li>
          );
        })}
        {!alone && (
          <li>
            <button type="button" onClick={() => onMove(matching.length)}>
              New page
            </button>
          </li>
        )}
        {row.entry.pinnedPage !== null && !isCustom(row.card) && (
          <li>
            <button type="button" onClick={onUnpin}>
              Place it automatically
            </button>
          </li>
        )}
      </ul>
      {others.length === 0 && alone && row.entry.pinnedPage === null && <p>This card is already on the only page.</p>}
      <button type="button" onClick={() => dialog.current?.close()}>
        Cancel
      </button>
    </dialog>
  );
}
