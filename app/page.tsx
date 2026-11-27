import { DigiVoiceApp } from "@/components/digivoice/digivoice-app"
import { DigiVoiceProvider } from "@/lib/digivoice/store"

export default function Page() {
  return (
    <DigiVoiceProvider>
      <DigiVoiceApp />
    </DigiVoiceProvider>
  )
}
