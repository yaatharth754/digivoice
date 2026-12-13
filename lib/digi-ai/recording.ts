import { transcribeOnline, transcribeAudio } from "./client"
import { dictateOnDevice } from "./device-dictation"

export function speechProvider(
  paired: boolean,
  online: boolean,
  preferDevice: boolean
) {
  if (
    typeof MediaRecorder === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  )
    return "browser"
  if (paired) return "paired"
  if (online) return "online"
  return preferDevice ? "device" : "browser"
}

export async function recognizeRecording(
  capture: Awaited<ReturnType<typeof captureCommand>>,
  provider: ReturnType<typeof speechProvider>,
  signal: AbortSignal,
  status: (message: string) => void,
  language?: "en" | "hi"
) {
  const { blob, ...metadata } = capture
  if (provider === "online" || provider === "paired") {
    const transcribe =
      provider === "online" ? transcribeOnline : transcribeAudio
    const result = await transcribe(blob, {
      ...metadata,
      signal,
      id: crypto.randomUUID(),
      retrying: status,
    })
    return result.text
  }
  return dictateOnDevice(blob, signal, language, status)
}

import {
  recordingTypes,
  recordingError,
  transcriptionMessage,
} from "./transcription"

export async function captureCommand(
  signal: AbortSignal,
  ready: (stop: () => void) => void
) {
  const mimeType = recordingTypes.find((type) =>
    MediaRecorder.isTypeSupported(type)
  )
  if (!mimeType) throw new Error(transcriptionMessage(415))
  const stream = await navigator.mediaDevices
    .getUserMedia({
      audio: {
        channelCount: { ideal: 1 },
        sampleRate: { ideal: 16000 },
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
    .catch((error) => {
      throw new Error(recordingError(error))
    })
  try {
    signal.throwIfAborted()
    const settings = stream.getAudioTracks()[0]?.getSettings?.() ?? {}
    const recorder = new MediaRecorder(stream, { mimeType })
    const chunks: Blob[] = []
    const start = Date.now()
    const blob = await new Promise<Blob>((resolve, reject) => {
      let timer: number
      function cleanup() {
        clearTimeout(timer)
        signal.removeEventListener("abort", cancel)
        recorder.ondataavailable = null
        recorder.onstop = null
        recorder.onerror = null
      }
      function cancel() {
        cleanup()
        reject(signal.reason ?? new Error(recordingError(null)))
        if (recorder.state !== "inactive") {
          try {
            recorder.stop()
          } catch {
            /* The stream is released in finally. */
          }
        }
      }
      function stop() {
        if (recorder.state === "inactive") return
        clearTimeout(timer)
        timer = window.setTimeout(cancel, 3000)
        try {
          recorder.stop()
        } catch {
          cancel()
        }
      }
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onerror = cancel
      recorder.onstop = () => {
        cleanup()
        resolve(
          new Blob(chunks, {
            type: recorder.mimeType || chunks[0]?.type || mimeType,
          })
        )
      }
      recorder.start()
      signal.addEventListener("abort", cancel, { once: true })
      timer = window.setTimeout(stop, 20000)
      ready(stop)
    })
    return {
      blob,
      durationMs: Date.now() - start,
      sampleRate: settings.sampleRate,
      channelCount: settings.channelCount,
    }
  } finally {
    stream.getTracks().forEach((track) => track.stop())
  }
}
