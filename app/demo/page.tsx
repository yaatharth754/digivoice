import Link from "next/link"
import { DigiVoiceApp } from "@/components/digivoice/digivoice-app"
import { DigiVoiceProvider } from "@/lib/digivoice/store"

export default function DemoPage() {
  return (
    <>
      <aside className="no-print relative z-20 flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-2 text-sm">
        <p>
          <strong>Demo shop</strong> · Sample records and changes stay in this
          browser.
        </p>
        <Link href="/login" className="font-medium text-primary underline">
          Exit demo
        </Link>
      </aside>
      <DigiVoiceProvider storageKey="digivoice.public-demo.v1">
        <DigiVoiceApp />
      </DigiVoiceProvider>
    </>
  )
}
