import { useEffect, useState } from "react";
import { SavedDataError } from "../core/savedDeck";
import { LETTER_SHEET } from "../core/sheet";
import type { Library } from "../storage/library";
import { Editor, type Startup } from "./Editor";
import { deckInAddress, lostPicturesNotice, saveProblem } from "./useAutosave";

/** Opens what was saved in this browser, then shows the app. */
export function App({ library }: { library: Library }) {
  const [start, setStart] = useState<Startup | null>(null);
  useEffect(() => {
    let current = true;
    void readSaved(library).then((found) => {
      if (current) setStart(found);
    });
    return () => {
      current = false;
    };
  }, [library]);
  return start ? <Editor library={library} start={start} /> : <p role="status" className="welcome">Opening</p>;
}

async function readSaved(library: Library): Promise<Startup> {
  const start: Startup = { job: { deck: null, sheet: LETTER_SHEET }, notice: null, problem: null };
  try {
    start.job.sheet = await library.sheet(LETTER_SHEET);
    const id = deckInAddress();
    if (id) {
      const { deck, lostPictures } = await library.open(id);
      start.job.deck = deck;
      start.notice = lostPicturesNotice(lostPictures);
    }
    await library.tidy();
  } catch (problem) {
    if (problem instanceof SavedDataError) start.notice = problem.message;
    else start.problem = saveProblem(problem);
  }
  return start;
}
