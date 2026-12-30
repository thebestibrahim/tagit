import path from "path";
import type { InferenceSession } from "onnxruntime-node";
import { MODEL_EDGE } from "./shared";

const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

let session: Promise<InferenceSession> | undefined;
let line: Promise<unknown> = Promise.resolve();

/**
 * models/cutout.onnx is BiRefNet_lite (MIT licence, see models/LICENSE), reworked by
 * scripts/build-cutout-model.py to fit in the memory our server has.
 *
 * Load the model once per server. A failed load is forgotten, so the next photo tries again.
 */
export function loadModel() {
  session ??= (async () => {
    const { InferenceSession } = await import("onnxruntime-node");
    // These two trade a little speed for a lot of memory, which is what's scarce here.
    return InferenceSession.create(path.join(process.cwd(), "models/cutout.onnx"), {
      enableCpuMemArena: false,
      enableMemPattern: false,
      logSeverityLevel: 3,
    });
  })().catch((error) => {
    session = undefined;
    throw error;
  });
  return session;
}

/** How surely each pixel of an RGB square belongs to the item, 0 to 255. */
export async function findItem(rgb: Uint8Array): Promise<Uint8Array> {
  const count = MODEL_EDGE * MODEL_EDGE;
  const run = async () => {
    const [model, { Tensor }] = await Promise.all([loadModel(), import("onnxruntime-node")]);
    const input = new Float32Array(count * 3);
    for (let c = 0; c < 3; c++) for (let i = 0; i < count; i++) input[c * count + i] = (rgb[i * 3 + c] / 255 - MEAN[c]) / SPREAD[c];
    const result = await model.run({ [model.inputNames[0]]: new Tensor("float32", input, [1, 3, MODEL_EDGE, MODEL_EDGE]) });
    const scores = result[model.outputNames[0]].data as Float32Array;
    return Uint8Array.from(scores, (score) => 255 / (1 + Math.exp(-score)));
  };
  // One photo at a time: two together would need more memory than the server has.
  const turn = line.then(run, run);
  line = turn.catch(() => {});
  return turn;
}
