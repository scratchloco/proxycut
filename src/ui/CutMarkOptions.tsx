import { useId } from "react";
import { mostDistances } from "../core/cutMarks";
import {
  CUT_MARK_COLORS,
  CUT_MARK_DISTANCES,
  CUT_MARK_STYLES,
  CUT_MARK_WIDTHS,
  type CutMarkLook,
  type SheetSettings,
} from "../core/sheet";

interface CutMarkOptionsProps {
  sheet: SheetSettings;
  onChange: (sheet: SheetSettings, announcement: string) => void;
}

/** Rounded down, so it never promises too much room. */
const mm = (value: number): string => `${Math.floor(value * 10 + 1e-6) / 10} mm`;

/** Which marks print for cutting by hand, and how they look. */
export function CutMarkOptions({ sheet, onChange }: CutMarkOptionsProps) {
  const { cutMarkLook } = sheet;
  const most = mostDistances(sheet);
  const hasMarks = cutMarkLook.style !== "none";
  const hasEdgeLines = hasMarks && cutMarkLook.style !== "corners";
  const setLook = (change: Partial<CutMarkLook>): void =>
    onChange({ ...sheet, cutMarkLook: { ...cutMarkLook, ...change } }, "Cut marks changed");
  return (
    <fieldset className="mark-options">
      <legend>Cut marks</legend>
      <div className="sheet-choices">
        <Choice label="Where cut marks go" value={cutMarkLook.style} choices={CUT_MARK_STYLES} onPick={(style) => setLook({ style })} />
        {hasMarks && (
          <>
            <Choice label="Cut mark color" value={cutMarkLook.color} choices={CUT_MARK_COLORS} onPick={(color) => setLook({ color })} />
            <Choice label="Cut mark thickness" value={cutMarkLook.width} choices={CUT_MARK_WIDTHS} onPick={(width) => setLook({ width })} />
          </>
        )}
        {hasEdgeLines && (
          <Choice
            label="Distance from bleed edge"
            value={cutMarkLook.distance}
            choices={CUT_MARK_DISTANCES}
            onPick={(distance) => setLook({ distance })}
          />
        )}
      </div>
      {hasEdgeLines && (
        <p className="hint">
          Distance moves the marks at the paper&apos;s edges. This layout has room for up to {mm(most.ends)} above and below the cards, and{" "}
          {mm(most.sides)} at the sides. Marks set further away stop there.
          {cutMarkLook.color === "green" && " The marks at the paper's edges stay black, because light green is hard to see on white paper."}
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
