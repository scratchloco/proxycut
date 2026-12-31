import { useEffect, useState } from "react";
import { STARTING_PAPERS } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import type { Account } from "../storage/account";
import type { Library } from "../storage/library";
import { Editor, type Startup } from "./Editor";
import { deckInAddress, lostPicturesNotice, saveProblem } from "./useAutosave";

export const Opening = () => (
  <p role="status" className="welcome">
    Opening
  </p>
);

interface AppProps {
  library: Library;
  account?: Account;
  /** This browser's own decks, on the old address only, where people are asked to take them to the new one. */
  oldDecks?: Library;
}

const NO_ACCOUNTS: Account = { status: "off" };

/** Opens what was saved, then shows the app. */
export function App({ library, account = NO_ACCOUNTS, oldDecks }: AppProps) {
  const [start, setStart] = useState<Startup | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    readSaved(library).then(
      (found) => {
        if (current) setStart(found);
      },
      (problem: unknown) => {
        if (current) setFailure(saveProblem(problem));
      },
    );
    return () => {
      current = false;
    };
  }, [library]);
  if (failure !== null) {
    return (
      <main className="welcome">
        <p role="alert" className="error">
          {failure}
        </p>
        <button type="button" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    );
  }
  return start ? <Editor library={library} account={account} start={start} oldDecks={oldDecks} /> : <Opening />;
}

async function readSaved(library: Library): Promise<Startup> {
  const start: Startup = { job: { deck: null, papers: STARTING_PAPERS }, notice: null, problem: null };
  // Without the presets in the account, the next change to one would replace them all.
  if (library.online) start.job.papers = await library.papers();
  try {
    if (!library.online) start.job.papers = await library.papers();
    const id = deckInAddress();
    if (id) {
      const { deck, lostPictures } = await library.open(id);
      start.job.deck = deck;
      start.notice = lostPicturesNotice(lostPictures, library.online);
    }
    await library.tidy();
  } catch (problem) {
    if (problem instanceof SavedDataError) start.notice = problem.message;
    else start.problem = saveProblem(problem);
  }
  return start;
}
