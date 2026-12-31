import type { ComponentProps } from "react";
import { Icon } from "./Icon";

/**
 * A dropdown to pick one value. It has the app's own arrow, because browsers draw theirs tight against the edge and
 * ignore the padding there.
 */
export function Select(props: ComponentProps<"select">) {
  return (
    <span className="select">
      <select {...props} />
      <Icon name="down" />
    </span>
  );
}
