import type { Precision } from "./shader";

/** One layer of a model. */
export interface Step {
  pipeline: GPUComputePipeline;
  /** Names of the buffers it reads. "image" is the original picture. */
  from: readonly string[];
  /** The buffer it writes. "finished" is the larger picture. */
  to: string;
  /** Where its weights start, in groups of four numbers. */
  start: number;
  width: number;
  height: number;
  /** Groups of four channels it makes for every pixel. */
  outputs: number;
}

/** The work for a piece of one size. */
export interface Plan {
  /** Bytes of each buffer between the layers. */
  buffers: Readonly<Record<string, number>>;
  steps: readonly Step[];
}

/** A model that the engine can run. */
export interface Network {
  modelUrl: string;
  /** The largest piece worked on at once, which keeps memory low enough for a phone. */
  maxPiece: number;
  /** Extra pixels around each piece, so that the seams do not show. */
  overlap: number;
  /** Both sides of a piece must divide by this. */
  multiple: number;
  prepare: (makePipeline: (code: string) => Promise<GPUComputePipeline>, precision: Precision) => Promise<(width: number, height: number) => Plan>;
}

/** Bytes of four numbers. */
export const groupBytes = (precision: Precision): number => (precision === "f16" ? 8 : 16);
