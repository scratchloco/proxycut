import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTooltip } from "./useTooltip";

interface MenuAction {
  label: string;
  /** Draws a line above, to set this item and the ones after it apart. */
  startsSection?: boolean;
  /** Tells apart items with the same label. */
  id?: string;
  /** A second, quieter line. */
  detail?: string;
  disabled?: boolean;
  /** Makes this a switch that is on or off. The menu stays open, so the change can be seen. */
  checked?: boolean;
  onSelect: () => void;
}

/** Goes to another page. */
interface MenuLink {
  label: string;
  startsSection?: boolean;
  href: string;
}

export type MenuItem = MenuAction | MenuLink;

export interface MenuGroup {
  label: string;
  items: readonly MenuItem[];
}

interface MenuProps {
  /** Read by screen readers. The visible content can be shorter. */
  label: string;
  /** Shown on hover and keyboard focus while the menu is closed. */
  tip?: string;
  className?: string;
  /** Lets other parts of the app find the button, like the `icon` of an IconButton. */
  icon?: string;
  /** Shown above the items. */
  heading?: string;
  /** Shown before the other items, each under its label. */
  groups?: readonly MenuGroup[];
  items: readonly MenuItem[];
  onOpen?: () => void;
  /** For actions that are often repeated, such as adding a copy. */
  staysOpen?: boolean;
  tabIndex?: number | undefined;
  children: ReactNode;
}

/** Plain items and switches. */
const ITEMS = "[role^=menuitem]";

/** A button with a short list of actions. Arrow keys move through it, and Escape closes it. */
export function Menu({ label, tip, className, icon, heading, groups = [], items, onOpen, staysOpen = false, tabIndex, children }: MenuProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { handlers, tooltip, setShown } = useTooltip(tip ?? "");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const options = (): HTMLElement[] => [...(root.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent): void => {
    const all = options();
    const at = all.findIndex((option) => option === document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      all.at(next % all.length)?.focus();
    } else if (event.key === "Escape") {
      // Escape also clears the selected cards, which should wait for a second press.
      event.nativeEvent.stopImmediatePropagation();
      setOpen(false);
      button.current?.focus();
    } else if (event.key === "Tab") setOpen(false);
  };

  const show = (item: MenuItem): ReactNode => (
    <Fragment key={"href" in item ? item.label : (item.id ?? item.label)}>
      {item.startsSection && <hr />}
      {showItem(item)}
    </Fragment>
  );

  const showItem = (item: MenuItem): ReactNode =>
    "href" in item ? (
      <a role="menuitem" tabIndex={-1} href={item.href}>
        {item.label}
      </a>
    ) : (
      <button
        type="button"
        role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
        aria-checked={item.checked}
        tabIndex={-1}
        aria-disabled={item.disabled}
        onClick={() => {
          if (item.disabled) return;
          if (staysOpen || item.checked !== undefined) return item.onSelect();
          setOpen(false);
          // Dialogs send focus back to whatever had it when they opened.
          button.current?.focus();
          item.onSelect();
        }}
      >
        {item.label}
        {item.detail && " "}
        {item.detail && <span className="hint">{item.detail}</span>}
        {item.checked !== undefined && <span className="switch" aria-hidden="true" />}
      </button>
    );

  return (
    <div ref={root} className="menu">
      <button
        ref={button}
        type="button"
        className={className}
        data-icon={icon}
        tabIndex={tabIndex}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        {...(tip && handlers)}
        onClick={() => {
          setShown(false);
          if (!open) onOpen?.();
          setOpen(!open);
        }}
      >
        {children}
        {!open && tooltip}
      </button>
      {open && (
        <div id={id} role="menu" tabIndex={-1} aria-label={heading ? `${label}, ${heading}` : label} onKeyDown={onKeyDown}>
          {heading && (
            <span className="menu-heading" aria-hidden="true">
              {heading}
            </span>
          )}
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <span className="menu-heading" aria-hidden="true">
                {group.label}
              </span>
              {group.items.map(show)}
            </div>
          ))}
          {items.map(show)}
        </div>
      )}
    </div>
  );
}
