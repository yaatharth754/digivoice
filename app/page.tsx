import { connection } from "next/server"
import { DigiVoiceApp } from "@/components/digivoice/digivoice-app"
import { DigiVoiceProvider } from "@/lib/digivoice/store"

export default async function Page() {
  await connection()
  return (
    <DigiVoiceProvider
      shared={Boolean(process.env.DATABASE_URL)}
      smtp={Boolean(
        process.env.SMTP_HOST &&
        process.env.SMTP_FROM &&
        process.env.DATABASE_URL
      )}
    >
      <DigiVoiceApp />
    </DigiVoiceProvider>
  )
}
