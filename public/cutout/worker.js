import * as ort from "./ort.wasm.bundle.min.mjs";

// Single-threaded WASM works without cross-origin isolation on mobile.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", self.location.href).href;

self.onmessage = async ({ data }) => {
  try {
    const session = await ort.InferenceSession.create("/cutout/u2netp.onnx", { executionProviders: ["wasm"] });
    const size = 320 * 320;
    const rgb = new Float32Array(3 * size);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < size; i++) {
        rgb[c * size + i] = (data[4 * i + c] / 255 - mean[c]) / std[c];
      }
    }
    const result = await session.run({
      [session.inputNames[0]]: new ort.Tensor("float32", rgb, [1, 3, 320, 320])
    }, [session.outputNames[0]]);
    const mask = result[session.outputNames[0]].data;
    self.postMessage(mask);
  } catch {
    self.postMessage(null);
  }
};
