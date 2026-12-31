import { useTooltip } from "./useTooltip";

/** The wand without its lower sparkle, where the upscale marks put a check or an x. */
export const WAND = "M4 20l9-9M11 9l4 4M17 3v6M14 6h6M7 3v4M5 5h4";

const ICONS = {
  refresh: "M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  minus: "M6 12h12",
  plus: "M6 12h12M12 6v12",
  art: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01",
  move: "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
  rename: "M4 20h4L19 9l-4-4L4 16zM12 8l4 4",
  remove: "M6 6l12 12M18 6L6 18",
  upscale: `${WAND}M20 14v4M18 16h4`,
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8M12 16.5h.01",
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1",
} as const;

interface IconButtonProps {
  icon: keyof typeof ICONS;
  /** Read by screen readers. */
  label: string;
  /** Shown on hover and keyboard focus. Left out, the label is shown. */
  tip?: string;
  tabIndex?: number;
  /** Opens a dialog. */
  opensDialog?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onClick: () => void;
}

export function IconButton({ icon, label, tip = label, tabIndex, opensDialog, disabled = false, busy = false, onClick }: IconButtonProps) {
  const { handlers, tooltip, setShown } = useTooltip(tip);
  return (
    <button
      type="button"
      className="icon-button"
      data-icon={icon}
      data-busy={busy}
      aria-label={label}
      tabIndex={tabIndex}
      aria-haspopup={opensDialog ? "dialog" : undefined}
      aria-disabled={busy || disabled}
      {...handlers}
      onClick={() => {
        setShown(false);
        onClick();
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      {tooltip}
    </button>
  );
}
