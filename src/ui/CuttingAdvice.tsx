import { printsCutMarks, type SheetSettings } from "../core/sheet";

/** What to know before cutting these sheets by hand. */
export function CuttingAdvice({ sheet }: { sheet: SheetSettings }) {
  if (sheet.cutting !== "hand") return null;
  if (!printsCutMarks(sheet)) return <p className="needs-version">Nothing will show where to cut, because cut marks are off.</p>;
  return (
    <p className="hint">
      {sheet.touching
        ? "Between two cards, cut down the middle of the mark. Around the outside, cut along the side closest to the card."
        : "Cut along the side of each mark that is closest to the card."}
      {sheet.cutMarkLook.style === "margins" &&
        " Line up a ruler from one edge of the paper to the other, and stop each cut before the paper's edge so the other marks stay in place."}
    </p>
  );
}
