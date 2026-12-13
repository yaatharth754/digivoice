import { EDGE_VOICES, onlineTtsEnabled, synthesizeEdgeSpeech, type EdgeVoice } from "@/lib/digi-ai/edge-tts"
import { chooseSpeechVoice, speechText } from "@/lib/digi-ai/speech"
import { clientKey, createRateLimiter } from "@/lib/server/rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 30

const NO_STORE = { "Cache-Control": "no-store" } as const
const MAX_TEXT_CHARS = 700
const takeRequest = createRateLimiter({ windowMs: 10 * 60_000, limit: 90 })

function failure(message: string, status: number, detail: string) {
  return Response.json({ error: { message }, detail }, { status, headers: NO_STORE })
}

/** Tell the browser whether the free online voice is available. */
export async function GET() {
  return Response.json(
    {
      configured: onlineTtsEnabled(),
      provider: "edge-read-aloud",
      voices: EDGE_VOICES,
    },
    { headers: NO_STORE }
  )
}

/**
 * Speak a short reply with a calm British male voice (or a male Hindi voice).
 * No key and no local engine are needed. If this free service is unavailable,
 * the browser falls back to its own speech synthesis.
 */
export async function POST(request: Request) {
  if (!onlineTtsEnabled()) {
    return failure("Online speech is turned off. The browser voice will be used.", 503, "tts_disabled")
  }
  if (!takeRequest(clientKey(request))) {
    return failure("Too many speech requests. Wait a minute and try again.", 429, "rate_limited")
  }

  const body = (await request.json().catch(() => null)) as
    | { text?: unknown; voice?: unknown }
    | null
  const raw = typeof body?.text === "string" ? body.text : ""
  const text = speechText(raw).slice(0, MAX_TEXT_CHARS)
  if (!text) {
    return failure("Send the text to speak.", 400, "invalid_text")
  }

  const requested = body?.voice
  const voice: EdgeVoice = chooseSpeechVoice(text, requested)

  let audio: Buffer
  try {
    audio = await synthesizeEdgeSpeech(text, voice)
  } catch {
    return failure(
      "The online voice could not speak that. The browser voice will be used.",
      503,
      "tts_unavailable"
    )
  }

  return new Response(new Uint8Array(audio), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "audio/mpeg",
      "Content-Length": String(audio.length),
      "X-Digi-Voice": voice,
    },
  })
}
