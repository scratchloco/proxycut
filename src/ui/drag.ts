import type { DragEvent } from "react";
import type { PageRow } from "../core/pagination";
import { cardName } from "../core/cards";

export interface Dragged {
  entryId: string;
  count: number;
}

/** What is being dragged. Browsers hide drag data until the drop, so it is kept here. */
let dragged: Dragged | null = null;

export const dragSource = (row: PageRow, count: number) => ({
  draggable: true,
  onDragStart: (event: DragEvent): void => {
    dragged = { entryId: row.entry.id, count };
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", cardName(row.card));
  },
  onDragEnd: (): void => {
    dragged = null;
  },
});

interface DropOptions {
  canDrop: (dragged: Dragged) => boolean;
  onDrop: (dragged: Dragged) => void;
  setOver: (over: boolean) => void;
}

export const dropTarget = ({ canDrop, onDrop, setOver }: DropOptions) => ({
  onDragOver: (event: DragEvent): void => {
    if (!dragged || !canDrop(dragged)) return;
    event.preventDefault();
    setOver(true);
  },
  onDragLeave: (): void => setOver(false),
  onDrop: (event: DragEvent): void => {
    event.preventDefault();
    setOver(false);
    if (dragged && canDrop(dragged)) onDrop(dragged);
  },
});
