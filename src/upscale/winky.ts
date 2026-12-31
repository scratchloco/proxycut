import { groupBytes, type Network, type Step } from "./network";
import type { Precision } from "./shader";
import modelUrl from "./winky.bin?url";

const BLOCKS = 7;
/** Groups of four channels at the size of the original, and at half of it. */
const FULL = 8;
const HALF = 32;

interface ConvShape {
  inputs: number;
  outputs: number;
  /** Each pixel is a weighted sum of this many pixels across and down. */
  kernel: number;
  /** 2 makes a picture half the size. */
  stride?: 1 | 2;
  /** `image` reads packed colors. `each` lets a channel look only at itself. */
  kind?: "image" | "each";
  /** Turns negative results into zero. */
  positive?: boolean;
  /** Spreads the outputs over 2 x 2 pixels. */
  spread?: boolean;
  /** How many more buffers are added to the source. */
  plusSource?: 1;
  /** How many more buffers are added to the result. */
  plusResult?: 1;
}

const convSize = ({ inputs, outputs, kernel, kind }: ConvShape): number =>
  outputs * kernel ** 2 * (kind === "each" ? 1 : inputs * 4) + outputs;

const header = (precision: Precision): string => `
${precision === "f16" ? "enable f16;" : ""}
alias Num = ${precision};
alias Num4 = vec4<Num>;

/** The size is that of the pixels this layer goes through. */
struct Layer { width: u32, height: u32, start: u32 }

@group(0) @binding(0) var<uniform> layer: Layer;
@group(0) @binding(1) var<storage, read> model: array<Num4>;
`;

const START = `
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= layer.width || id.y >= layer.height) { return; }
`;

function convShader(shape: ConvShape, precision: Precision): string {
  const { inputs, outputs, kernel, stride = 1, kind, positive, spread, plusSource, plusResult } = shape;
  const extras = [plusSource && "alsoSource", plusResult && "alsoResult"].filter((name) => name !== undefined);
  const read = kind === "image" ? "Num4(vec4<f32>(unpack4x8unorm(source[pixel]).rgb - 0.45, 0.0))" : `source[pixel + input]${plusSource ? " + alsoSource[pixel + input]" : ""}`;
  const outputGroups = spread ? outputs / 4 : outputs;
  const place = spread
    ? `let corner = id.z / ${outputGroups}u;
  let at = ((id.y * 2u + corner / 2u) * layer.width * 2u + id.x * 2u + corner % 2u) * ${outputGroups}u + id.z % ${outputGroups}u;`
    : `let at = (id.y * layer.width + id.x) * ${outputs}u + id.z;`;
  return `${header(precision)}
@group(0) @binding(2) var<storage, read> source: array<${kind === "image" ? "u32" : "Num4"}>;
@group(0) @binding(3) var<storage, read_write> result: array<Num4>;
${extras.map((name, i) => `@group(0) @binding(${4 + i}) var<storage, read> ${name}: array<Num4>;`).join("\n")}

const TAPS = ${kernel ** 2}u;
const INPUTS = ${inputs}u;
const WEIGHTS = ${convSize(shape) - outputs}u;
${START}
  let size = vec2<i32>(vec2(layer.width, layer.height) * ${stride}u);
  var total = model[layer.start + WEIGHTS + id.z];
  for (var tap = 0u; tap < TAPS; tap += 1u) {
    let near = vec2<i32>(id.xy * ${stride}u + vec2(tap % ${kernel}u, tap / ${kernel}u)) - ${stride === 1 ? (kernel - 1) / 2 : 0};
    if (any(near < vec2(0)) || any(near >= size)) { continue; }
    let pixel = u32(near.y * size.x + near.x) * INPUTS;
${
  kind === "each"
    ? "    total += model[layer.start + id.z * TAPS + tap] * source[pixel + id.z];"
    : `    var weight = layer.start + (id.z * TAPS + tap) * INPUTS * 4u;
    for (var input = 0u; input < INPUTS; input += 1u) {
      let value = ${read};
      total += model[weight] * value.x + model[weight + 1u] * value.y + model[weight + 2u] * value.z + model[weight + 3u] * value.w;
      weight += 4u;
    }`
}
  }
  ${place}
  result[at] = ${positive ? "max(total, Num4(0.0))" : "total"}${plusResult ? " + alsoResult[at]" : ""};
}
`;
}

/** Two sums of the same pixel, where the second decides how much of the first gets through. */
const gateShader = (precision: Precision): string => `${header(precision)}
@group(0) @binding(2) var<storage, read> source: array<Num4>;
@group(0) @binding(3) var<storage, read_write> result: array<Num4>;

fn sum(pixel: u32, output: u32, start: u32) -> Num4 {
  var total = model[start + ${HALF * HALF * 4}u + output];
  var weight = start + output * ${HALF * 4}u;
  for (var input = 0u; input < ${HALF}u; input += 1u) {
    let value = source[pixel + input];
    total += model[weight] * value.x + model[weight + 1u] * value.y + model[weight + 2u] * value.z + model[weight + 3u] * value.w;
    weight += 4u;
  }
  return total;
}
${START}
  let pixel = (id.y * layer.width + id.x) * ${HALF}u;
  let gate = sum(pixel, id.z, layer.start + ${HALF * HALF * 4 + HALF}u);
  // Beyond 10 nothing gets through anyway, and 16-bit numbers would run out.
  result[pixel + id.z] = sum(pixel, id.z, layer.start) / (1.0 + exp(-max(gate, Num4(-10.0))));
}
`;

