export const MAX_AUDIO_BYTES = 20 * 1024 * 1024
export const recordingTypes = [
  "audio/webm;codecs=opus",
  "audio/ogg;codecs=opus",
  "audio/mp4",
  "audio/webm",
  "audio/wav",
]

export function audioExtension(type: string) {
  const formats: Record<string, string> = {
    "audio/webm": "webm",
    "audio/mp4": "mp4",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/x-m4a": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
  }
  return formats[type.split(";")[0].toLowerCase().trim()]
}

export function transcriptionMessage(status: number, wait = 30) {
  switch (status) {
    case 401:
      return "Transcription authentication failed. Check the server credentials."
    case 403:
      return "Transcription access was denied. Check the service permissions."
    case 408:
    case 504:
      return "Transcription timed out. Try a shorter recording."
    case 413:
      return "The recording is too large. Try a shorter command."
    case 415:
      return "Unsupported audio format. Try another browser or browser dictation."
    case 400:
    case 422:
      return "The recording could not be processed. Please record again."
    case 429:
      return `Voice request limit reached. Try again in ${wait} seconds.`
    case 0:
      return "The transcription connection failed. Check your internet connection and try again."
    default:
      return "The transcription service is temporarily unavailable. Try again shortly."
  }
}

export function retrySeconds(header: string | null) {
  if (!header) return 30
  const seconds = /^\d+$/.test(header)
    ? Number(header)
    : (Date.parse(header) - Date.now()) / 1000
  return Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : 30
}

export function recordingError(error: unknown) {
  const name = error instanceof Error ? error.name : ""
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Allow microphone access in your browser, then try again."
    case "NotFoundError":
      return "No microphone found. Connect a microphone and try again."
    case "NotReadableError":
      return "The microphone is busy or unavailable. Close other recording apps and retry."
    case "NotSupportedError":
      return transcriptionMessage(415)
    default:
      return "Recording failed. Check your microphone and try again."
  }
}

export interface VoiceRequest {
  id: string
  signal: AbortSignal
  durationMs: number
  sampleRate?: number
  channelCount?: number
  retrying?: (message: string) => void
}

export const voiceStats = { succeeded: 0, failed: 0, retries: 0 }
let retryAt = 0

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener("abort", cancel, { once: true })
  })
}

export async function uploadRecording(
  blob: Blob,
  request: VoiceRequest,
  local?: (form: FormData, signal: AbortSignal) => Promise<Response>
) {
  const extension = audioExtension(blob.type)
  const start = Date.now()
  let status = 0
  let category = "network"
  let retry = 0
  let success = false
  const diagnostic = () => ({
    id: request.id,
    timestamp: new Date().toISOString(),
    recordingMs: request.durationMs,
    mime: blob.type,
    bytes: blob.size,
    sampleRate: request.sampleRate,
    channelCount: request.channelCount,
    provider: local ? "local" : "groq",
    elapsedMs: Date.now() - start,
    status,
    category,
    retry,
    success,
    ...voiceStats,
  })
  try {
    const invalid = !extension
      ? 415
      : !blob.size
        ? 422
        : blob.size > MAX_AUDIO_BYTES
          ? 413
          : 0
    if (invalid) {
      status = invalid
      category = "audio"
      throw new Error(transcriptionMessage(status))
    }
    for (;;) {
      request.signal.throwIfAborted()
      if (!local && retryAt > Date.now()) {
        status = 429
        category = "cooldown"
        throw new Error(
          transcriptionMessage(429, Math.ceil((retryAt - Date.now()) / 1000))
        )
      }
      const form = new FormData()
      form.append("file", blob, `speech.${extension}`)
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(local ? 120000 : 60000),
      ])
      let delay = 0
      let message = ""
      try {
        const response = local
          ? await local(form, signal)
          : await fetch("/api/digi-ai/transcribe", {
              method: "POST",
              body: form,
              signal,
              cache: "no-store",
            })
        status = response.status
        const data = await response.json().catch(() => null)
        signal.throwIfAborted()
        if (response.ok && typeof data?.text === "string" && data.text.trim()) {
          success = true
          category = "success"
          return {
            text: data.text.trim() as string,
            language: String(data.language ?? "unknown"),
            duration: Number(data.duration ?? 0),
            language_probability: Number(data.language_probability ?? 0),
          }
        }
        if (response.ok) status = 422
        const after = response.headers.get("retry-after")
        const wait = retrySeconds(after)
        if (after) delay = wait * 1000
        if (status === 429 && !local) retryAt = Date.now() + wait * 1000
        category = [
          "quota",
          "rate_limited",
          "provider_network",
          "provider_timeout",
          "stt_unconfigured",
          "invalid_audio",
          "empty_transcript",
        ].includes(data?.detail)
          ? data.detail
          : `http_${status}`
        message =
          category === "stt_unconfigured"
            ? "Online transcription is not configured. Check server settings."
            : transcriptionMessage(status, wait)
      } catch {
        request.signal.throwIfAborted()
        status = signal.aborted ? 408 : 0
        category = status ? "timeout" : "network"
        message = transcriptionMessage(status)
      }
      if (
        local ||
        retry >= 2 ||
        delay > 5000 ||
        category === "stt_unconfigured" ||
        ![0, 500, 502, 503].includes(status)
      )
        throw new Error(message)
      console.warn("voice.retry", diagnostic())
      request.retrying?.(
        "Transcription temporarily unavailable. Retrying shortly."
      )
      voiceStats.retries++
      await pause(
        Math.max(delay, 400 * 2 ** retry++ + Math.random() * 250),
        request.signal
      )
    }
  } finally {
    if (request.signal.aborted) category = "cancelled"
    else if (success) voiceStats.succeeded++
    else voiceStats.failed++
    if (!success || process.env.NODE_ENV === "development")
      console.info("voice.session", diagnostic())
  }
}
