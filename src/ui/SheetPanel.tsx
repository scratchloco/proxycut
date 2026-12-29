import { useId } from "react";
import { LETTER_SHEET, type SheetSettings } from "../core/sheet";

interface Measurement {
  label: string;
  /** Smallest and largest value allowed. */
  range: readonly [number, number];
  read: (sheet: SheetSettings) => number;
  write: (sheet: SheetSettings, value: number) => SheetSettings;
}

const mark = (label: string, key: keyof SheetSettings["marks"]): Measurement => ({
  label,
  range: [0, 40],
  read: (sheet) => sheet.marks[key],
  write: (sheet, value) => ({ ...sheet, marks: { ...sheet.marks, [key]: value } }),
});

const back = (label: string, key: keyof SheetSettings["back"]): Measurement => ({
  label,
  range: [-5, 5],
  read: (sheet) => sheet.back[key],
  write: (sheet, value) => ({ ...sheet, back: { ...sheet.back, [key]: value } }),
});

const MEASUREMENTS: readonly Measurement[] = [
  { label: "Gap between cards", range: [0, 40], read: (s) => s.gap, write: (s, gap) => ({ ...s, gap }) },
  { label: "Bleed around the outside", range: [0, 40], read: (s) => s.outerBleed, write: (s, outerBleed) => ({ ...s, outerBleed }) },
  mark("Cameo Marks: distance from paper edge", "inset"),
  mark("Cameo Marks: square size", "squareSize"),
  mark("Cameo Marks: arm length", "armLength"),
  mark("Cameo Marks: line thickness", "lineThickness"),
  back("Backs: move right", "right"),
  back("Backs: move down", "down"),
  back("Backs: turn clockwise, in degrees", "clockwiseDegrees"),
];

interface SheetPanelProps {
  sheet: SheetSettings;
  problems: readonly string[];
  onChange: (sheet: SheetSettings) => void;
}

export function SheetPanel({ sheet, problems, onChange }: SheetPanelProps) {
  const id = useId();
  return (
    <>
      <details className="panel">
        <summary>Sheet measurements</summary>
        <p className="hint">
          {sheet.paper.name}, in millimeters. These are starting values until a test sheet has been printed and cut.
        </p>
        <div className="measurements">
          {MEASUREMENTS.map(({ label, range: [min, max], read, write }, i) => {
            const value = read(sheet);
            const commit = (input: HTMLInputElement): void => {
              const next = input.valueAsNumber;
              if (!Number.isFinite(next) || !input.validity.valid) input.value = String(value);
              else if (next !== value) onChange(write(sheet, next));
            };
            return (
              <div key={label}>
                <label htmlFor={`${id}-${i}`}>{label}</label>
                <input
                  // A new key shows the new value after undo or reset.
                  key={value}
                  id={`${id}-${i}`}
                  type="number"
                  min={min}
                  max={max}
                  step="any"
                  defaultValue={value}
                  onBlur={(event) => commit(event.target)}
                  onKeyDown={(event) => event.key === "Enter" && commit(event.currentTarget)}
                />
              </div>
            );
          })}
        </div>
        <button
          type="button"
          disabled={MEASUREMENTS.every(({ read }) => read(sheet) === read(LETTER_SHEET))}
          onClick={() => {
            const { labels, cameoMarks, cutMarks } = sheet;
            onChange({ ...LETTER_SHEET, labels, cameoMarks, cutMarks });
          }}
        >
          Reset measurements
        </button>
      </details>
      <div role="alert">
        {problems.map((problem) => (
          <p key={problem} className="error">
            {problem}
          </p>
        ))}
      </div>
    </>
  );
}
