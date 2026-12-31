import type { ComponentProps } from "react";
import { useTooltip } from "./useTooltip";

interface Tipped {
  /**
   * Shown on hover and keyboard focus. Screen readers skip it, so the label or the content has to say the same.
   * If it says more, such as why the button is off, pass it as the `aria-description` too.
   */
  tip: string;
}

export function TippedButton({ tip, children, onClick, ...props }: Omit<ComponentProps<"button">, "type"> & Tipped) {
  const { handlers, tooltip, setShown } = useTooltip(tip);
  return (
    <button
      type="button"
      {...props}
      {...handlers}
      onClick={(event) => {
        setShown(false);
        onClick?.(event);
      }}
    >
      {children}
      {tooltip}
    </button>
  );
}

export function TippedLink({ tip, children, ...props }: ComponentProps<"a"> & Tipped) {
  const { handlers, tooltip } = useTooltip(tip);
  return (
    <a {...props} {...handlers}>
      {children}
      {tooltip}
    </a>
  );
}
