import { MAX_COPIES } from "../core/deck";
import type { PageRow } from "../core/pagination";
import { Menu } from "./Menu";

interface QuantityMenuProps {
  row: PageRow;
  /** Read by screen readers. */
  label: string;
  /** Empty slots on the page. */
  free: number;
  tabIndex?: number | undefined;
  onQuantity: (quantity: number) => void;
}

/** Shows how many copies of a card the deck prints, and changes that. */
export function QuantityMenu({ row: { entry }, label, free, tabIndex, onQuantity }: QuantityMenuProps) {
  return (
    <Menu
      label={label}
      tip="Change quantity"
      className="quantity"
      tabIndex={tabIndex}
      staysOpen
      items={[
        { label: "Increase", disabled: entry.quantity >= MAX_COPIES, onSelect: () => onQuantity(entry.quantity + 1) },
        { label: "Decrease", disabled: entry.quantity <= 1, onSelect: () => onQuantity(entry.quantity - 1) },
        {
          label: "Fill the page",
          disabled: free === 0 || entry.quantity + free > MAX_COPIES,
          onSelect: () => onQuantity(entry.quantity + free),
        },
      ]}
    >
      {entry.quantity}
    </Menu>
  );
}
