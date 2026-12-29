import { useEffect, useState } from "react";
import type { Papers } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import { LOG_IN, logOutAddress, type Account } from "../storage/account";
import { saveProblem } from "./useAutosave";

interface AccountPanelProps {
  account: Account;
  /** Changes when the saved decks may have changed. */
  changes: number;
  /** Decks were copied to the account. Gives the paper presets of this browser. */
  onCopied: (papers: Papers) => void;
}

/** Logging in and out, and copying decks from this browser to the account. */
export function AccountPanel({ account, changes, onCopied }: AccountPanelProps) {
  const [toCopy, setToCopy] = useState(0);
  const [isCopying, setIsCopying] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (account.status !== "in") return;
    let current = true;
    account.toCopy().then(
      (count) => {
        if (current) setToCopy(count);
      },
      // The app already says when the account is out of reach.
      (problem: unknown) => console.error(problem),
    );
    return () => {
      current = false;
    };
  }, [account, changes]);

  if (account.status === "off") return null;
  if (account.status === "out") {
    return (
      <div className="account">
        {account.problem && (
          <p role="alert" className="error">
            {account.problem}
          </p>
        )}
        <p>
          <a href={LOG_IN}>Log in</a> to save decks online and open them on your other devices. Only people who were
          invited can log in.
        </p>
      </div>
    );
  }

  const copy = async (): Promise<void> => {
    if (isCopying) return;
    setIsCopying(true);
    setError(null);
    setMessage("Copying your decks");
    try {
      const { copied, unreadable, papers } = await account.copy();
      setMessage(`${plural(copied, "deck")} copied to your account`);
      if (unreadable > 0) setError(`${plural(unreadable, "deck")} could not be read, and stayed in this browser.`);
      setToCopy(unreadable);
      onCopied(papers);
    } catch (problem) {
      setMessage("");
      setError(problem instanceof SavedDataError ? problem.message : saveProblem(problem));
    } finally {
      setIsCopying(false);
    }
  };

  return (
    <div className="account">
      <p>
        Logged in as <strong>{account.email}</strong>. <a href={logOutAddress()}>Log out</a>
      </p>
      {(toCopy > 0 || isCopying) && (
        <button type="button" aria-disabled={isCopying} onClick={() => void copy()}>
          Copy {plural(toCopy, "deck")} from this browser to your account
        </button>
      )}
      <p role="status">{message}</p>
      <p role="alert" className="error">
        {error}
      </p>
    </div>
  );
}
