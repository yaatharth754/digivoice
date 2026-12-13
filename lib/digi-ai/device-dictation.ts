// Decode the browser's recording into mono PCM at Whisper's input rate.
export async function dictateOnDevice(
  blob: Blob,
  signal: AbortSignal,
  language: "en" | "hi" | undefined,
  status: (message: string) => void
) {
  const context = new OfflineAudioContext(1, 1, 16000)
  const audio = await context.decodeAudioData(await blob.arrayBuffer())
  signal.throwIfAborted()
  const samples = audio.getChannelData(0)
  if (!samples.some((value) => Math.abs(value) > 0.002)) {
    throw new Error(
      "The recording was silent. Check the selected microphone and try again."
    )
  }
  status(
    "Loading on-device speech recognition. The first download may take a minute."
  )
  const worker = new Worker(new URL("./whisper.worker.ts", import.meta.url))
  const unavailable = new Error(
    "Could not load on-device dictation. Check your connection and retry the speech model download."
  )
  let timer: number | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      timer = window.setTimeout(() => reject(unavailable), 180000)
      signal.onabort = () => reject(signal.reason)
      worker.onerror = () => reject(unavailable)
      worker.onmessage = ({ data }) => {
        if (data.ready) status("Transcribing on this device…")
        else if (data.failed) reject(unavailable)
        else if (!data.text)
          reject(new Error("No speech detected. Please try again."))
        else resolve(data.text)
      }
      worker.postMessage({ samples, language }, [samples.buffer])
    })
  } finally {
    clearTimeout(timer)
    signal.onabort = null
    worker.terminate()
  }
}
