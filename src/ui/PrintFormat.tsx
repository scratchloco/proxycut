import { useId } from "react";
import { activePaper, withCutting, withSheet, type Papers } from "../core/papers";
import { CUTTING, type Cutting, type SheetSettings } from "../core/sheet";
import { CutMarkOptions } from "./CutMarkOptions";
import { LayoutOptions } from "./LayoutOptions";
import { CameoFields } from "./SheetFields";
import { TestSheetPanel } from "./TestSheetPanel";

interface PrintFormatProps {
  papers: Papers;
  onChange: (papers: Papers, announcement: string) => void;
}

/** Picks how the cards get cut, and shows only the settings for that. */
export function PrintFormat({ papers, onChange }: PrintFormatProps) {
  const id = useId();
  const { name, sheet } = activePaper(papers);
  const changeSheet = (next: SheetSettings, announcement: string): void => onChange(withSheet(papers, next), announcement);
  return (
    <>
      <p className="hint">Saved with {name}. Each paper preset has its own.</p>
      <fieldset className="mark-options">
        <legend>Cutting method</legend>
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
      <TestSheetPanel sheet={sheet} />
    </>
  );
}
