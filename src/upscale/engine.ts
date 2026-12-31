import type { Pixels } from "../core/bleed";
import type { UpscalerId } from "../core/upscale";
import { general } from "./general";
import type { Network } from "./network";
import type { Precision } from "./shader";
import { winky } from "./winky";

// TypeScript describes WebGPU but leaves out these two global values.
declare const GPUBufferUsage: Record<"MAP_READ" | "COPY_SRC" | "COPY_DST" | "UNIFORM" | "STORAGE", number>;
declare const GPUMapMode: Record<"READ", number>;

/** Why pictures cannot be upscaled on this device. The message is shown as it is. */
export class EngineError extends Error {
  override name = "EngineError";
}

/** How much larger the finished picture is. Scryfall's art goes from about 300 to 600 dots per inch. */
export const SCALE = 2;
/** Layers sent at once. Short batches keep the screen responsive. */
const BATCH = 8;

export interface Engine {
  /** `onProgress` gets the finished share, from 0 to 1. */
  upscale: (picture: Pixels, signal: AbortSignal, onProgress?: (share: number) => void) => Promise<Pixels>;
  close: () => void;
}

export const canUpscale = (): boolean => "gpu" in navigator;

const NETWORKS: Readonly<Record<UpscalerId, Network>> = { general, winky };

/** Gets the graphics chip and the model ready. */
export async function startEngine(id: UpscalerId, allowed: readonly Precision[] = ["f16", "f32"]): Promise<Engine> {
  const adapter = canUpscale() ? await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }) : null;
  if (!adapter) throw new EngineError("This browser cannot upscale. Use Chrome on a Mac, or Safari on macOS 26 or iOS 26 or later.");
  const precision: Precision = allowed.includes("f16") && adapter.features.has("shader-f16") ? "f16" : "f32";
  const device = await adapter.requestDevice({ requiredFeatures: precision === "f16" ? ["shader-f16"] : [] });
  let lost = false;
  void device.lost.then(() => (lost = true));

  try {
    return await build(device, NETWORKS[id], precision, () => lost);
  } catch (problem) {
    device.destroy();
    throw problem;
  }
}

