import { useId } from "react";
import { backOf, fitsCameo, isPortrait, LETTER_SHEET, type BackCorrection, type SheetSettings } from "../core/sheet";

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

const GAP: Measurement = {
  label: "Gap between cards",
  range: [0, 40],
  read: (sheet) => sheet.gap,
  write: (sheet, gap) => ({ ...sheet, gap }),
};

const back = (label: string, key: keyof BackCorrection): Measurement => ({
  label,
  range: [-5, 5],
  read: (sheet) => backOf(sheet)[key],
  write: (sheet, value) => ({ ...sheet, [isPortrait(sheet) ? "portraitBack" : "back"]: { ...backOf(sheet), [key]: value } }),
});

/** Only the measurements that change something on this sheet. */
const groupsFor = (sheet: SheetSettings): Record<string, readonly Measurement[]> => ({
  Cards: [
    ...(sheet.touching ? [] : [GAP]),
    { label: "Bleed around the outside", range: [0, 40], read: (s) => s.outerBleed, write: (s, outerBleed) => ({ ...s, outerBleed }) },
  ],
  ...(fitsCameo(sheet) && {
    "Cameo Marks": [
      mark("Distance from paper edge", "inset"),
      mark("Square size", "squareSize"),
      mark("Arm length", "armLength"),
      mark("Line thickness", "lineThickness"),
    ],
  }),
  Backs: [back("Move right", "right"), back("Move down", "down"), back("Turn clockwise, in degrees", "clockwiseDegrees")],
});

interface SheetFieldsProps {
  sheet: SheetSettings;
  onChange: (sheet: SheetSettings, announcement: string) => void;
}

/** Where everything sits on the sheet, and what prints in its margin. */
export function SheetFields({ sheet, onChange }: SheetFieldsProps) {
  const id = useId();
  const groups = groupsFor(sheet);
  const measurements = Object.values(groups).flat();
  return (
    <>
      <label className="field-inline">
        <input
          type="checkbox"
          checked={sheet.labels}
          onChange={({ target: { checked: labels } }) => onChange({ ...sheet, labels }, labels ? "Sheet labels on" : "Sheet labels off")}
        />
        Print the deck name and page number in the margin
      </label>
      <p className="hint">
        {sheet.paper.name}, in millimeters. These are starting values until a test sheet has been printed and cut.
      </p>
      {Object.entries(groups).map(([group, inGroup]) => (
        <fieldset key={group} className="measurements">
          <legend>{group}</legend>
          {inGroup.map(({ label, range: [min, max], read, write }) => {
            const value = read(sheet);
            const field = `${id}-${group}-${label}`.replaceAll(" ", "-");
            const commit = (input: HTMLInputElement): void => {
              const next = input.valueAsNumber;
              if (!Number.isFinite(next) || !input.validity.valid) input.value = String(value);
              else if (next !== value) onChange(write(sheet, next), "Sheet measurements changed");
            };
            return (
              <div key={label}>
                <label htmlFor={field}>{label}</label>
                <input
                  // A new key shows the new value after undo or reset.
                  key={value}
                  id={field}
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
        </fieldset>
      ))}
      <button
        type="button"
        disabled={measurements.every(({ read }) => read(sheet) === read(LETTER_SHEET))}
        onClick={() =>
          onChange(
            measurements.reduce((reset, { read, write }) => write(reset, read(LETTER_SHEET)), sheet),
            "Sheet measurements reset",
          )
        }
      >
        Reset measurements
      </button>
    </>
  );
}
