import { useId } from "react";
import { fitsCameo, isPortrait, withLayout, type SheetSettings } from "../core/sheet";

const DIRECTIONS = { landscape: "Landscape, 8 cards a page", portrait: "Portrait, 9 cards a page" } as const;

/** Such as "Portrait, 9 cards a page, no gap". */
export const layoutName = (sheet: SheetSettings): string =>
  `${DIRECTIONS[isPortrait(sheet) ? "portrait" : "landscape"]}, ${sheet.touching ? "no gap" : "with a gap"}`;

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
              change({ portrait: value === "portrait", touching }, DIRECTIONS[value === "portrait" ? "portrait" : "landscape"])
            }
          >
            <option value="landscape">{DIRECTIONS.landscape}</option>
            <option value="portrait">{DIRECTIONS.portrait}</option>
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
