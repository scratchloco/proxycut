import type { SheetSettings } from "../core/sheet";

export type MarkChange = Partial<Pick<SheetSettings, "cameoMarks" | "cutMarks">>;

interface MarkOptionsProps {
  sheet: SheetSettings;
  onChange: (marks: MarkChange) => void;
}

/** Which marks print, and what to know about that choice. */
export function MarkOptions({ sheet: { cameoMarks, cutMarks }, onChange }: MarkOptionsProps) {
  return (
    <fieldset className="mark-options">
      <legend>Marks to print</legend>
      <label className="field-inline">
        <input type="checkbox" checked={cameoMarks} onChange={(e) => onChange({ cameoMarks: e.target.checked })} />
        Cameo Marks
      </label>
      <label className="field-inline">
        <input type="checkbox" checked={cutMarks} onChange={(e) => onChange({ cutMarks: e.target.checked })} />
        Cut marks, for cutting by hand
      </label>
      {!cameoMarks && <p className="needs-version">The Cameo cannot cut these sheets, because Cameo Marks are off.</p>}
      {cutMarks && (
        <p className="hint">
          Cut along the side of each mark that is closest to the card.
          {cameoMarks &&
            " If the Cameo does the cutting, turn Cut marks off. They touch the edges of the cards, so a small shift could leave a trace."}
        </p>
      )}
    </fieldset>
  );
}
