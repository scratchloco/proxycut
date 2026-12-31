import { useId } from "react";
import { isPortrait, withLayout, type SheetSettings } from "../core/sheet";
import { HelpTip } from "./HelpTip";
import { Select } from "./Select";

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
  const change = (layout: { portrait: boolean; touching: boolean }, announcement: string): void =>
    onChange(withLayout(sheet, layout), announcement);
  return (
    <fieldset className="mark-options">
      <legend>Page layout</legend>
      <div className="sheet-choices">
        <div className="field">
          <span className="help-area with-help">
            <label htmlFor={`${id}-paper`}>Paper direction</label>
            <HelpTip topic="Paper direction">
              Portrait fits one more card on each page. Landscape leaves more empty paper at the top and bottom, for printers that cannot
              print close to the edge.
            </HelpTip>
          </span>
          <Select
            id={`${id}-paper`}
            value={portrait ? "portrait" : "landscape"}
            onChange={({ target: { value } }) =>
              change({ portrait: value === "portrait", touching }, DIRECTIONS[value === "portrait" ? "portrait" : "landscape"])
            }
          >
            <option value="landscape">{DIRECTIONS.landscape}</option>
            <option value="portrait">{DIRECTIONS.portrait}</option>
          </Select>
        </div>
        <div className="field">
          <span className="help-area with-help">
            <label htmlFor={`${id}-spacing`}>Space between cards</label>
            <HelpTip topic="Space between cards">
              With a gap, a cut that is slightly off still shows art, but you cut twice between cards. With no gap you cut once, but a
              cut that is slightly off shows a sliver of the card beside it.
            </HelpTip>
          </span>
          <Select
            id={`${id}-spacing`}
            value={touching ? "touching" : "gap"}
            onChange={({ target: { value } }) =>
              change({ portrait, touching: value === "touching" }, value === "touching" ? "Cards touch" : "Gap between cards")
            }
          >
            <option value="gap">Gap, two cuts between cards</option>
            <option value="touching">None, one shared cut</option>
          </Select>
        </div>
      </div>
    </fieldset>
  );
}
