import type { CardRequest } from "../core/cards";
import type { SheetSettings } from "../core/sheet";
import { withGap } from "../core/testSheet";
import { ImportError } from "../import/errors";
import { findVersions } from "../import/scryfall";
import { preparePrintArt } from "./cardArt";
import { testSheetPdf } from "./testSheetPdf";

const SOLID_BORDER: CardRequest = { name: "Teferi's Protection", setCode: "c17", collectorNumber: "8" };
const BORDERLESS: CardRequest = { name: "Hallowed Fountain", setCode: "unf", collectorNumber: "277" };

export async function makeTestSheet(sheet: SheetSettings): Promise<Uint8Array<ArrayBuffer>> {
  const versions = await findVersions([SOLID_BORDER, BORDERLESS]);
  const load = (index: number) => {
    const version = versions[index];
    if (version?.status !== "exact") throw new ImportError("Scryfall did not send the two sample cards. Try again.");
    const { faces, borderColor } = version.printing;
    return preparePrintArt({ kind: "face", face: faces[0], bleedStyle: borderColor === "borderless" ? "mirror" : "extend", original: true }, { sheet: withGap(sheet) });
  };
  const [solidBorder, borderless] = await Promise.all([load(0), load(1)]);
  return testSheetPdf(sheet, { solidBorder, borderless });
}
