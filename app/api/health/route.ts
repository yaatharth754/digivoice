import { onlineTtsEnabled } from "@/lib/digi-ai/edge-tts"
import { supabaseConfig } from "@/lib/server/supabase-config"

export const dynamic = "force-dynamic"

/**
 * Public readiness probe. It reports only whether each free feature is
 * configured; keys, URLs and passwords stay on the server.
 */
export function GET() {
  const supabase = supabaseConfig()
  const database = Boolean(process.env.DATABASE_URL?.trim())
  const groq = Boolean(process.env.GROQ_API_KEY?.trim())
  return Response.json(
    {
      status: "ok",
      features: {
        demo: true,
        supabaseAuth: supabase.ready,
        sharedShop: supabase.ready && database,
        groundedAnswers: groq,
        onlineVoiceInput: groq,
        onlineVoiceOutput: onlineTtsEnabled(),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  )
}
