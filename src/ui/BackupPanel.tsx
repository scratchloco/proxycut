import { useId, useState } from "react";
import { activePaper, mergePapers, STARTING_PAPERS, type Papers } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import type { Library } from "../storage/library";
import { save } from "./save";
import { saveProblem } from "./useAutosave";

interface BackupPanelProps {
  library: Library;
  papers: Papers;
  onPapers: (papers: Papers) => void;
  onRestored: () => void;
}

export function BackupPanel({ library, papers, onPapers, onRestored }: BackupPanelProps) {
  const id = useId();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const attempt = async (job: () => Promise<string>): Promise<void> => {
    setError(null);
    setMessage("");
    try {
      setMessage(await job());
    } catch (problem) {
      setError(problem instanceof SavedDataError ? problem.message : saveProblem(problem));
    }
  };

  const backUp = async (): Promise<string> => {
    const file = await library.backup(papers === STARTING_PAPERS ? null : papers);
    save(`proxymoxy-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json", file);
    return "Backup downloaded";
  };

  const restore = async (file: File): Promise<string> => {
    const restored = await library.restore(await file.text());
    onRestored();
    const parts = [`${plural(restored.added, "deck")} restored`];
    if (restored.alreadyHere > 0) parts.push(`${plural(restored.alreadyHere, "deck")} already here`);
    const merged = restored.papers ? mergePapers(papers, restored.papers) : papers;
    if (merged !== papers) {
      onPapers(merged);
    }
    if (restored.papers) {
      // Settings from the backup are only used when there were none here.
      const inUse = activePaper(merged) !== activePaper(papers);
      parts.push(inUse ? "print settings restored" : "your current print settings were kept");
    }
    return parts.join(", ");
  };

  return (
    <>
      <p className="hint">
        {library.online
          ? "Decks, print settings and My cards are saved to your account. Other images you add are only in this browser. A backup file holds your decks and print settings, with their images. It leaves out cards in My cards that no deck uses."
          : "Decks are saved in this browser only. Clearing its data deletes them, and so can Safari after 7 days of use without a visit here. A backup file holds your decks, images and print settings."}
      </p>
      <div>
        <button type="button" onClick={() => void attempt(backUp)}>
          Download backup
        </button>
      </div>
      <div className="field">
        <label htmlFor={`${id}-restore`}>Restore a backup file</label>
        <input
          id={`${id}-restore`}
          type="file"
          accept=".json,application/json"
          onChange={({ currentTarget: input }) => {
            const file = input.files?.[0];
            if (!file) return;
            void attempt(() => restore(file)).finally(() => {
              // Lets the same file be chosen again.
              input.value = "";
            });
          }}
        />
      </div>
      <p role="status">{message}</p>
      <p role="alert" className="error">
        {error}
      </p>
    </>
  );
}
