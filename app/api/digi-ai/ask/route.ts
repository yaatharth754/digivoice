import { inShop, ownerAccess } from "@/lib/server/access"
import { storageFailure } from "@/lib/server/workspace"
import {
  answerShopQuestion,
  emptyRagState,
  RagError,
  ragConfigured,
  ragModel,
  ragStateFromSnapshot,
  type RagShopState,
} from "@/lib/digi-ai/rag"

const NO_STORE = { "Cache-Control": "no-store" } as const
const MAX_BODY_BYTES = 2_000_000
const MAX_TRANSCRIPT_CHARS = 400
const RATE_WINDOW_MS = 10 * 60_000
const RATE_LIMIT = 30
const MAX_RATE_KEYS = 2_000

/**
 * Small in-memory guard. Serverless instances each keep their own window, and
 * Groq's free quota is organization-wide, so this is a best-effort stop for a
 * single abusive client rather than a hard billing control.
 */
const buckets = new Map<string, number[]>()

function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local"
}

function takeRequest(key: string, now = Date.now()) {
  const recent = (buckets.get(key) ?? []).filter(
    (at) => at > now - RATE_WINDOW_MS
  )
  if (recent.length >= RATE_LIMIT) {
    buckets.set(key, recent)
    return false
  }
  recent.push(now)
  buckets.set(key, recent)
  if (buckets.size > MAX_RATE_KEYS) {
    for (const [entry, times] of buckets) {
      if (!times.some((at) => at > now - RATE_WINDOW_MS)) buckets.delete(entry)
      if (buckets.size <= MAX_RATE_KEYS) break
    }
  }
  return true
}

function message(
  text: string,
  status: number,
  detail: string,
  model = "shop records",
  extra: Record<string, unknown> = {}
) {
  return Response.json(
    { type: status >= 400 ? "error" : "message", message: text, detail, model, ...extra },
    { status, headers: NO_STORE }
  )
}

/** Report whether the free Groq reader is configured, without exposing the key. */
export async function GET() {
  return Response.json(
    {
      configured: ragConfigured(),
      model: ragConfigured() ? ragModel() : null,
      provider: "groq",
      mode: "bm25-over-shop-records",
    },
    { headers: NO_STORE }
  )
}

export async function POST(request: Request) {
  if (!takeRequest(clientKey(request))) {
    return Response.json(
      {
        type: "error",
        message:
          "Too many free-form questions from this network. Try again in a few minutes, or use a direct cart or stock command.",
        detail: "rate_limited",
        model: "shop records",
      },
      {
        status: 429,
        headers: { ...NO_STORE, "Retry-After": "60" },
      }
    )
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return message("That request was too large.", 413, "payload_too_large")
  }

  const body = (await request.json().catch(() => null)) as
    | { transcript?: unknown; shared?: unknown; snapshot?: unknown }
    | null
  if (!body) {
    return message("Send a question with the request.", 400, "invalid_json")
  }

  const transcript =
    typeof body.transcript === "string"
      ? body.transcript.replace(/\s+/g, " ").trim()
      : ""
  if (transcript.length < 2 || transcript.length > MAX_TRANSCRIPT_CHARS) {
    return message(
      `Ask a short question (2 to ${MAX_TRANSCRIPT_CHARS} characters).`,
      400,
      "invalid_question"
    )
  }

  let state: RagShopState
  if (body.shared === true) {
    const owner = await ownerAccess(request)
    if (owner instanceof Response) return owner
    try {
      state =
        (await inShop(owner, async (sql) => {
          const [row] =
            await sql`SELECT snapshot FROM digivoice_workspace WHERE id = 1`
          return row ? ragStateFromSnapshot(row.snapshot) : null
        })) ?? emptyRagState()
    } catch (error) {
      return storageFailure(error)
    }
  } else {
    const snapshot = ragStateFromSnapshot(body.snapshot)
    if (!snapshot) {
      return message(
        "The shop snapshot was missing or unreadable. Reload the demo and try again.",
        400,
        "invalid_snapshot"
      )
    }
    state = snapshot
  }

  try {
    const answer = await answerShopQuestion({ state, transcript })
    return Response.json(
      { type: "message", ...answer },
      { headers: NO_STORE }
    )
  } catch (error) {
    if (!(error instanceof RagError)) {
      console.error("Digi RAG failed", "UNKNOWN")
      return message(
        "The grounded answer service is temporarily unavailable. Try a direct cart command or ask again later.",
        502,
        "rag_upstream"
      )
    }

    switch (error.code) {
      case "unconfigured":
        return message(
          "Grounded free-form answers are not configured on this server. Ask about sales, stock, dues or bills, or give a direct command.",
          503,
          "rag_unconfigured"
        )
      case "rate_limited":
        return message(
          "The free Groq quota is busy right now. Try again in a minute, or give a direct command.",
          429,
          "rag_rate_limited"
        )
      case "ungrounded":
        console.warn("Digi RAG rejected an ungrounded answer")
        return Response.json(
          {
            type: "message",
            message:
              "I could not confirm that answer from your shop records, so I did not guess. Ask about sales, stock, dues, bills or customers, or give a direct command.",
            detail: "rag_ungrounded",
            model: ragModel(),
            sources: [],
          },
          { headers: NO_STORE }
        )
      default:
        console.error("Digi RAG upstream failure", error.code)
        return message(
          "The free answer service is unavailable right now. Try again later, or give a direct command.",
          502,
          "rag_upstream"
        )
    }
  }
}
