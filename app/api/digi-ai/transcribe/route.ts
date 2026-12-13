import {
  audioExtension,
  MAX_AUDIO_BYTES,
  retrySeconds,
  transcriptionMessage,
} from "@/lib/digi-ai/transcription"
import { clientKey, createRateLimiter } from "@/lib/server/rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const NO_STORE = { "Cache-Control": "no-store" } as const

const takeRequest = createRateLimiter({ windowMs: 60_000, limit: 30 })

function configured() {
  return Boolean(process.env.GROQ_API_KEY?.trim())
}

function failure(status: number, detail: string, retry?: number) {
  const headers = new Headers(NO_STORE)
  if (retry) headers.set("Retry-After", String(retry))
  const message =
    detail === "stt_unconfigured"
      ? "Online transcription is not configured. Check server settings."
      : transcriptionMessage(status, retry)
  return Response.json({ error: { message }, detail }, { status, headers })
}

/** Tell the browser whether free online transcription is available. */
export async function GET() {
  return Response.json(
    {
      configured: configured(),
      provider: "groq",
      model: process.env.GROQ_WHISPER_MODEL?.trim() || "whisper-large-v3-turbo",
    },
    { headers: NO_STORE }
  )
}

/**
 * Transcribe a short recording with Groq's free Whisper endpoint. The key stays
 * on the server; the browser only receives text. Nothing is saved here.
 */
export async function POST(request: Request) {
  if (!configured()) return failure(503, "stt_unconfigured")
  const key = clientKey(request)
  if (!takeRequest(key))
    return failure(429, "rate_limited", takeRequest.retryAfter(key))
  // Leave room for the multipart envelope. The file itself is checked below.
  if (Number(request.headers.get("content-length")) > MAX_AUDIO_BYTES + 65536)
    return failure(413, "too_large")

  let file: File | null = null
  try {
    const form = await request.formData()
    const entry = form.get("file")
    if (entry instanceof File) file = entry
  } catch {
    return failure(400, "invalid_audio")
  }
  if (!file || !file.size) {
    return failure(400, "invalid_audio")
  }
  if (file.size > MAX_AUDIO_BYTES) return failure(413, "too_large")
  const extension = audioExtension(file.type)
  if (!extension) return failure(415, "unsupported_audio")
  const groqForm = new FormData()
  groqForm.append("file", file, `speech.${extension}`)
  groqForm.append(
    "model",
    process.env.GROQ_WHISPER_MODEL?.trim() || "whisper-large-v3-turbo"
  )
  groqForm.append("response_format", "verbose_json")
  groqForm.append("temperature", "0")

  let response: Response
  try {
    response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY?.trim()}`,
        },
        body: groqForm,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]),
      }
    )
  } catch (error) {
    return error instanceof Error && error.name === "TimeoutError"
      ? failure(408, "provider_timeout")
      : failure(502, "provider_network")
  }
  if (!response.ok) {
    const status = response.status
    const retry = response.headers.get("retry-after")
    // Discard upstream text which can contain credential fragments or request data.
    await response.body?.cancel().catch(() => undefined)
    return failure(
      status,
      status === 429 ? "quota" : "provider_error",
      retry || status === 429 ? retrySeconds(retry) : undefined
    )
  }
  const data = await response.json().catch(() => null)
  if (!data) return failure(502, "invalid_response")
  const text = typeof data?.text === "string" ? data.text.trim() : ""
  if (!text) return failure(422, "empty_transcript")

  return Response.json(
    {
      text,
      language: typeof data?.language === "string" ? data.language : "unknown",
      duration: typeof data?.duration === "number" ? data.duration : 0,
    },
    { headers: NO_STORE }
  )
}