/** Adds the finished detail to the original, enlarged smoothly. */
const pixelsShader = (precision: Precision): string => `${header(precision)}
@group(0) @binding(2) var<storage, read> source: array<Num4>;
@group(0) @binding(3) var<storage, read_write> result: array<u32>;
@group(0) @binding(4) var<storage, read> image: array<u32>;

fn before(at: vec2<i32>) -> vec3<f32> {
  let size = vec2<i32>(vec2(layer.width, layer.height) / 2u);
  let inside = clamp(at, vec2(0), size - 1);
  return unpack4x8unorm(image[inside.y * size.x + inside.x]).rgb;
}
${START}
  // The source is twice as wide as the result, and has two groups for every pixel.
  let size = vec2<i32>(vec2(layer.width, layer.height) * 2u);
  var total = model[layer.start + 128u];
  for (var tap = 0u; tap < 16u; tap += 1u) {
    let near = vec2<i32>(id.xy * 2u + vec2(tap % 4u, tap / 4u)) - 1;
    if (any(near < vec2(0)) || any(near >= size)) { continue; }
    let pixel = u32(near.y * size.x + near.x) * 2u;
    for (var input = 0u; input < 2u; input += 1u) {
      let weight = layer.start + (tap * 2u + input) * 4u;
      let value = source[pixel + input];
      total += model[weight] * value.x + model[weight + 1u] * value.y + model[weight + 2u] * value.z + model[weight + 3u] * value.w;
    }
  }
  let middle = vec2<i32>(id.xy / 2u);
  let side = vec2<i32>(id.xy % 2u) * 2 - 1;
  let across = mix(before(middle + vec2(side.x, 0)), before(middle), 0.75);
  let acrossNext = mix(before(middle + side), before(middle + vec2(0, side.y)), 0.75);
  let color = mix(acrossNext, across, 0.75) + vec3<f32>(total.rgb);
  result[id.y * layer.width + id.x] = pack4x8unorm(vec4<f32>(color, 1.0));
}
`;

const CONVS = {
  head: { inputs: 1, outputs: FULL, kernel: 3, kind: "image" },
  toHalf: { inputs: FULL, outputs: HALF, kernel: 2, stride: 2 },
  around: { inputs: HALF, outputs: HALF, kernel: 7, kind: "each" },
  down: { inputs: HALF, outputs: HALF, kernel: 1, plusResult: 1 },
  local: { inputs: HALF, outputs: HALF, kernel: 3, positive: true },
  toFull: { inputs: HALF, outputs: HALF, kernel: 1, spread: true, plusSource: 1, plusResult: 1 },
  detail: { inputs: FULL, outputs: FULL, kernel: 3, positive: true },
  detailEnd: { inputs: FULL, outputs: FULL, kernel: 3, plusResult: 1 },
  twice: { inputs: FULL, outputs: 16, kernel: 3, positive: true, spread: true },
  fourTimes: { inputs: 4, outputs: 8, kernel: 3, positive: true, spread: true },
} as const satisfies Record<string, ConvShape>;

/**
 * WinkyUpscaler 2 Fast: a thin path at the size of the original keeps edges and letters, while a wide one at half
 * the size looks further around.
 */
export const winky: Network = {
  modelUrl,
  maxPiece: 304,
  overlap: 24,
  multiple: 2,
  async prepare(makePipeline, precision) {
    const conv = (shape: ConvShape) => makePipeline(convShader(shape, precision));
    const [head, toHalf, around, gate, down, local, toFull, detail, detailEnd, twice, fourTimes, pixels] = await Promise.all([
      conv(CONVS.head),
      conv(CONVS.toHalf),
      conv(CONVS.around),
      makePipeline(gateShader(precision)),
      conv(CONVS.down),
      conv(CONVS.local),
      conv(CONVS.toFull),
      conv(CONVS.detail),
      conv(CONVS.detailEnd),
      conv(CONVS.twice),
      conv(CONVS.fourTimes),
      makePipeline(pixelsShader(precision)),
    ]);
    return (width, height) => {
      const steps: Step[] = [];
      let start = 0;
      const add = (pipeline: GPUComputePipeline, from: readonly string[], to: string, scale: number, outputs: number, size: number): void => {
        steps.push({ pipeline, from, to, start, width: width * scale, height: height * scale, outputs });
        start += size;
      };
      const addConv = (pipeline: GPUComputePipeline, shape: ConvShape, from: readonly string[], to: string, scale: number): void =>
        add(pipeline, from, to, scale, shape.outputs, convSize(shape));

      addConv(head, CONVS.head, ["image"], "full", 1);
      addConv(toHalf, CONVS.toHalf, ["full"], "half", 0.5);
      let before = "half";
      for (let block = 0; block < BLOCKS; block += 1) {
        addConv(around, CONVS.around, [before], "x", 0.5);
        add(gate, ["x"], "y", 0.5, HALF, 2 * (HALF * HALF * 4 + HALF));
        addConv(down, CONVS.down, ["y", before], "x", 0.5);
        addConv(local, CONVS.local, ["x"], "y", 0.5);
        addConv(down, CONVS.down, ["y", "x"], "trunk", 0.5);
        before = "trunk";
      }
      addConv(toFull, CONVS.toFull, ["trunk", "half", "full"], "wide", 0.5);
      addConv(detail, CONVS.detail, ["wide"], "full", 1);
      addConv(detailEnd, CONVS.detailEnd, ["full", "wide"], "result", 1);
      addConv(twice, CONVS.twice, ["result"], "twice", 1);
      addConv(fourTimes, CONVS.fourTimes, ["twice"], "fourTimes", 2);
      add(pixels, ["fourTimes", "image"], "finished", 2, 1, 129);

      const full = width * height * FULL * groupBytes(precision);
      return {
        // Half the width and height with four times the channels is the same size again.
        buffers: { full, wide: full, result: full, half: full, x: full, y: full, trunk: full, twice: full * 2, fourTimes: full * 4 },
        steps,
      };
    };
  },
};
