import { useCallback, useEffect, useRef, useState } from "react";
import type { CardFace } from "../core/cards";
import type { SheetSettings } from "../core/sheet";
import type { DeckPicture, PictureState, StateOf, UpscalerId } from "../core/upscale";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { NO_ART, pictureKey, type SavedArt, type UpscaledStore } from "../storage/upscaled";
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

/** A deck that was started over, and whose picture each card used before that. */
interface StartedOver {
  deckId: string;
  upscaler: UpscalerId;
  before: readonly { face: CardFace; uses: UpscalerId }[];
}

/**
 * Upscales pictures one at a time while the person carries on working. `id` is the upscaler for new pictures, and
 * may only change while nothing is running.
 */
export function useUpscaler(id: UpscalerId, store: UpscaledStore, card: SheetSettings["card"]) {
  const [states, setStates] = useState<ReadonlyMap<string, PictureState>>(new Map());
  /** Who made which picture. */
  const [saved, setSaved] = useState<ReadonlyMap<string, SavedArt>>(new Map());
  const [startedOver, setStartedOver] = useState<StartedOver | null>(null);
  const [progress, setProgress] = useState<UpscaleProgress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The share of the current picture that is finished, from 0 to 1. */
  const [share, setShare] = useState(0);
  const running = useRef<{ controller: AbortController; add: (faces: readonly CardFace[]) => void } | null>(null);

  useEffect(() => {
    let current = true;
    store.list().then(
      (found) => {
        if (!current) return;
        setSaved((now) => new Map([...found, ...now]));
        setStates((now) => new Map([...[...found].map(([key, art]): [string, PictureState] => [key, stateOfArt(art)]), ...now]));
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

  const artOf = useCallback((face: CardFace): SavedArt => saved.get(pictureKey(face)) ?? NO_ART, [saved]);

  const noteArt = (face: CardFace, change: (art: SavedArt) => SavedArt): void =>
    setSaved((now) => new Map(now).set(pictureKey(face), change(now.get(pictureKey(face)) ?? NO_ART)));

  const sayNotSaved = (): void =>
    setProblem("There is no room to save upscaled pictures in this browser. They will work until you close this page.");

  /** Saves a finished picture. */
  const finish = async (face: CardFace, picture: Blob): Promise<void> => {
    if (!(await store.put(face, picture, id))) sayNotSaved();
    noteArt(face, (art) => ({ ...art, uses: id, has: [...new Set([...art.has, id])] }));
    setState([face], "upscaled");
  };

  /** Prints another upscaler's picture from now on, or the original if that one has not made any. */
  const switchTo = async (face: CardFace, upscaler: UpscalerId): Promise<void> => {
    if (!(await store.switchTo(face, upscaler))) sayNotSaved();
    const art: SavedArt = { ...artOf(face), uses: upscaler };
    noteArt(face, (now) => ({ ...now, uses: upscaler }));
    setState([face], stateOfArt(art));
  };

  /** The pictures that starting over would change. */
  const toStartOver = (pictures: readonly DeckPicture[]): CardFace[] =>
    pictures.map((p) => p.face).filter((face) => {
      const art = artOf(face);
      return art.uses !== id && !art.sharp && (stateOf(face) === "upscaled" || art.has.includes(id));
    });

  /** Lets go of the other upscaler's pictures without deleting them. Ones this upscaler made before come back. */
  const startOver = async (deckId: string, pictures: readonly DeckPicture[]): Promise<void> => {
    const faces = toStartOver(pictures);
    setProblem(null);
    setStartedOver({ deckId, upscaler: id, before: faces.map((face) => ({ face, uses: artOf(face).uses })) });
    for (const face of faces) await switchTo(face, id);
  };

  const undoStartOver = async (): Promise<void> => {
    for (const { face, uses } of startedOver?.before ?? []) await switchTo(face, uses);
    // Last, so that the button that did this never goes away and keyboard focus stays on it.
    setStartedOver(null);
  };

  /** Upscales pictures, after any that are already waiting. Returns how many got finished, or null if they joined the queue. */
  const start = async (asked: readonly DeckPicture[]): Promise<number | null> => {
    setStartedOver(null);
    // This upscaler may have made some of them before.
    const kept = asked.filter(({ face }) => artOf(face).uses !== id && artOf(face).has.includes(id));
    const pictures = asked.filter((picture) => !kept.includes(picture));
    if (running.current) {
      running.current.add(pictures.map((p) => p.face));
      for (const { face } of kept) await switchTo(face, id);
      return null;
    }
    if (pictures.length === 0) {
      for (const { face } of kept) await switchTo(face, id);
      return kept.length;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let finished = kept.length;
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
      for (const { face } of kept) await switchTo(face, id);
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
          // A picture that was only being redone keeps the one it had.
          const had = before.get(face) === "upscaled";
          setState([face], had ? "upscaled" : "failed");
          if (had) setProblem(`Could not upscale ${face.name} again. It keeps the picture it had.`);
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
    setStartedOver(null);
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

  return {
    /** The upscaler for new pictures. */
    id,
    artOf,
    toStartOver,
    startOver,
    /** The deck that can still go back to how it was before it was started over with this upscaler. */
    undoFor: startedOver?.upscaler === id ? startedOver.deckId : null,
    undoStartOver,
    stateOf,
    progress,
    share,
    problem,
    start,
    stop: () => running.current?.controller.abort(),
    addFinished,
  };
}

const stateOfArt = ({ sharp, uses, has }: SavedArt): PictureState => (sharp ? "sharp" : has.includes(uses) ? "upscaled" : "none");

export type Upscaler = ReturnType<typeof useUpscaler>;

export function timeLeft(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 1 ? "less than a minute left" : `about ${plural(minutes, "minute")} left`;
}
