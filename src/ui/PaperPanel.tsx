import { useId, useState } from "react";
import { activePaper, addPaper, removePaper, withPaper, withSheet, type Papers } from "../core/papers";
import { SheetFields } from "./SheetFields";

interface PaperPanelProps {
  papers: Papers;
  /** Why the measurements do not work. */
  problems: readonly string[];
  onChange: (papers: Papers, announcement: string) => void;
}

/** Picks the paper in use, which brings its sheet measurements and notes along. */
export function PaperPanel({ papers, problems, onChange }: PaperPanelProps) {
  const id = useId();
  const [removing, setRemoving] = useState(false);
  /** Measurements that do not work are shown right away, and stay in view while they are fixed. */
  const [startsOpen] = useState(problems.length > 0);
  const paper = activePaper(papers);
  return (
    <div className="paper">
      <div className="field">
        <label htmlFor={`${id}-paper`} className="visually-hidden">
          Paper preset
        </label>
        <select
          id={`${id}-paper`}
          value={paper.id}
          onChange={({ target }) => {
            setRemoving(false);
            const next = { ...papers, activeId: target.value };
            onChange(next, `Now using ${activePaper(next).name}`);
          }}
        >
          {papers.list.map(({ id: value, name }) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {paper.notes && <p className="paper-notes">{paper.notes}</p>}
      <details className="panel" open={startsOpen}>
        <summary>Edit this preset</summary>
        <p className="hint">Each preset keeps its own measurements, marks and notes.</p>
        <div className="field">
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            // A new key shows the new value after a switch or undo.
            key={`${paper.id} ${paper.name}`}
            id={`${id}-name`}
            type="text"
            defaultValue={paper.name}
            onBlur={({ target }) => {
              const name = target.value.trim();
              if (!name) target.value = paper.name;
              else if (name !== paper.name) onChange(withPaper(papers, { name }), `Preset renamed to ${name}`);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-notes`}>Printer and blade settings</label>
          <p id={`${id}-notes-hint`} className="hint">
            A reminder for you, such as paper type, quality, blade depth, force and passes.
          </p>
          <textarea
            key={`${paper.id} ${paper.notes}`}
            id={`${id}-notes`}
            rows={3}
            defaultValue={paper.notes}
            aria-describedby={`${id}-notes-hint`}
            onBlur={({ target }) => {
              const notes = target.value.trim();
              if (notes !== paper.notes) onChange(withPaper(papers, { notes }), "Notes saved");
            }}
          />
        </div>
        <SheetFields
          sheet={paper.sheet}
          onChange={(sheet, announcement) => onChange(withSheet(papers, sheet), announcement)}
        />
        <div className="saved-deck-actions">
          <button type="button" onClick={() => onChange(addPaper(papers, crypto.randomUUID()), "Preset copied")}>
            Copy as a new preset
          </button>
          {papers.list.length > 1 && (
            <button
              type="button"
              className={removing ? "danger" : undefined}
              onBlur={() => setRemoving(false)}
              onClick={() => {
                if (removing) onChange(removePaper(papers), `${paper.name} deleted`);
                setRemoving(!removing);
              }}
            >
              {removing ? `Delete ${paper.name}?` : "Delete this preset"}
            </button>
          )}
        </div>
      </details>
      <div role="alert">
        {problems.map((problem) => (
          <p key={problem} className="error">
            {problem}
          </p>
        ))}
      </div>
    </div>
  );
}
