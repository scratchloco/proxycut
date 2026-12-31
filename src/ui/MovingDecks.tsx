import { useEffect, useRef, useState } from "react";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import type { Library } from "../storage/library";
import { NEW_ADDRESS, sendDecks, type Moved } from "../storage/move";
import { saveProblem } from "./useAutosave";

const NEW_NAME = new URL(NEW_ADDRESS).host;

const problemText = (problem: unknown): string => (problem instanceof SavedDataError ? problem.message : saveProblem(problem));

function movedText({ added, alreadyHere }: Moved): string {
  if (added === 0 && alreadyHere === 0) return "There were no decks to bring.";
  const parts = [`${plural(added, "deck")} copied to ${NEW_NAME}`];
  if (alreadyHere > 0) parts.push(`${plural(alreadyHere, "deck")} already there`);
  return `${parts.join(", ")}.`;
}

/** On the old address: says where the app is now, and takes this browser's decks along. */
export function MovingNotice({ library }: { library: Library }) {
  const [isCopying, setIsCopying] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const copy = async (): Promise<void> => {
    if (isCopying) return;
    setIsCopying(true);
    setError(null);
    setMessage("Copying your decks");
    try {
      setMessage(movedText(await sendDecks(library)));
    } catch (problem) {
      setMessage("");
      setError(problemText(problem));
    } finally {
      setIsCopying(false);
    }
  };

  return (
    <section className="notice moving" aria-label="New address">
      <p>
        <strong>ProxyCut is now at {NEW_NAME}.</strong> Decks saved in this browser stay at this address until you copy them.
        Decks in an account are there when you log in.
      </p>
      <div className="moving-actions">
        <button type="button" aria-disabled={isCopying} onClick={() => void copy()}>
          Copy my decks to {NEW_NAME}
        </button>
        <a href={NEW_ADDRESS}>Go to {NEW_NAME}</a>
      </div>
      <p role="status">{message}</p>
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}

/** On the new address, while decks arrive from the old one. */
export function ArrivingDecks({ arrival, onContinue }: { arrival: Promise<Moved>; onContinue: () => void }) {
  const [message, setMessage] = useState("Copying your decks. Keep both tabs open.");
  const [error, setError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let current = true;
    arrival
      .then(
        (moved) => {
          if (current) setMessage(movedText(moved));
        },
        (problem: unknown) => {
          if (!current) return;
          setMessage("");
          setError(problemText(problem));
        },
      )
      .finally(() => {
        if (current) setIsDone(true);
      });
    return () => {
      current = false;
    };
  }, [arrival]);
  useEffect(() => {
    if (isDone) next.current?.focus();
  }, [isDone]);

  return (
    <main className="welcome">
      <h1>Bring your decks</h1>
      <p role="status">{message}</p>
      <p role="alert" className="error">
        {error}
      </p>
      {isDone && (
        <button ref={next} type="button" onClick={onContinue}>
          Continue to ProxyCut
        </button>
      )}
    </main>
  );
}
