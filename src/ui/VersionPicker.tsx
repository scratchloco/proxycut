import { useEffect, useId, useRef, useState } from "react";
import { cardName, printingOf, type DeckCard, type Printing } from "../core/cards";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { findChoices, moreChoices, type Choice } from "../import/scryfall";
import { Modal } from "./Modal";

interface VersionPickerProps {
  card: DeckCard;
  /** Opened from the blurry-scan warning, so only sharp versions show at first. */
  sharpOnly: boolean;
  /** Add Card is only in the Advanced view. */
  isSimple: boolean;
  onPick: (printing: Printing) => void;
  onClose: () => void;
}

export function VersionPicker({ card, sharpOnly: startsSharp, isSimple, onPick, onClose }: VersionPickerProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const more = useRef<AbortController | null>(null);
  const current = printingOf(card);
  const [found, setFound] = useState<readonly Choice[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sharpOnly, setSharpOnly] = useState(startsSharp);
  const [set, setSet] = useState("");
  const [chosen, setChosen] = useState<string | null>(current?.scryfallId ?? null);

  const fail = (problem: unknown): void => {
    if (!(problem instanceof ImportError)) console.error(problem);
    setError(problem instanceof ImportError ? problem.message : "The versions could not be loaded. Try again.");
    setBusy(false);
  };

  useEffect(() => () => more.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    findChoices(card, controller.signal).then(
      (choices) => {
        if (controller.signal.aborted) return;
        setFound(choices.found);
        setNext(choices.next);
        setBusy(false);
      },
      (problem: unknown) => {
        if (!controller.signal.aborted) fail(problem);
      },
    );
    return () => controller.abort();
  }, [card, attempt]);

  const loadMore = async (url: string): Promise<void> => {
    const controller = new AbortController();
    more.current = controller;
    setBusy(true);
    setError(null);
    try {
      const choices = await moreChoices(url, controller.signal);
      setFound((before) => [...before, ...choices.found]);
      setNext(choices.next);
      setBusy(false);
    } catch (problem) {
      if (!controller.signal.aborted) fail(problem);
    }
  };

  const wanted = set.trim().toLowerCase();
  const shown = found.filter(
    ({ printing, year }) =>
      (!sharpOnly || !printing.lowResolution) &&
      `${printing.setName} ${printing.setCode} ${printing.collectorNumber} ${year ?? ""}`.toLowerCase().includes(wanted),
  );
  const pick = shown.find(({ printing }) => printing.scryfallId === chosen)?.printing;
  const isNew = pick !== undefined && (pick.scryfallId !== current?.scryfallId || card.version.status !== "exact");

  return (
    <Modal ref={dialog} className="move-dialog picker versions" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>Choose a version of {cardName(card)}</h2>
      <p>Every copy of this card changes. A re-sync keeps your choice.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pick && isNew) onPick(pick);
        }}
      >
        <div className="picker-filters">
          <div className="field">
            <label htmlFor={`${id}-set`}>Filter by set, number or year</label>
            <input
              id={`${id}-set`}
              type="text"
              value={set}
              onChange={(event) => setSet(event.target.value)}
              // Enter would otherwise use a version while the person is still filtering.
              onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
            />
          </div>
          <label className="field-inline">
            <input type="checkbox" checked={sharpOnly} onChange={(event) => setSharpOnly(event.target.checked)} />
            Sharp scans only
          </label>
        </div>
        <p role="status" className="hint">
          {busy ? "Looking up versions on Scryfall" : error ? "" : `${plural(shown.length, "version")} shown, newest first`}
        </p>
        <p role="alert" className="error">
          {error}
        </p>
        {error && found.length === 0 && (
          <button type="button" onClick={() => {
              setBusy(true);
              setError(null);
              setAttempt(attempt + 1);
            }}>
            Try again
          </button>
        )}
        {!busy && !error && shown.length === 0 && (
          <p>
            {next && found.length > 0
              ? "None of the versions loaded so far match. Load more versions, or change the filter."
              : found.length === 0
              ? "Scryfall has no picture of this card."
              : sharpOnly && !wanted
                ? `Scryfall has no sharp scan of this card. You could add your own image with Add Card, Custom Card${isSimple ? ", in the Advanced view" : ""}.`
                : "No version matches. Clear the filter to see them all."}
          </p>
        )}
        <fieldset className="choices" aria-label="Versions">
          {shown.map(({ printing, year }) => (
            <label key={printing.scryfallId} className="choice">
              <input
                type="radio"
                name={`${id}-version`}
                checked={printing.scryfallId === chosen}
                onChange={() => setChosen(printing.scryfallId)}
              />
              <img src={printing.faces[0].previewUrl} alt="" width={146} height={204} loading="lazy" />
              <span>
                <strong>
                  {printing.setCode.toUpperCase()} {printing.collectorNumber}
                </strong>{" "}
                {printing.setName}
                {year && `, ${year}`}
                {printing.lowResolution && <em>Blurry scan</em>}
                {printing.scryfallId === current?.scryfallId && <em>In use now</em>}
              </span>
            </label>
          ))}
        </fieldset>
        {next && !busy && (
          <button type="button" onClick={() => void loadMore(next)}>
            Load more versions
          </button>
        )}
        <div className="dialog-actions">
          <button type="submit" className="primary" aria-disabled={!isNew}>
            Use this version
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
