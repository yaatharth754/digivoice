"use client"
import * as React from "react"
import { Mic } from "lucide-react"
import AIVoice from "@/components/kokonutui/ai-voice"
import {
  captureCommand,
  recognizeRecording,
  speechProvider,
} from "@/lib/digi-ai/recording"
import { confirmationWord } from "@/lib/digi-ai/voice-routing"
import {
  getOnlineVoiceStatus,
  engineConfigured,
  getEngineHealth,
} from "@/lib/digi-ai/client"

export function VoiceApproval({
  decide,
}: {
  decide: (approved: boolean) => void
}) {
  const [status, setStatus] = React.useState("")
  const controller = React.useRef<AbortController | null>(null)
  const stop = React.useRef<(() => void) | null>(null)
  const [listening, setListening] = React.useState(false)
  React.useEffect(() => {
    function hide() {
      if (document.hidden) controller.current?.abort()
    }
    document.addEventListener("visibilitychange", hide)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      controller.current?.abort()
    }
  }, [])
  async function listen() {
    if (controller.current) {
      stop.current?.()
      return
    }
    const session = new AbortController()
    controller.current = session
    setStatus("Opening microphone…")
    try {
      const [online, engine] = await Promise.all([
        getOnlineVoiceStatus(),
        engineConfigured() ? getEngineHealth().catch(() => null) : null,
      ])
      session.signal.throwIfAborted()
      const provider = speechProvider(
        Boolean(engine?.ok && engine.whisper?.available),
        online.stt,
        true
      )
      if (provider === "browser")
        throw Error("Audio recording is unavailable in this browser.")
      const capture = await captureCommand(session.signal, (finish) => {
        stop.current = finish
        setListening(true)
        setStatus("Say confirm or cancel, then stop recording.")
      })
      setListening(false)
      setStatus("Checking your reply…")
      const text = await recognizeRecording(
        capture,
        provider,
        session.signal,
        setStatus
      )
      session.signal.throwIfAborted()
      const answer = confirmationWord(text)
      if (answer === undefined) setStatus("Please say just confirm or cancel.")
      else decide(answer)
    } catch (error) {
      setStatus(
        session.signal.aborted
          ? ""
          : error instanceof Error
            ? error.message
            : "Please try again."
      )
    } finally {
      controller.current = null
      stop.current = null
      setListening(false)
    }
  }
  return (
    <div className="mt-3 text-xs">
      {listening ? (
        <AIVoice
          className="py-2"
          demo={false}
          listening
          onStop={() => void listen()}
        />
      ) : (
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md border px-3 py-2"
          onClick={() => void listen()}
        >
          <Mic className="size-4" />
          Respond by voice
        </button>
      )}
      <p role="status">{status}</p>
    </div>
  )
}
