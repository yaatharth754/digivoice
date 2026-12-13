import { z } from "zod"
import { ownerAccess } from "@/lib/server/access"
import { providers, requestPlan } from "@/lib/server/voice-provider"
import { clientKey, createRateLimiter } from "@/lib/server/rate-limit"
import { relevantTools } from "@/lib/digi-ai/voice-retrieval"

const limit = createRateLimiter({ windowMs: 60000, limit: 20 })
const bodySchema = z.strictObject({
  transcript: z.string().trim().min(1).max(800),
  screen: z.string().max(32),
  previous: z.array(z.string().max(800)).max(4),
  records: z.array(z.string().max(320)).max(9),
})
const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } })
const authRequired = () =>
  Boolean(
    process.env.DATABASE_URL ||
      process.env.DIGIVOICE_OWNER_PASSWORD ||
      process.env.SUPABASE_URL
  )

export function GET() {
  return reply({
    configured: providers().length > 0,
    requiresAuth: authRequired(),
  })
}

export async function POST(request: Request) {
  const choices = providers()
  if (!choices.length) return reply({ configured: false })
  const host = request.headers.get("host")
  const origin = URL.parse(request.headers.get("origin") ?? "")
  if (!origin || origin.host !== host)
    return reply({ error: "Invalid origin" }, 403)
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
  if (!local || authRequired()) {
    const owner = await ownerAccess(request)
    if (owner instanceof Response) return owner
  }
  if (!limit(clientKey(request)))
    return reply(
      { error: "Too many planning requests. Try again shortly." },
      429
    )
  if (Number(request.headers.get("content-length")) > 32000)
    return reply({ error: "Request too large" }, 413)
  const input = bodySchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return reply({ error: "Invalid voice input." }, 400)
  const schemas = relevantTools(
    [...input.data.previous, input.data.transcript].join(" ")
  )
  for (const provider of choices) {
    try {
      const result = await requestPlan(
        provider,
        JSON.stringify(input.data),
        schemas,
        request.signal
      )
      return reply(result)
    } catch {
      if (
        request.signal.aborted ||
        process.env.DIGIVOICE_LLM_FALLBACK !== "true"
      )
        break
    }
  }
  return reply(
    {
      error:
        "Voice planning failed. Check the selected model, key and region or rephrase the request.",
    },
    502
  )
}
