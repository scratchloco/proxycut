import { useTooltip } from "./useTooltip";

const ICONS = {
  refresh: "M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  minus: "M6 12h12",
  plus: "M6 12h12M12 6v12",
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1",
} as const;

interface IconButtonProps {
  icon: keyof typeof ICONS;
  /** Read by screen readers, and shown on hover and keyboard focus. */
  label: string;
  /** Opens a dialog. */
  opensDialog?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onClick: () => void;
}

export function IconButton({ icon, label, opensDialog, disabled = false, busy = false, onClick }: IconButtonProps) {
  const { handlers, tooltip, setShown } = useTooltip(label);
  return (
    <button
      type="button"
      className="icon-button"
      data-icon={icon}
      data-busy={busy}
      aria-label={label}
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
