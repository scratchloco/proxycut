import { Icon, type IconName } from "./Icon";
import { useTooltip } from "./useTooltip";

interface IconButtonProps {
  icon: IconName;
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
      <Icon name={icon} />
      {tooltip}
    </button>
  );
}
