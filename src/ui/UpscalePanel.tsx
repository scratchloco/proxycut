import { useRef, useState } from "react";
import type { Deck } from "../core/deck";
import type { Page } from "../core/pagination";
import { isSettled, picturesToUpscale, type DeckPicture } from "../core/upscale";
import { makeZip, type ZipFile } from "../core/zip";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { pictureCode } from "../storage/upscaled";
import { canUpscale } from "../upscale/engine";
import { loadOriginal } from "../upscale/pictures";
import { fileName, save } from "./save";
import { timeLeft, type Upscaler } from "./useUpscaler";

interface UpscalePanelProps {
  deck: Deck;
  pages: readonly Page[];
  upscaler: Upscaler;
  /** Each card on the pages has a mark that says whether it is upscaled. */
  showStatus: boolean;
  onShowStatus: (on: boolean) => void;
}

export function UpscalePanel({ deck, pages, upscaler, showStatus, onShowStatus }: UpscalePanelProps) {
  const { stateOf, progress, problem, start, stop } = upscaler;
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mainButton = useRef<HTMLButtonElement>(null);
  const pictures = picturesToUpscale(pages, deck.cardBack);
  const left = pictures.filter(({ face }) => !isSettled(stateOf(face)));

  const attempt = async (job: () => Promise<string>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      setMessage(await job());
    } catch (reason) {
      if (!(reason instanceof ImportError)) console.error(reason);
      setError(reason instanceof ImportError ? reason.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const downloadArt = async (): Promise<string> => {
    const files: ZipFile[] = [];
    for (const { face, name } of left) {
      setMessage(`Getting picture ${files.length + 1} of ${left.length}`);
      const content = await loadOriginal(face, new AbortController().signal);
      const type = content.type === "image/jpeg" ? "jpg" : (content.type.split("/")[1] ?? "png");
      files.push({ name: `${fileName(name)}-${await pictureCode(face)}.${type}`, content });
    }
    save(`${fileName(deck.name)}-art.zip`, "application/zip", await makeZip(files));
    return `${plural(files.length, "picture")} downloaded`;
  };

  const addArt = async (chosen: readonly File[]): Promise<string> => {
    const byCode = new Map(await Promise.all(pictures.map(async (p): Promise<[string, DeckPicture]> => [await pictureCode(p.face), p])));
    const matched = chosen.flatMap((file) => {
      // Upscayl may add its own words after the code.
      const codes = [...file.name.matchAll(/-([0-9a-f]{8})(?![0-9a-f])/g)].flatMap(([, code]) => code ?? []);
      const picture = codes.map((code) => byCode.get(code)).find((found) => found);
      return picture ? [{ face: picture.face, file }] : [];
    });
    const added = await upscaler.addFinished(matched);
    const skipped = chosen.length - added;
    const note = `${plural(skipped, "file was", "files were")} skipped, because the name or shape matches no picture in this deck.`;
    return `${plural(added, "picture")} added.${skipped > 0 ? ` ${note}` : ""}`;
  };

  return (
    <>
      <section className="settings-section">
        <h3>In this browser</h3>
        <p>
          {left.length === 0
            ? "Every picture in this deck is ready."
            : `${left.length} of ${plural(pictures.length, "picture")} can print sharper. Upscaling doubles the detail, to about 600 dots per inch.`}
        </p>
        {!canUpscale() && (
          <p className="needs-version">
            This browser cannot upscale. Use Chrome on a Mac, or Safari on macOS 26 or iOS 26 or later.
          </p>
        )}
        {canUpscale() && (left.length > 0 || progress) && (
          <div className="downloads">
            <button
              ref={mainButton}
              type="button"
              className="primary"
              aria-disabled={progress !== null}
              onClick={() => progress === null && void start(left)}
            >
              Upscale {plural(left.length, "picture")}
            </button>
            {progress && (
              <button
                type="button"
                onClick={() => {
                  stop();
                  // This button is about to go, so focus needs somewhere to be.
                  mainButton.current?.focus();
                }}
              >
                Stop
              </button>
            )}
          </div>
        )}
        {progress && (
          <div>
            <progress aria-label="Pictures upscaled" value={progress.done} max={progress.total} />
            <p className="hint">
              {progress.done} of {progress.total} done
              {progress.secondsLeft !== null && `, ${timeLeft(progress.secondsLeft)}`}
            </p>
          </div>
        )}
        <p role="alert" className="error">
          {problem}
        </p>
        <p className="hint">
          You can close this and keep working, but leave the page open. Finished pictures are saved and work in every
          deck. A Mac is faster than a phone.
        </p>
        <label className="field-inline">
          <input type="checkbox" checked={showStatus} onChange={(event) => onShowStatus(event.target.checked)} />
          Show on the pages which cards are upscaled
        </label>
      </section>
      <section className="settings-section">
        <h3>With Upscayl</h3>
        <p className="hint">
          Upscayl is a separate app for computers. Download the art, unzip it, run the folder through Upscayl, then choose
          the finished files here. Keep the file names as they are.
        </p>
        {left.length > 0 && (
          <div>
            <button type="button" aria-disabled={busy} onClick={() => void attempt(downloadArt)}>
              Download {plural(left.length, "picture")} (ZIP)
            </button>
          </div>
        )}
        <div className="field">
          <label htmlFor="finished-art">Add upscaled pictures</label>
          <input
            id="finished-art"
            type="file"
            accept="image/*"
            multiple
            onChange={({ currentTarget: input }) => {
              const chosen = [...(input.files ?? [])];
              if (chosen.length === 0) return;
              setMessage(`Adding ${plural(chosen.length, "file")}`);
              void attempt(() => addArt(chosen)).finally(() => {
                // Lets the same files be chosen again.
                input.value = "";
              });
            }}
          />
        </div>
        <p role="status">{message}</p>
        <p role="alert" className="error">
          {error}
        </p>
      </section>
      <p className="hint">
        Upscaling uses the Real-ESRGAN model. <a href="/upscaling-model-license.txt">License</a>
      </p>
    </>
  );
}
