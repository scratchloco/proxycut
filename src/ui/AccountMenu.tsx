import { useCallback, useEffect, useState } from "react";
import type { Papers } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import { LOG_IN, logOutAddress, type Account } from "../storage/account";
import type { Library } from "../storage/library";
import type { DeckSummary } from "../storage/tables";
import { Menu, type MenuItem } from "./Menu";
import { details } from "./SavedDecks";
import { saveProblem } from "./useAutosave";
import type { View } from "./view";

interface AccountMenuProps {
  account: Account;
  library: Library;
  /** The deck on screen, which is left out of the list. */
  openId: string | null;
  /** Changes when the saved decks may have changed. */
  changes: number;
  /** Decks were copied to the account. Gives the paper presets of this browser. */
  onCopied: (papers: Papers) => void;
  onOpen: (id: string) => Promise<void>;
  /** Shows every deck, where they can also be deleted. */
  onAll: () => void;
  onMyCards: () => void;
  view: View;
  onView: (view: View) => void;
  onSettings: () => void;
  onHelp: () => void;
}

const MOST_SHOWN = 4;

/**
 * The menu in the top right corner, with the view, Settings and Help. For someone who is logged in, it also has
 * their decks and account. For anyone else, the login button is beside it.
 */
export function AccountMenu({
  account,
  library,
  openId,
  changes,
  onCopied,
  onOpen,
  onAll,
  onMyCards,
  view,
  onView,
  onSettings,
  onHelp,
}: AccountMenuProps) {
  const [decks, setDecks] = useState<readonly DeckSummary[]>([]);
  const [toCopy, setToCopy] = useState(0);
  const [isCopying, setIsCopying] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(account.status === "out" ? account.problem : null);

  const look = useCallback((): void => {
    if (account.status !== "in") return;
    Promise.all([library.recent(), account.toCopy()]).then(
      ([found, count]) => {
        setDecks(found);
        setToCopy(count);
      },
      // The app already says when the account is out of reach.
      (problem: unknown) => console.error(problem),
    );
  }, [account, library]);
  useEffect(look, [look, changes]);

  const open = async (id: string): Promise<void> => {
    setMessage("");
    setError(null);
    try {
      await onOpen(id);
    } catch (problem) {
      setError(problem instanceof SavedDataError ? problem.message : saveProblem(problem));
    }
  };

  const recent = decks.filter((deck) => deck.id !== openId).slice(0, MOST_SHOWN);

  const copy = async (): Promise<void> => {
    if (account.status !== "in" || isCopying) return;
    setIsCopying(true);
    setError(null);
    setMessage("Copying your decklists");
    try {
      const { copied, unreadable, papers } = await account.copy();
      setMessage(
        copied === 0 && unreadable === 0
          ? "Every decklist in this browser is already in your account"
          : `${plural(copied, "decklist")} copied to your account`,
      );
      if (unreadable > 0) setError(`${plural(unreadable, "decklist")} could not be read, and stayed in this browser.`);
      setToCopy(unreadable);
      onCopied(papers);
    } catch (problem) {
      setMessage("");
      setError(problem instanceof SavedDataError ? problem.message : saveProblem(problem));
    } finally {
      setIsCopying(false);
    }
  };

  const appItems: MenuItem[] = [
    {
      label: "Advanced view",
      detail: "Add, group and move cards",
      checked: view === "advanced",
      onSelect: () => onView(view === "advanced" ? "simple" : "advanced"),
    },
    { label: "Settings", onSelect: onSettings },
    { label: "Help", onSelect: onHelp },
  ];

  return (
    <div className="account">
      {account.status === "out" && (
        <a className="log-in" href={LOG_IN}>
          Log in
        </a>
      )}
      {account.status !== "in" ? (
        <Menu label="Menu" tip="Menu" icon="menu" className="icon-button" items={appItems}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="5" cy="12" r=".75" />
            <circle cx="12" cy="12" r=".75" />
            <circle cx="19" cy="12" r=".75" />
          </svg>
        </Menu>
      ) : (
        <Menu
          label="Account"
          icon="menu"
          heading={account.email}
          // Another device may have changed the list since it was last read.
          onOpen={look}
          groups={
            recent.length > 0
              ? [
                  {
                    label: "Recent decks",
                    items: recent.map((deck) => ({
                      id: deck.id,
                      label: deck.name,
                      detail: details(deck),
                      onSelect: () => void open(deck.id),
                    })),
                  },
                ]
              : []
          }
          items={[
            { label: "My decks", onSelect: onAll },
            { label: "My cards", onSelect: onMyCards },
            {
              label: `Copy ${toCopy > 0 ? plural(toCopy, "decklist") : "decklists"} to my account`,
              disabled: isCopying,
              onSelect: () => void copy(),
            },
            ...appItems.map((item, i) => ({ ...item, startsSection: i === 0 })),
            { label: "Log out", href: logOutAddress(), startsSection: true },
          ]}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21a8 8 0 0 1 16 0" />
          </svg>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 10l5 5 5-5" />
          </svg>
        </Menu>
      )}
      <div className="account-note">
        <p role="status">{message}</p>
        <p role="alert" className="error">
          {error}
        </p>
        {(message || error) && !isCopying && (
          <button
            type="button"
            className="link"
            onClick={(event) => {
              // This button is about to go, so focus needs somewhere to be.
              event.currentTarget.closest(".account")?.querySelector<HTMLElement>("a, button")?.focus();
              setMessage("");
              setError(null);
            }}
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
