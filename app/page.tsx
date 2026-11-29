import { usesSupabase } from "@/lib/server/supabase"
import { connection } from "next/server"
import { DigiVoiceApp } from "@/components/digivoice/digivoice-app"
import { DigiVoiceProvider } from "@/lib/digivoice/store"

export default async function Page() {
  await connection()
  return (
    <DigiVoiceProvider shared={usesSupabase() || Boolean(process.env.DATABASE_URL)}>
      <DigiVoiceApp authenticated={usesSupabase()} />
    </DigiVoiceProvider>
  )
}
