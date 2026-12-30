import { useId } from "react";
import { backOf, isPortrait, LETTER_SHEET, type BackCorrection, type SheetSettings } from "../core/sheet";
import { HelpTip } from "./HelpTip";

interface Measurement {
  label: string;
  /** What it is for. */
  help: string;
  /** Smallest and largest value allowed. */
  range: readonly [number, number];
  read: (sheet: SheetSettings) => number;
  write: (sheet: SheetSettings, value: number) => SheetSettings;
}

const mark = (label: string, key: keyof SheetSettings["marks"], help: string): Measurement => ({
  label,
  help,
  range: [0, 40],
  read: (sheet) => sheet.marks[key],
  write: (sheet, value) => ({ ...sheet, marks: { ...sheet.marks, [key]: value } }),
});

const gapFor = ({ printBleed }: SheetSettings): Measurement => ({
  label: "Gap between cards",
  help: `The space between neighboring cards. ${printBleed ? "Their art runs into it, so a cut that is slightly off does not leave a white edge. " : ""}If you cut with a Cameo, download the cut file again after changing this.`,
  range: [0, 40],
  read: (sheet) => sheet.gap,
  write: (sheet, gap) => ({ ...sheet, gap }),
});

const back = (label: string, key: keyof BackCorrection, help: string): Measurement => ({
  label,
  help,
  range: [-5, 5],
  read: (sheet) => backOf(sheet)[key],
  write: (sheet, value) => ({ ...sheet, [isPortrait(sheet) ? "portraitBack" : "back"]: { ...backOf(sheet), [key]: value } }),
});

const OUTER_BLEED: Measurement = {
  label: "Bleed around the outside",
  help: "How far the art prints past the outer edges of the whole block of cards. It keeps a cut that is slightly off from leaving a white edge. Between cards, the gap does this.",
  range: [0, 40],
  read: (s) => s.outerBleed,
  write: (s, outerBleed) => ({ ...s, outerBleed }),
};

const BACKS: readonly Measurement[] = [
  back(
    "Move right",
    "right",
    "Shifts every printed back to the right, for when backs do not line up with their fronts. Use a minus number to shift left. The test sheet shows how much you need.",
  ),
  back(
    "Move down",
    "down",
    "Shifts every printed back down, for when backs do not line up with their fronts. Use a minus number to shift up. The test sheet shows how much you need.",
  ),
  back(
    "Turn clockwise, in degrees",
    "clockwiseDegrees",
    "Turns every printed back a little, for when backs come out tilted compared to their fronts. Use a minus number to turn the other way.",
  ),
];

type Groups = Readonly<Record<string, readonly Measurement[]>>;

const CAMEO_MARKS: Groups = {
  "Cameo Marks": [
    mark(
      "Distance from paper edge",
      "inset",
      "How far the three marks sit from the edge of the paper. Raise it if your printer cuts the marks off. Silhouette Studio calls this inset.",
    ),
    mark(
      "Square size",
      "squareSize",
      "How wide and tall the solid square at the top left is. Keep the starting value unless the square in Silhouette Studio is a different size.",
    ),
    mark(
      "Arm length",
      "armLength",
      "How long the lines of the two corner marks are, at the top right and bottom left. Silhouette Studio calls this length.",
    ),
    mark(
      "Line thickness",
      "lineThickness",
      "How thick the lines of the two corner marks are. Silhouette Studio calls this thickness.",
    ),
  ],
};

/** Only the measurements that change something on this sheet. */
const groupsFor = (sheet: SheetSettings): Groups => {
  const cards = [...(sheet.touching ? [] : [gapFor(sheet)]), ...(sheet.printBleed ? [OUTER_BLEED] : [])];
  return { ...(cards.length > 0 && { Cards: cards }), Backs: BACKS };
};

interface SheetFieldsProps {
  sheet: SheetSettings;
  onChange: (sheet: SheetSettings, announcement: string) => void;
}

/** Whether art prints past the edges of the cards. */
export function BleedField({ sheet, onChange }: SheetFieldsProps) {
  return (
    <div className="help-area with-help">
      <label className="field-inline">
        <input
          type="checkbox"
          checked={sheet.printBleed}
          onChange={({ target: { checked: printBleed } }) => onChange({ ...sheet, printBleed }, printBleed ? "Bleed on" : "Bleed off")}
        />
        Print bleed around the cards
      </label>
      <HelpTip topic="Bleed">
        Bleed is extra art past the edges of each card. With it, a cut that is slightly off does not leave a white edge. Without it, the
        paper between the cards stays white. The cuts stay in the same place either way, so a Cameo cut file still fits.
      </HelpTip>
    </div>
  );
}

/** What prints in the margin of each sheet, besides marks. */
export function MarginLabelField({ sheet, onChange }: SheetFieldsProps) {
  return (
    <div className="help-area with-help">
      <label className="field-inline">
        <input
          type="checkbox"
          checked={sheet.labels}
          onChange={({ target: { checked: labels } }) => onChange({ ...sheet, labels }, labels ? "Sheet labels on" : "Sheet labels off")}
        />
        Print the deck name and page number in the margin
      </label>
      <HelpTip topic="Deck name and page number">
        Helps you keep sheets in order and match backs to fronts. It prints at the bottom of the paper, outside the cards.
      </HelpTip>
    </div>
  );
}

/** Why the measurements do not work. */
export function SheetProblems({ problems }: { problems: readonly string[] }) {
  return (
    <div role="alert" className="sheet-problems">
      {problems.map((problem) => (
        <p key={problem} className="error">
          {problem}
        </p>
      ))}
    </div>
  );
}

/** Where the cards and their backs sit on the sheet. */
export function SheetFields({ sheet, onChange }: SheetFieldsProps) {
  return (
    <>
      <p className="hint">
        {sheet.paper.name}, in millimeters. These are starting values until a test sheet has been printed and cut.
      </p>
      <Measurements sheet={sheet} groups={groupsFor(sheet)} resetLabel="Reset measurements" onChange={onChange} />
    </>
  );
}

/** The marks that the Cameo finds the cards by. */
export function CameoFields({ sheet, onChange }: SheetFieldsProps) {
  return (
    <>
      <Measurements sheet={sheet} groups={CAMEO_MARKS} resetLabel="Reset Cameo Marks" onChange={onChange} />
      <p className="hint">In millimeters. They have to match the registration marks in Silhouette Studio.</p>
    </>
  );
}

interface MeasurementsProps extends SheetFieldsProps {
  groups: Groups;
  resetLabel: string;
}

function Measurements({ sheet, groups, resetLabel, onChange }: MeasurementsProps) {
  const id = useId();
  const measurements = Object.values(groups).flat();
  return (
    <>
      {Object.entries(groups).map(([group, inGroup]) => (
        <fieldset key={group} className="measurements">
          <legend>{group}</legend>
          {inGroup.map(({ label, help, range: [min, max], read, write }) => {
            const value = read(sheet);
            const field = `${id}-${group}-${label}`.replaceAll(" ", "-");
            const commit = (input: HTMLInputElement): void => {
              const next = input.valueAsNumber;
              if (!Number.isFinite(next) || !input.validity.valid) input.value = String(value);
              else if (next !== value) onChange(write(sheet, next), "Sheet measurements changed");
            };
            return (
              <div key={label} className="help-area">
                <span className="with-help">
                  <label htmlFor={field}>{label}</label>
                  <HelpTip topic={label}>{help}</HelpTip>
                </span>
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
        {resetLabel}
      </button>
    </>
  );
}
