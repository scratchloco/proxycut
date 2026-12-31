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
import { HelpTip } from "./HelpTip";
import { Select } from "./Select";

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
        <Choice
          label="Where cut marks go"
          help="Cut marks show where to cut. Marks at the card corners sit right beside each card. Marks at the paper's edges let you line up a ruler across the whole sheet."
          value={cutMarkLook.style}
          choices={CUT_MARK_STYLES}
          onPick={(style) => setLook({ style })}
        />
        {hasMarks && (
          <>
            <Choice
              label="Cut mark color"
              help="Pick a color that stands out from your card art. Black and white shows up on both dark and light cards."
              value={cutMarkLook.color}
              choices={CUT_MARK_COLORS}
              onPick={(color) => setLook({ color })}
            />
            <Choice
              label="Cut mark thickness"
              help="Thin marks give you a more exact line to follow. Thick marks are easier to see."
              value={cutMarkLook.width}
              choices={CUT_MARK_WIDTHS}
              onPick={(width) => setLook({ width })}
            />
          </>
        )}
        {hasEdgeLines && (
          <Choice
            label={sheet.printBleed ? "Distance from bleed edge" : "Distance from card edge"}
            help="How far the marks at the paper's edges sit from the printed art. Closer marks are easier to line up with the cards. Marks further away are easier to tell apart from the art."
            value={cutMarkLook.distance}
            choices={sheet.printBleed ? CUT_MARK_DISTANCES : { ...CUT_MARK_DISTANCES, "0mm": "0 mm, touching the cards" }}
            onPick={(distance) => setLook({ distance })}
          />
        )}
      </div>
      {hasEdgeLines && (
        <p className="hint">
          Distance moves the marks at the paper&apos;s edges. This layout has room for up to {mm(most.ends)} above and below the cards, and{" "}
          {mm(most.sides)} at the sides. Marks set further away stop there.
          {cutMarkLook.color === "green" &&
            ` ${sheet.printBleed ? "The marks at the paper's edges stay" : "Without bleed, every mark prints"} black, because light green is hard to see on white paper.`}
        </p>
      )}
    </fieldset>
  );
}

interface ChoiceProps<K extends string> {
  label: string;
  /** What it is for. */
  help: string;
  value: K;
  /** The words for each choice. */
  choices: Readonly<Record<K, string>>;
  onPick: (value: K) => void;
}

function Choice<K extends string>({ label, help, value, choices, onPick }: ChoiceProps<K>) {
  const id = useId();
  const keys = Object.keys(choices) as K[];
  return (
    <div className="field">
      <span className="help-area with-help">
        <label htmlFor={id}>{label}</label>
        <HelpTip topic={label}>{help}</HelpTip>
      </span>
      <Select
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
      </Select>
    </div>
  );
}
