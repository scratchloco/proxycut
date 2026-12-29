import { useEffect, useState } from "react";

const ICONS = {
  refresh: "M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5",
  decks: "M4 8h11v13H4zM8 8V4h12v13h-5",
  upscale: "M4 20l9-9M11 9l4 4M17 3v6M14 6h6M20 14v4M18 16h4M7 3v4M5 5h4",
  print: "M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z",
  settings: "M3 7h9M18 7h3M3 17h3M12 17h9M12 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
} as const;

interface IconButtonProps {
  icon: keyof typeof ICONS;
  /** Read by screen readers, and shown on hover and keyboard focus. */
  label: string;
  /** Opens a dialog. */
  opensDialog?: boolean;
  busy?: boolean;
  onClick: () => void;
}

export function IconButton({ icon, label, opensDialog, busy = false, onClick }: IconButtonProps) {
  const [showLabel, setShowLabel] = useState(false);

  useEffect(() => {
    if (!showLabel) return;
    // Lets the person uncover what is under the label without moving the pointer.
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setShowLabel(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showLabel]);

  return (
    <button
      type="button"
      className="icon-button"
      data-icon={icon}
      aria-label={label}
      aria-haspopup={opensDialog ? "dialog" : undefined}
      aria-disabled={busy}
      onPointerEnter={(event) => event.pointerType === "mouse" && setShowLabel(true)}
      onPointerLeave={() => setShowLabel(false)}
      onFocus={(event) => event.target.matches(":focus-visible") && setShowLabel(true)}
      onBlur={() => setShowLabel(false)}
      onClick={() => {
        setShowLabel(false);
        onClick();
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      {showLabel && (
        <span className="tooltip" aria-hidden="true">
          {label}
        </span>
      )}
    </button>
  );
}
