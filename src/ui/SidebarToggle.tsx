import { useTooltip } from "./useTooltip";

interface SidebarToggleProps {
  /** The id of what it hides. */
  controls: string;
  isHidden: boolean;
  onToggle: () => void;
}

/** A tab on the edge between the card list and the pages. It stays in place of the list once that is hidden. */
export function SidebarToggle({ controls, isHidden, onToggle }: SidebarToggleProps) {
  const label = isHidden ? "Show card list" : "Hide card list";
  const { handlers, tooltip, setShown } = useTooltip(label);
  return (
    <button
      type="button"
      className="sidebar-toggle"
      aria-label={label}
      aria-controls={controls}
      {...handlers}
      onClick={() => {
        setShown(false);
        onToggle();
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={isHidden ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
      </svg>
      {tooltip}
    </button>
  );
}
