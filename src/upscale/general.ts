import modelUrl from "./model.bin?url";
import { groupBytes, type Network, type Step } from "./network";
import { layerShader } from "./shader";

const MIDDLE_LAYERS = 32;
const CHANNEL_GROUPS = 16;

const layerSize = (inputs: number, outputs: number, hasSlope: boolean): number =>
  outputs * 9 * inputs * 4 + outputs * (hasSlope ? 2 : 1);

/** realesr-general-x4v3 from Real-ESRGAN: one layer after another, all at the size of the original. */
export const general: Network = {
  modelUrl,
  maxPiece: 448,
  overlap: 16,
  multiple: 1,
  async prepare(makePipeline, precision) {
    const [first, middle, last] = await Promise.all([
      makePipeline(layerShader({ inputs: 1, outputs: CHANNEL_GROUPS, kind: "image" }, precision)),
      makePipeline(layerShader({ inputs: CHANNEL_GROUPS, outputs: CHANNEL_GROUPS, kind: "middle" }, precision)),
      makePipeline(layerShader({ inputs: CHANNEL_GROUPS, outputs: 3, kind: "pixels" }, precision)),
    ]);
    return (width, height) => {
      const between = width * height * CHANNEL_GROUPS * groupBytes(precision);
      const steps: Step[] = [{ pipeline: first, from: ["image"], to: "a", start: 0, width, height, outputs: CHANNEL_GROUPS }];
      let start = layerSize(1, CHANNEL_GROUPS, true);
      let [source, target] = ["a", "b"];
      for (let i = 0; i < MIDDLE_LAYERS; i += 1) {
        steps.push({ pipeline: middle, from: [source], to: target, start, width, height, outputs: CHANNEL_GROUPS });
        start += layerSize(CHANNEL_GROUPS, CHANNEL_GROUPS, true);
        [source, target] = [target, source];
      }
      steps.push({ pipeline: last, from: [source, "image"], to: "finished", start, width, height, outputs: 1 });
      return { buffers: { a: between, b: between }, steps };
    };
  },
};
