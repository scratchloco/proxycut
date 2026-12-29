import type { Pixels } from "../core/bleed";
import modelUrl from "./model.bin?url";
import { layerShader, type Precision } from "./shader";

// TypeScript describes WebGPU but leaves out these two global values.
declare const GPUBufferUsage: Record<"MAP_READ" | "COPY_SRC" | "COPY_DST" | "UNIFORM" | "STORAGE", number>;
declare const GPUMapMode: Record<"READ", number>;

/** Why pictures cannot be upscaled on this device. The message is shown as it is. */
export class EngineError extends Error {
  override name = "EngineError";
}

/** How much larger the finished picture is. Scryfall's art goes from about 300 to 600 dots per inch. */
export const SCALE = 2;
/** The largest piece worked on at once, which keeps memory low enough for a phone. */
const MAX_PIECE = 448;
/** Extra pixels around each piece, so that the seams do not show. */
const OVERLAP = 16;
const MIDDLE_LAYERS = 32;
const CHANNEL_GROUPS = 16;
/** Layers sent at once. Short batches keep the screen responsive. */
const BATCH = 8;

export interface Engine {
  /** `onProgress` gets the finished share, from 0 to 1. */
  upscale: (picture: Pixels, signal: AbortSignal, onProgress?: (share: number) => void) => Promise<Pixels>;
  close: () => void;
}

export const canUpscale = (): boolean => "gpu" in navigator;

const layerSize = (inputs: number, outputs: number, hasSlope: boolean): number =>
  outputs * 9 * inputs * 4 + outputs * (hasSlope ? 2 : 1);

/** Gets the graphics chip and the model ready. */
export async function startEngine(allowed: readonly Precision[] = ["f16", "f32"]): Promise<Engine> {
  const adapter = canUpscale() ? await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }) : null;
  if (!adapter) throw new EngineError("This browser cannot upscale. Use Chrome on a Mac, or Safari on macOS 26 or iOS 26 or later.");
  const precision: Precision = allowed.includes("f16") && adapter.features.has("shader-f16") ? "f16" : "f32";
  const device = await adapter.requestDevice({ requiredFeatures: precision === "f16" ? ["shader-f16"] : [] });
  let lost = false;
  void device.lost.then(() => (lost = true));

  try {
    return await build(device, precision, () => lost);
  } catch (problem) {
    device.destroy();
    throw problem;
  }
}

async function build(device: GPUDevice, precision: Precision, isLost: () => boolean): Promise<Engine> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new EngineError("The upscaler did not download. Check your connection and try again.");
  const packed = await response.arrayBuffer();
  const numbers = precision === "f16" ? new Uint8Array(packed) : halvesToFloats(new Uint16Array(packed));
  const model = device.createBuffer({ size: numbers.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(model, 0, numbers);

  const pipeline = (shape: Parameters<typeof layerShader>[0]): Promise<GPUComputePipeline> =>
    device.createComputePipelineAsync({
      layout: "auto",
      compute: { module: device.createShaderModule({ code: layerShader(shape, precision) }) },
    });
  const [first, middle, last] = await Promise.all([
    pipeline({ inputs: 1, outputs: CHANNEL_GROUPS, kind: "image" }),
    pipeline({ inputs: CHANNEL_GROUPS, outputs: CHANNEL_GROUPS, kind: "middle" }),
    pipeline({ inputs: CHANNEL_GROUPS, outputs: 3, kind: "pixels" }),
  ]);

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
      const between = width * height * CHANNEL_GROUPS * (precision === "f16" ? 8 : 16);
      let source = buffer(between, STORAGE);
      let target = buffer(between, STORAGE);
      const finished = buffer(colors.byteLength * SCALE * SCALE, STORAGE | COPY_SRC);
      const readable = buffer(finished.size, COPY_DST | MAP_READ);

      let start = 0;
      let encoder = device.createCommandEncoder();
      const layers = MIDDLE_LAYERS + 2;
      for (let i = 0; i < layers; i += 1) {
        const isFirst = i === 0;
        const isLast = i === layers - 1;
        const settings = buffer(16, UNIFORM | COPY_DST);
        device.queue.writeBuffer(settings, 0, new Uint32Array([width, height, start]));
        const chosen = isFirst ? first : isLast ? last : middle;
        const used = [settings, model, isFirst ? image : source, isLast ? finished : target, ...(isLast ? [image] : [])];
        const pass = encoder.beginComputePass();
        pass.setPipeline(chosen);
        pass.setBindGroup(
          0,
          device.createBindGroup({
            layout: chosen.getBindGroupLayout(0),
            entries: used.map((item, binding) => ({ binding, resource: { buffer: item } })),
          }),
        );
        pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8), isLast ? 1 : CHANNEL_GROUPS);
        pass.end();
        start += layerSize(isFirst ? 1 : CHANNEL_GROUPS, isLast ? 3 : CHANNEL_GROUPS, !isLast);
        [source, target] = [target, source];
        if (isLast) encoder.copyBufferToBuffer(finished, 0, readable, 0, finished.size);
        if (isLast || i % BATCH === BATCH - 1) {
          device.queue.submit([encoder.finish()]);
          encoder = device.createCommandEncoder();
        }
      }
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
      const across = Math.ceil(width / Math.ceil(width / (MAX_PIECE - 2 * OVERLAP)));
      const down = Math.ceil(height / Math.ceil(height / (MAX_PIECE - 2 * OVERLAP)));
      const pieces = Math.ceil(height / down) * Math.ceil(width / across);
      let finishedPieces = 0;
      for (let top = 0; top < height; top += down) {
        for (let left = 0; left < width; left += across) {
          signal.throwIfAborted();
          if (isLost()) throw new Error("The graphics chip stopped");
          const pieceWidth = across + 2 * OVERLAP;
          const pieceHeight = down + 2 * OVERLAP;
          const piece = new Uint32Array(pieceWidth * pieceHeight);
          for (let y = 0; y < pieceHeight; y += 1) {
            const fromY = mirrored(top - OVERLAP + y, height);
            for (let x = 0; x < pieceWidth; x += 1) {
              piece[y * pieceWidth + x] = colors[fromY * width + mirrored(left - OVERLAP + x, width)] ?? 0;
            }
          }
          const larger = await runPiece(piece, pieceWidth, pieceHeight);
          const columns = Math.min(across, width - left) * SCALE;
          const rows = Math.min(down, height - top) * SCALE;
          for (let y = 0; y < rows; y += 1) {
            const from = (y + OVERLAP * SCALE) * pieceWidth * SCALE + OVERLAP * SCALE;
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
