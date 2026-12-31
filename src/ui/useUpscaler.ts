import { useCallback, useEffect, useRef, useState } from "react";
import type { CardFace } from "../core/cards";
import type { SheetSettings } from "../core/sheet";
import type { DeckPicture, PictureState, StateOf, UpscalerId } from "../core/upscale";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { pictureKey, type UpscaledStore } from "../storage/upscaled";
import { EngineError, startEngine, type Engine } from "../upscale/engine";
import { fromOtherApp, loadOriginal, readyToUpscale, toJpeg } from "../upscale/pictures";

export interface UpscaleProgress {
  done: number;
  total: number;
  /** Known once a few pictures are finished. */
  secondsLeft: number | null;
}

/** After this many failures in a row, the rest would most likely fail too. */
const MOST_FAILURES = 3;

/** Upscales pictures one at a time while the person carries on working. */
export function useUpscaler(id: UpscalerId, store: UpscaledStore, card: SheetSettings["card"]) {
  const [states, setStates] = useState<ReadonlyMap<string, PictureState>>(new Map());
  const [progress, setProgress] = useState<UpscaleProgress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The share of the current picture that is finished, from 0 to 1. */
  const [share, setShare] = useState(0);
  const running = useRef<{ controller: AbortController; add: (faces: readonly CardFace[]) => void } | null>(null);

  useEffect(() => {
    let current = true;
    store.list().then(
      (saved) => {
        if (current) setStates((now) => new Map([...saved, ...now]));
      },
      // The app already says when nothing can be saved here.
      (reason: unknown) => console.error(reason),
    );
    return () => {
      current = false;
      running.current?.controller.abort();
    };
  }, [store]);

  const stateOf: StateOf = useCallback((face) => states.get(pictureKey(face)) ?? "none", [states]);

  const setState = (faces: readonly CardFace[], state: PictureState): void =>
    setStates((now) => new Map([...now, ...faces.map((face): [string, PictureState] => [pictureKey(face), state])]));

  /** Saves a finished picture. */
  const finish = async (face: CardFace, picture: Blob): Promise<void> => {
    if (!(await store.put(face, picture))) {
      setProblem("There is no room to save upscaled pictures in this browser. They will work until you close this page.");
    }
    setState([face], "upscaled");
  };

  /** Upscales pictures, after any that are already waiting. Returns how many got finished, or null if they joined the queue. */
  const start = async (pictures: readonly DeckPicture[]): Promise<number | null> => {
    if (running.current) {
      running.current.add(pictures.map((p) => p.face));
      return null;
    }
    if (pictures.length === 0) return 0;
    const controller = new AbortController();
    const { signal } = controller;
    let finished = 0;
    running.current = {
      controller,
      add: (more) => {
        const queued = new Set([...waiting].map(pictureKey));
        const added = more.filter((face) => !queued.has(pictureKey(face)));
        for (const face of added) {
          before.set(face, stateOf(face));
          waiting.add(face);
        }
        faces.push(...added);
        setState(added, "waiting");
        setProgress((now) => now && { ...now, total: faces.length });
      },
    };
    const faces = pictures.map((p) => p.face);
    const before = new Map(faces.map((face) => [face, stateOf(face)]));
    const waiting = new Set(faces);
    setProblem(null);
    setState(faces, "waiting");
    setProgress({ done: 0, total: faces.length, secondsLeft: null });

    let engine: Engine | null = null;
    let awake: WakeLockSentinel | null = null;
    let failures = 0;
    try {
      engine = await startEngine(id);
      // A phone that goes to sleep would stop the work. Not every browser can prevent that.
      awake = await navigator.wakeLock?.request("screen").catch(() => null);
      const started = performance.now();
      let worked = 0;
      for (const face of faces) {
        signal.throwIfAborted();
        setState([face], "working");
        setShare(0);
        try {
          const pixels = await readyToUpscale(await loadOriginal(face, signal), face, card);
          if (pixels) {
            const larger = await engine.upscale(pixels, signal, setShare).catch(async (reason: unknown) => {
              if (signal.aborted) throw reason;
              // Some graphics drivers only manage the slower, simpler numbers.
              console.error(reason);
              engine?.close();
              engine = await startEngine(id, ["f32"]);
              setShare(0);
              return engine.upscale(pixels, signal, setShare);
            });
            await finish(face, await toJpeg(larger));
            worked += 1;
            finished += 1;
          } else {
            await store.markSharp(face);
            setState([face], "sharp");
          }
          failures = 0;
        } catch (reason) {
          if (signal.aborted || reason instanceof EngineError) throw reason;
          console.error(reason);
          setState([face], "failed");
          failures += 1;
          if (failures === MOST_FAILURES) {
            throw reason instanceof ImportError
              ? reason
              : new EngineError("Upscaling keeps failing on this device. Try again, or use Upscayl for the rest.");
          }
        }
        waiting.delete(face);
        const done = faces.length - waiting.size;
        const secondsLeft = worked >= 2 ? ((performance.now() - started) / 1000 / worked) * waiting.size : null;
        setProgress({ done, total: faces.length, secondsLeft });
      }
    } catch (reason) {
      if (!signal.aborted) {
        const isKnown = reason instanceof EngineError || reason instanceof ImportError;
        if (!isKnown) console.error(reason);
        setProblem(isKnown ? reason.message : "Upscaling stopped. Try again.");
      }
    } finally {
      engine?.close();
      void awake?.release();
      // Pictures that were not reached go back to how they were. A failure stays marked.
      setStates((now) => {
        const next = new Map(now);
        for (const face of waiting) {
          if (next.get(pictureKey(face)) !== "failed") next.set(pictureKey(face), before.get(face) ?? "none");
        }
        return next;
      });
      setProgress(null);
      running.current = null;
    }
    return finished;
  };

  /** Takes pictures back from another app. Each comes with the file it was matched to. */
  const addFinished = async (matched: readonly { face: CardFace; file: File }[]): Promise<number> => {
    let added = 0;
    for (const { face, file } of matched) {
      const original = await loadOriginal(face, new AbortController().signal);
      const picture = await fromOtherApp(file, original, face, card).catch((reason: unknown) => {
        console.error(reason);
        return null;
      });
      if (!picture) continue;
      await finish(face, picture);
      added += 1;
    }
    return added;
  };

  return { stateOf, progress, share, problem, start, stop: () => running.current?.controller.abort(), addFinished };
}

export type Upscaler = ReturnType<typeof useUpscaler>;

export function timeLeft(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 1 ? "less than a minute left" : `about ${plural(minutes, "minute")} left`;
}