async function build(device: GPUDevice, network: Network, precision: Precision, isLost: () => boolean): Promise<Engine> {
  const response = await fetch(network.modelUrl);
  if (!response.ok) throw new EngineError("The upscaler did not download. Check your connection and try again.");
  const packed = await response.arrayBuffer();
  const numbers = precision === "f16" ? new Uint8Array(packed) : halvesToFloats(new Uint16Array(packed));
  const model = device.createBuffer({ size: numbers.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(model, 0, numbers);

  const makePipeline = (code: string): Promise<GPUComputePipeline> =>
    device.createComputePipelineAsync({ layout: "auto", compute: { module: device.createShaderModule({ code }) } });
  const planFor = await network.prepare(makePipeline, precision);

  /** Upscales one piece, given as packed colors. */
  const runPiece = async (colors: Uint32Array<ArrayBuffer>, width: number, height: number): Promise<Uint32Array> => {
    const { STORAGE, COPY_DST, COPY_SRC, MAP_READ, UNIFORM } = GPUBufferUsage;
    const buffers: GPUBuffer[] = [];
    const buffer = (size: number, usage: number): GPUBuffer => {
      const made = device.createBuffer({ size, usage });
      buffers.push(made);
      return made;
    };
    const work = async (): Promise<Uint32Array> => {
      const image = buffer(colors.byteLength, STORAGE | COPY_DST);
      device.queue.writeBuffer(image, 0, colors);
      const finished = buffer(colors.byteLength * SCALE * SCALE, STORAGE | COPY_SRC);
      const readable = buffer(finished.size, COPY_DST | MAP_READ);
      const { buffers: sizes, steps } = planFor(width, height);
      const named = new Map([["image", image], ["finished", finished]]);
      for (const [name, size] of Object.entries(sizes)) named.set(name, buffer(size, STORAGE));
      const find = (name: string): GPUBuffer => {
        const found = named.get(name);
        if (!found) throw new Error(`The model has no buffer ${name}`);
        return found;
      };

      let encoder = device.createCommandEncoder();
      steps.forEach((step, i) => {
        const [source, ...others] = step.from.map(find);
        if (!source) throw new Error("A layer needs a source");
        const settings = buffer(16, UNIFORM | COPY_DST);
        device.queue.writeBuffer(settings, 0, new Uint32Array([step.width, step.height, step.start]));
        const used = [settings, model, source, find(step.to), ...others];
        const pass = encoder.beginComputePass();
        pass.setPipeline(step.pipeline);
        pass.setBindGroup(
          0,
          device.createBindGroup({
            layout: step.pipeline.getBindGroupLayout(0),
            entries: used.map((item, binding) => ({ binding, resource: { buffer: item } })),
          }),
        );
        pass.dispatchWorkgroups(Math.ceil(step.width / 8), Math.ceil(step.height / 8), step.outputs);
        pass.end();
        const isLast = i === steps.length - 1;
        if (isLast) encoder.copyBufferToBuffer(finished, 0, readable, 0, finished.size);
        if (isLast || i % BATCH === BATCH - 1) {
          device.queue.submit([encoder.finish()]);
          encoder = device.createCommandEncoder();
        }
      });
      await readable.mapAsync(GPUMapMode.READ);
      return new Uint32Array(readable.getMappedRange().slice(0));
    };
    device.pushErrorScope("out-of-memory");
    device.pushErrorScope("validation");
    const outcome = work();
    // Both are needed: the chip reports what went wrong apart from the work itself.
    const problems = await Promise.all([device.popErrorScope(), device.popErrorScope()]);
    try {
      const finished = await outcome;
      const problem = problems.find((p) => p !== null);
      if (problem) throw new Error(problem.message);
      return finished;
    } finally {
      for (const made of buffers) made.destroy();
    }
  };

  return {
    async upscale(picture, signal, onProgress) {
      const { width, height } = picture;
      const colors = new Uint32Array(picture.data.buffer, picture.data.byteOffset, width * height);
      const result = new Uint32Array(width * SCALE * height * SCALE);
      const { maxPiece, overlap, multiple } = network;
      const room = maxPiece - 2 * overlap;
      const cut = (length: number): number => Math.ceil(length / Math.ceil(length / room) / multiple) * multiple;
      const across = cut(width);
      const down = cut(height);
      const pieces = Math.ceil(height / down) * Math.ceil(width / across);
      let finishedPieces = 0;
      for (let top = 0; top < height; top += down) {
        for (let left = 0; left < width; left += across) {
          signal.throwIfAborted();
          if (isLost()) throw new Error("The graphics chip stopped");
          const pieceWidth = across + 2 * overlap;
          const pieceHeight = down + 2 * overlap;
          const piece = new Uint32Array(pieceWidth * pieceHeight);
          for (let y = 0; y < pieceHeight; y += 1) {
            const fromY = mirrored(top - overlap + y, height);
            for (let x = 0; x < pieceWidth; x += 1) {
              piece[y * pieceWidth + x] = colors[fromY * width + mirrored(left - overlap + x, width)] ?? 0;
            }
          }
          const larger = await runPiece(piece, pieceWidth, pieceHeight);
          const columns = Math.min(across, width - left) * SCALE;
          const rows = Math.min(down, height - top) * SCALE;
          for (let y = 0; y < rows; y += 1) {
            const from = (y + overlap * SCALE) * pieceWidth * SCALE + overlap * SCALE;
            result.set(larger.subarray(from, from + columns), (top * SCALE + y) * width * SCALE + left * SCALE);
          }
          finishedPieces += 1;
          onProgress?.(finishedPieces / pieces);
        }
      }
      const larger = { width: width * SCALE, height: height * SCALE, data: new Uint8ClampedArray(result.buffer) };
      if (!looksAlike(picture, larger)) throw new Error("The upscaled picture does not match the original");
      return larger;
    },
    close: () => device.destroy(),
  };
}

/** Compares squares this wide, so that smoothing the printed dots of an old card does not count as a change. */
const SQUARE = 16;

/** A faulty graphics driver can return noise without an error, so the result is compared with the original. */
export function looksAlike(before: Pixels, after: Pixels): boolean {
  let difference = 0;
  let count = 0;
  for (let y = 0; y + SQUARE <= before.height; y += SQUARE * 2) {
    for (let x = 0; x + SQUARE <= before.width; x += SQUARE * 2) {
      const old = average(before, x, y, SQUARE);
      const now = average(after, x * SCALE, y * SCALE, SQUARE * SCALE);
      old.forEach((value, c) => (difference += Math.abs(value - (now[c] ?? 0))));
      count += old.length;
    }
  }
  return count === 0 || difference / count < 16;
}

function average({ width, data }: Pixels, left: number, top: number, size: number): number[] {
  const sums = [0, 0, 0];
  for (let y = top; y < top + size; y += 1) {
    for (let x = left; x < left + size; x += 1) {
      for (let c = 0; c < 3; c += 1) sums[c] = (sums[c] ?? 0) + (data[(y * width + x) * 4 + c] ?? 0);
    }
  }
  return sums.map((sum) => sum / size ** 2);
}

/** Mirrors positions past either end, so the picture seems to carry on there. */
function mirrored(value: number, size: number): number {
  const inside = value < 0 ? -value : value >= size ? 2 * size - 2 - value : value;
  return Math.min(Math.max(inside, 0), size - 1);
}

/** Turns 16-bit floats into 32-bit ones, for graphics chips that cannot read the small kind. */
export function halvesToFloats(halves: Uint16Array): Float32Array<ArrayBuffer> {
  return Float32Array.from(halves, (half) => {
    const sign = half & 0x8000 ? -1 : 1;
    const exponent = (half >> 10) & 31;
    const fraction = half & 1023;
    return exponent === 0 ? sign * fraction * 2 ** -24 : sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
  });
}
