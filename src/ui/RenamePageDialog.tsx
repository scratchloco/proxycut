import { useId, useRef, useState } from "react";
import type { Page } from "../core/pagination";
import { Modal } from "./Modal";

const LONGEST = 40;

interface RenamePageDialogProps {
  page: Page;
  /** An empty name goes back to the group's name, or just the number. */
  onRename: (name: string) => void;
  onClose: () => void;
}

export function RenamePageDialog({ page, onRename, onClose }: RenamePageDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [edited, setEdited] = useState(false);
  return (
    <Modal ref={dialog} className="move-dialog picker" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>Rename page {page.number}</h2>
      <form
        data-keep-open={edited ? "the new name is not saved yet" : undefined}
        onChange={() => setEdited(true)}
        onSubmit={(event) => {
          event.preventDefault();
          onRename(String(new FormData(event.currentTarget).get("name")).trim());
          // Closing it, rather than just taking it away, sends focus back to the page's menu.
          dialog.current?.close();
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-name`}>Page name</label>
          <input
            id={`${id}-name`}
            name="name"
            type="text"
            maxLength={LONGEST}
            defaultValue={page.label ?? ""}
            autoComplete="off"
            aria-describedby={`${id}-hint`}
          />
          <p id={`${id}-hint`} className="hint">
            The page number stays beside it. Leave this empty to {page.group ? `go back to "${page.group}"` : "show only the number"}.
          </p>
        </div>
        <div className="dialog-actions">
          <button type="submit" className="primary">
            Save
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
