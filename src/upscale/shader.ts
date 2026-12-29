export type Precision = "f16" | "f32";

interface LayerShape {
  /** Groups of four channels. */
  inputs: number;
  outputs: number;
  /** `image` reads packed colors, and `pixels` writes the finished picture. */
  kind: "image" | "middle" | "pixels";
}

/** One layer of the model: for every pixel, a weighted sum of the 3 x 3 pixels around it. */
export function layerShader({ inputs, outputs, kind }: LayerShape, precision: Precision): string {
  const isImage = kind === "image";
  const isPixels = kind === "pixels";
  return `
${precision === "f16" ? "enable f16;" : ""}
alias Num = ${precision};
alias Num4 = vec4<Num>;

struct Layer { width: u32, height: u32, start: u32 }

@group(0) @binding(0) var<uniform> layer: Layer;
@group(0) @binding(1) var<storage, read> model: array<Num4>;
@group(0) @binding(2) var<storage, read> source: array<${isImage ? "u32" : "Num4"}>;
@group(0) @binding(3) var<storage, read_write> result: array<${isPixels ? "u32" : "Num4"}>;
${isPixels ? "@group(0) @binding(4) var<storage, read> image: array<u32>;" : ""}

const INPUTS = ${inputs}u;
const OUTPUTS = ${outputs}u;
const WEIGHTS = OUTPUTS * 9u * INPUTS * 4u;

fn sum(at: vec2<u32>, output: u32) -> Num4 {
  var total = model[layer.start + WEIGHTS + output];
  for (var tap = 0u; tap < 9u; tap += 1u) {
    let near = vec2<i32>(at) + vec2<i32>(i32(tap % 3u) - 1, i32(tap / 3u) - 1);
    if (near.x < 0 || near.y < 0 || near.x >= i32(layer.width) || near.y >= i32(layer.height)) { continue; }
    let pixel = (u32(near.y) * layer.width + u32(near.x)) * INPUTS;
    var weight = layer.start + (output * 9u + tap) * INPUTS * 4u;
    for (var input = 0u; input < INPUTS; input += 1u) {
      let value = ${isImage ? "Num4(vec4<f32>(unpack4x8unorm(source[pixel]).rgb, 0.0))" : "source[pixel + input]"};
      total += model[weight] * value.x + model[weight + 1u] * value.y + model[weight + 2u] * value.z + model[weight + 3u] * value.w;
      weight += 4u;
    }
  }
  return total;
}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= layer.width || id.y >= layer.height) { return; }
  let pixel = id.y * layer.width + id.x;
${
  isPixels
    ? `  let red = vec4<f32>(sum(id.xy, 0u));
  let green = vec4<f32>(sum(id.xy, 1u));
  let blue = vec4<f32>(sum(id.xy, 2u));
  let before = unpack4x8unorm(image[pixel]).rgb;
  for (var i = 0u; i < 4u; i += 1u) {
    let color = before + vec3<f32>(red[i], green[i], blue[i]);
    result[(id.y * 2u + i / 2u) * layer.width * 2u + id.x * 2u + i % 2u] = pack4x8unorm(vec4<f32>(color, 1.0));
  }`
    : `  let total = sum(id.xy, id.z);
  let slope = model[layer.start + WEIGHTS + OUTPUTS + id.z];
  result[pixel * OUTPUTS + id.z] = select(total * slope, total, total >= Num4(0.0));`
}
}
`;
}
