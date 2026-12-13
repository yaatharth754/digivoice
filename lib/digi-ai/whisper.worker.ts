import { env, pipeline } from "@huggingface/transformers"

env.allowLocalModels = false
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1

self.onmessage = async ({ data }) => {
  try {
    const recognize = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-tiny",
      {
        device: "wasm",
        dtype: "q8",
      }
    )
    self.postMessage({ ready: true })
    const result = await recognize(data.samples, {
      language: data.language,
      task: "transcribe",
      max_new_tokens: 128,
    })
    self.postMessage({
      text: (Array.isArray(result) ? result[0] : result).text.trim(),
    })
  } catch (error) {
    console.warn("On-device dictation failed", error)
    self.postMessage({ failed: true })
  }
}
