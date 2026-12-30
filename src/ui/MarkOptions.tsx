import { fitsCameo, printsCameoMarks, type SheetSettings } from "../core/sheet";

export type MarkChange = Partial<Pick<SheetSettings, "cameoMarks" | "cutMarks">>;

interface MarkOptionsProps {
  sheet: SheetSettings;
  onChange: (marks: MarkChange) => void;
}

/** Which marks print, and what to know about that choice. */
export function MarkOptions({ sheet, onChange }: MarkOptionsProps) {
  const { cameoMarks, cutMarks, cutMarkLook, touching } = sheet;
  const canUseCameo = fitsCameo(sheet);
  return (
    <fieldset className="mark-options">
      <legend>Marks to print</legend>
      {canUseCameo && (
        <label className="field-inline">
          <input type="checkbox" checked={cameoMarks} onChange={(e) => onChange({ cameoMarks: e.target.checked })} />
          Cameo Marks
        </label>
      )}
      <label className="field-inline">
        <input type="checkbox" checked={cutMarks} onChange={(e) => onChange({ cutMarks: e.target.checked })} />
        Cut marks, for cutting by hand
      </label>
      {canUseCameo && !cameoMarks && <p className="needs-version">The Cameo cannot cut these sheets, because Cameo Marks are off.</p>}
      {!canUseCameo && !cutMarks && <p className="needs-version">Nothing will show where to cut, because cut marks are off.</p>}
      {cutMarks && (
        <p className="hint">
          {touching
            ? "Between two cards, cut down the middle of the mark. Around the outside, cut along the side closest to the card."
            : "Cut along the side of each mark that is closest to the card."}
          {cutMarkLook.style === "margins" &&
            " Line up a ruler from one edge of the paper to the other, and stop each cut before the paper's edge so the other marks stay in place."}
          {printsCameoMarks(sheet) &&
            " If the Cameo does the cutting, turn Cut marks off. They touch the edges of the cards, so a small shift could leave a trace."}
        </p>
      )}
    </fieldset>
  );
}
