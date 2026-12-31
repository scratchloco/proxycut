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
}

const NO_ACCOUNTS: Account = { status: "off" };

/** Opens what was saved, then shows the app. */
export function App({ library, account = NO_ACCOUNTS }: AppProps) {
  const [start, setStart] = useState<Startup | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    readSaved(library, account).then(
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
  }, [library, account]);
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
  return start ? <Editor library={library} account={account} start={start} /> : <Opening />;
}

async function readSaved(library: Library, account: Account): Promise<Startup> {
  const start: Startup = { job: { deck: null, papers: STARTING_PAPERS }, isNew: false, notice: null, problem: null };
  // Without the presets in the account, the next change to one would replace them all.
  if (library.online) start.job.papers = await library.papers();
  try {
    if (!library.online) start.job.papers = await library.papers();
    // Someone who logs in for the first time may still have decks in this browser.
    start.isNew =
      start.job.papers === STARTING_PAPERS &&
      (await library.recent()).length === 0 &&
      (account.status !== "in" || (await account.toCopy()) === 0);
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
