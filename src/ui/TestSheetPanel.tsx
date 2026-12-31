import { useState } from "react";
import { cutFileDxf, cutFileSvg } from "../core/cutFile";
import { cutArea, layOutSheet, type SheetSettings } from "../core/sheet";
import { ImportError } from "../import/errors";
import { save } from "./save";

const mm = (value: number): string => `${Number(value.toFixed(2))} mm`;

/** A Cameo also needs cut files. */
export const testSheetTitle = (sheet: SheetSettings): string =>
  sheet.cutting === "cameo" ? "Test sheet and cut files" : "Test sheet";

export function TestSheetPanel({ sheet }: { sheet: SheetSettings }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const layout = layOutSheet(sheet);
  const area = cutArea(layout);
  const forCameo = sheet.cutting === "cameo";

  const downloadPdf = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // The PDF writer is large, so it only loads when it is needed.
      const { makeTestSheet } = await import("../export/downloadTestSheet");
      save("dummydeck-test-sheet.pdf", "application/pdf", await makeTestSheet(sheet));
    } catch (problem) {
      if (!(problem instanceof ImportError)) console.error(problem);
      setError(problem instanceof ImportError ? problem.message : "The test sheet could not be made. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="hint">Print and cut this once to check your printer{forCameo && " and cutter"} before making a deck.</p>
      {forCameo && (
        <p className="hint">
          The cut file tells the Cameo where to cut. The same one fits every deck, until you change the gap between cards.
        </p>
      )}
      <div className="downloads">
        <button type="button" aria-disabled={busy} onClick={() => void downloadPdf()}>
          Test sheet (PDF)
        </button>
        {forCameo && (
          <>
            <button
              type="button"
              onClick={() => save("dummydeck-cut-lines.dxf", "application/dxf", cutFileDxf(layout))}
            >
              Cut file (DXF)
            </button>
            <button type="button" onClick={() => save("dummydeck-cut-lines.svg", "image/svg+xml", cutFileSvg(layout))}>
              Cut file (SVG, paid Studio)
            </button>
          </>
        )}
      </div>
      <p role="status">{busy ? "Making the test sheet" : ""}</p>
      <p role="alert" className="error">
        {error}
      </p>
      <ol className="steps">
        <li>
          <strong>Print</strong> at 100% with borderless off, on plain paper first. Page 2 goes on the back. Turn the
          sheet like a book page, so the top stays at the top.
        </li>
        <li>
          <strong>Measure</strong> the two lines on any card. They should be 40 mm and 60 mm. If not, the printer
          resized the page.
        </li>
        {forCameo ? (
          <>
            <li>
              <strong>Set up Silhouette Studio:</strong> machine Cameo 5, page {sheet.paper.name} on its side, and three
              registration marks with length {mm(sheet.marks.armLength)}, thickness {mm(sheet.marks.lineThickness)} and inset{" "}
              {mm(sheet.marks.inset)}. Check that the marks on screen match the printed ones.
            </li>
            <li>
              <strong>Open the cut file.</strong> Studio may change its size, so select and group everything, set it to{" "}
              {mm(area.width)} wide and {mm(area.height)} high, and center it on the page. Save this as your Studio file.
            </li>
            <li>
              <strong>Cut</strong> with the square mark at the top left of the mat.
            </li>
          </>
        ) : (
          <li>
            <strong>Cut</strong> by hand, along the side of each mark that is closest to the card.
            {sheet.touching && " The test sheet has a gap between cards, so that the rulers fit."}
          </li>
        )}
        <li>
          <strong>Read the rulers</strong> on each edge. A cut passes when there is white paper outside the -0.75 bar and
          none outside the 0.5 bar.
        </li>
        <li>
          <strong>Check the backs</strong> the same way. If one fails, find the highest number with white outside it on
          the left and top edges of the back. Enter each with its sign swapped in Sheet measurements, under Backs, as
          Move right and Move down, then print again.
        </li>
      </ol>
    </>
  );
}
