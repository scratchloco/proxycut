import { useCallback, useEffect, useRef, useState } from "react";
import { ImportError } from "../import/errors";
import type { ImportOptions } from "../import/importDeck";

/** Runs one import at a time for a form, and puts focus back in its field if something is wrong. */
export function useImport() {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const run = useCallback(async (job: (options: ImportOptions) => Promise<void>): Promise<void> => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    setProgress("Reading the deck");
    try {
      await job({ signal: controller.signal, onProgress: setProgress });
    } catch (problem) {
      if (controller.signal.aborted) return;
      if (!(problem instanceof ImportError)) console.error(problem);
      setError(problem instanceof ImportError ? problem.message : "Something went wrong while loading the deck. Try again.");
      input.current?.focus();
    } finally {
      request.current = null;
      setProgress(null);
    }
  }, []);

  return { progress, error, input, run };
}
