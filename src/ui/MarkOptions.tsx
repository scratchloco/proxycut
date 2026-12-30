import { useId } from "react";
import {
  CUT_MARK_COLORS,
  CUT_MARK_STYLES,
  CUT_MARK_WIDTHS,
  fitsCameo,
  printsCameoMarks,
  type CutMarkLook,
  type SheetSettings,
} from "../core/sheet";

export type MarkChange = Partial<Pick<SheetSettings, "cameoMarks" | "cutMarks">>;

interface MarkOptionsProps {
  sheet: SheetSettings;
  onChange: (marks: MarkChange) => void;
  /** Changes how the cut marks look. */
  onLook: (sheet: SheetSettings, announcement: string) => void;
}

/** Which marks print, how they look, and what to know about that choice. */
export function MarkOptions({ sheet, onChange, onLook }: MarkOptionsProps) {
  const { cameoMarks, cutMarks, cutMarkLook, touching } = sheet;
  const canUseCameo = fitsCameo(sheet);
  const setLook = (change: Partial<CutMarkLook>): void =>
    onLook({ ...sheet, cutMarkLook: { ...cutMarkLook, ...change } }, "Cut marks changed");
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
      {cutMarks && (
        <div className="sheet-choices">
          <Choice label="Where cut marks go" value={cutMarkLook.style} choices={CUT_MARK_STYLES} onPick={(style) => setLook({ style })} />
          <Choice label="Cut mark color" value={cutMarkLook.color} choices={CUT_MARK_COLORS} onPick={(color) => setLook({ color })} />
          <Choice label="Cut mark thickness" value={cutMarkLook.width} choices={CUT_MARK_WIDTHS} onPick={(width) => setLook({ width })} />
        </div>
      )}
      {canUseCameo && !cameoMarks && <p className="needs-version">The Cameo cannot cut these sheets, because Cameo Marks are off.</p>}
      {!canUseCameo && !cutMarks && <p className="needs-version">Nothing will show where to cut, because cut marks are off.</p>}
      {cutMarks && (
        <p className="hint">
          {touching
            ? "Between two cards, cut down the middle of the mark. Around the outside, cut along the side closest to the card."
            : "Cut along the side of each mark that is closest to the card."}
          {(cutMarkLook.color === "green" || cutMarkLook.color === "yellow") &&
            " Lines at the paper's edges stay black, because light colors are hard to see on white paper."}
          {cutMarkLook.style === "margins" &&
            " Line up a ruler from one edge of the paper to the other, and stop each cut before the paper's edge so the other marks stay in place."}
          {printsCameoMarks(sheet) &&
            " If the Cameo does the cutting, turn Cut marks off. They touch the edges of the cards, so a small shift could leave a trace."}
        </p>
      )}
    </fieldset>
  );
}

interface ChoiceProps<K extends string> {
  label: string;
  value: K;
  /** The words for each choice. */
  choices: Readonly<Record<K, string>>;
  onPick: (value: K) => void;
}

function Choice<K extends string>({ label, value, choices, onPick }: ChoiceProps<K>) {
  const id = useId();
  const keys = Object.keys(choices) as K[];
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={({ target }) => {
          const picked = keys.find((key) => key === target.value);
          if (picked) onPick(picked);
        }}
      >
        {keys.map((key) => (
          <option key={key} value={key}>
            {choices[key]}
          </option>
        ))}
      </select>
    </div>
  );
}
