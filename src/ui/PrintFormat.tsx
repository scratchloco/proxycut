import { useId, useState } from "react";
import { activePaper, withCutting, withSheet, type Papers } from "../core/papers";
import { CUTTING, type Cutting, type SheetSettings } from "../core/sheet";
import { CutMarkOptions } from "./CutMarkOptions";
import { HelpTip } from "./HelpTip";
import { LayoutOptions } from "./LayoutOptions";
import { CameoFields, MarginLabelField, SheetFields } from "./SheetFields";
import { TestSheetPanel } from "./TestSheetPanel";

interface PrintFormatProps {
  papers: Papers;
  /** Why the measurements do not work. */
  problems: readonly string[];
  onChange: (papers: Papers, announcement: string) => void;
}

/** Picks how the cards get cut, and shows only the settings for that. */
export function PrintFormat({ papers, problems, onChange }: PrintFormatProps) {
  const id = useId();
  const { sheet } = activePaper(papers);
  /** Measurements that do not work are shown right away, and stay in view while they are fixed. */
  const [startsOpen] = useState(problems.length > 0);
  const changeSheet = (next: SheetSettings, announcement: string): void => onChange(withSheet(papers, next), announcement);
  return (
    <>
      <fieldset className="mark-options" aria-labelledby={`${id}-cutting`}>
        <legend className="help-area with-help">
          <span id={`${id}-cutting`}>Cutting method</span>
          <HelpTip topic="Cutting method">
            How you will cut the printed cards apart. Silhouette Cameo prints the marks that the machine looks for. Hand cut prints guides
            for a ruler and knife, and has more page layouts. Each keeps its own settings.
          </HelpTip>
        </legend>
        <div className="cutting-choices">
          {(Object.keys(CUTTING) as Cutting[]).map((cutting) => (
            <label key={cutting} className="field-inline">
              <input
                type="radio"
                name={id}
                checked={sheet.cutting === cutting}
                onChange={() => onChange(withCutting(papers, cutting), `Cutting method: ${CUTTING[cutting]}`)}
              />
              {CUTTING[cutting]}
            </label>
          ))}
        </div>
      </fieldset>
      {sheet.cutting === "cameo" ? (
        <>
          <p className="hint">Prints landscape, 8 cards a page, with the marks that the Cameo finds the cards by.</p>
          <CameoFields sheet={sheet} onChange={changeSheet} />
        </>
      ) : (
        <>
          <LayoutOptions sheet={sheet} onChange={changeSheet} />
          <CutMarkOptions sheet={sheet} onChange={changeSheet} />
        </>
      )}
      <MarginLabelField sheet={sheet} onChange={changeSheet} />
      <details className="panel" open={startsOpen}>
        <summary>Sheet measurements</summary>
        <SheetFields sheet={sheet} onChange={changeSheet} />
      </details>
      <div role="alert" className="sheet-problems">
        {problems.map((problem) => (
          <p key={problem} className="error">
            {problem}
          </p>
        ))}
      </div>
      <TestSheetPanel sheet={sheet} />
    </>
  );
}
