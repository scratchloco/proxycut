import { useId } from "react";
import { mostDistances } from "../core/cutMarks";
import {
  CUT_MARK_COLORS,
  CUT_MARK_DISTANCES,
  CUT_MARK_STYLES,
  CUT_MARK_WIDTHS,
  printsCameoMarks,
  type CutMarkLook,
  type SheetSettings,
} from "../core/sheet";

interface CutMarkOptionsProps {
  sheet: SheetSettings;
  onChange: (sheet: SheetSettings, announcement: string) => void;
}

/** Rounded down, so it never promises too much room. */
const mm = (value: number): string => `${Math.floor(value * 10 + 1e-6) / 10} mm`;

/** How the marks for cutting by hand look. They are turned on and off above the pages, or when printing. */
export function CutMarkOptions({ sheet, onChange }: CutMarkOptionsProps) {
  const { cutMarks, cutMarkLook } = sheet;
  const most = mostDistances(sheet);
  const hasCameoMarks = printsCameoMarks(sheet);
  const hasEdgeLines = cutMarkLook.style !== "corners";
  const setLook = (change: Partial<CutMarkLook>): void =>
    onChange({ ...sheet, cutMarkLook: { ...cutMarkLook, ...change } }, "Cut marks changed");
  return (
    <fieldset className="mark-options">
      <legend>Cut marks, for cutting by hand</legend>
      {!cutMarks && <p className="hint">Cut marks are off. Turn them on above the pages, or when you print.</p>}
      <div className="sheet-choices">
        <Choice label="Where cut marks go" value={cutMarkLook.style} choices={CUT_MARK_STYLES} onPick={(style) => setLook({ style })} />
        <Choice label="Cut mark color" value={cutMarkLook.color} choices={CUT_MARK_COLORS} onPick={(color) => setLook({ color })} />
        <Choice label="Cut mark thickness" value={cutMarkLook.width} choices={CUT_MARK_WIDTHS} onPick={(width) => setLook({ width })} />
        {hasEdgeLines && !hasCameoMarks && (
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
          {hasCameoMarks
            ? "To set how far cut marks are from the bleed, turn Cameo Marks off. The Cameo needs that space empty."
            : `Distance moves the marks at the paper's edges. This layout has room for up to ${mm(most.ends)} above and below the cards, and ${mm(most.sides)} at the sides. Marks set further away stop there.`}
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
