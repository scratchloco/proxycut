import { useTooltip } from "./useTooltip";

interface SavedPillProps {
  state: "Saved" | "Saving" | "Not saved";
  savedAt: Date | null;
}

const TIME = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

/** Whether the deck is saved. A button, so that touch and the keyboard can show the time too. */
export function SavedPill({ state, savedAt }: SavedPillProps) {
  const detail = savedAt ? `Last saved ${TIME.format(savedAt)}` : "Not saved yet";
  const { handlers, tooltip, setShown } = useTooltip(detail);
  return (
    <button type="button" className="saved-pill" data-state={state} {...handlers} onClick={() => setShown(true)}>
      {state}
      <span className="visually-hidden">. {detail}</span>
      {tooltip}
    </button>
  );
}
