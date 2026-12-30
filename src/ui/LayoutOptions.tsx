import { useId } from "react";
import { fitsCameo, isPortrait, withLayout, type SheetSettings } from "../core/sheet";

interface LayoutOptionsProps {
  sheet: SheetSettings;
  onChange: (sheet: SheetSettings, announcement: string) => void;
}

/** Which way the paper goes, and whether the cards touch. */
export function LayoutOptions({ sheet, onChange }: LayoutOptionsProps) {
  const id = useId();
  const portrait = isPortrait(sheet);
  const { touching } = sheet;
  const change = (layout: { portrait: boolean; touching: boolean }, announcement: string): void => {
    const next = withLayout(sheet, layout);
    onChange(next, next.cutMarks === sheet.cutMarks ? announcement : `${announcement}. Cut marks ${next.cutMarks ? "on" : "off"}`);
  };
  return (
    <fieldset className="mark-options">
      <legend>Page layout</legend>
      <div className="sheet-choices">
        <div className="field">
          <label htmlFor={`${id}-paper`}>Paper direction</label>
          <select
            id={`${id}-paper`}
            value={portrait ? "portrait" : "landscape"}
            onChange={({ target: { value } }) =>
              change({ portrait: value === "portrait", touching }, value === "portrait" ? "Portrait, 9 cards a page" : "Landscape, 8 cards a page")
            }
          >
            <option value="landscape">Landscape, 8 cards a page</option>
            <option value="portrait">Portrait, 9 cards a page</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-spacing`}>Space between cards</label>
          <select
            id={`${id}-spacing`}
            value={touching ? "touching" : "gap"}
            onChange={({ target: { value } }) =>
              change({ portrait, touching: value === "touching" }, value === "touching" ? "Cards touch" : "Gap between cards")
            }
          >
            <option value="gap">Gap, two cuts between cards</option>
            <option value="touching">None, one shared cut</option>
          </select>
        </div>
      </div>
      {!fitsCameo(sheet) && (
        <p className="hint">This layout is for cutting by hand. The Cameo needs landscape sheets with a gap between cards.</p>
      )}
    </fieldset>
  );
}
