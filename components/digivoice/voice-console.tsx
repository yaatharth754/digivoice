"use client"

import * as React from "react"
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Info,
  Loader2,
  Mic,
  Sparkles,
  Wand2,
  X,
} from "lucide-react"

interface Recognition {
  lang: string
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
import ParticleButton from "@/components/kokonutui/particle-button"
import { LabelChip } from "@/components/digivoice/ui"
import { describeIntent, detectLanguage, parseCommand } from "@/lib/digivoice/parser"
import { useDigiVoice } from "@/lib/digivoice/store"
import { cn } from "@/lib/utils"

const SAMPLE_COMMANDS = [
  "add 2 kg basmati rice",
  "do kilo chawal add karo",
  "aaj kitna becha?",
  "add 500 g paneer",
  "switch to Sunita",
  "mark Imran urgent",
  "generate invoice",
  "send invoice by email",
  "show pending orders",
  "top products this week",
]

const languageStyles: Record<string, string> = {
  English: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  Hindi: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  Hinglish: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300",
}

export function VoiceConsole({
  className,
  onClose,
}: {
  className?: string
  onClose?: () => void
}) {
  const {
    state,
    activeOrder,
    runCommand,
    lastOutcome,
    confirmation,
    confirmAction,
    clearConfirmation,
    notify,
  } = useDigiVoice()
  const [transcript, setTranscript] = React.useState("")
  const [listening, setListening] = React.useState(false)
  const recognitionRef = React.useRef<Recognition | null>(null)
  const original = React.useRef("")
  const [locale, setLocale] = React.useState("en-IN")
  const transcriptId = React.useId()
  const busy = listening
  const inputRef = React.useRef<HTMLInputElement>(null)

  const language = transcript.trim() ? detectLanguage(transcript) : "English"
  const parsed = React.useMemo(
    () =>
      parseCommand(transcript, {
        products: state.products,
        orders: state.orders,
        activeOrderId: state.activeOrderId,
      }),
    [transcript, state.products, state.orders, state.activeOrderId]
  )

  const submit = React.useCallback(
    (value?: string) => {
      const raw = (value ?? transcript).trim()
      if (!raw) {
        notify("Say or type a command first.", "info")
        inputRef.current?.focus()
        return
      }
      if (listening) return
      runCommand(raw, value ? raw : original.current || raw)
      original.current = ""

    },
    [notify, runCommand, transcript, listening]
  )

  React.useEffect(() => () => {
    const session = recognitionRef.current
    if (session) {
      session.onend = session.onerror = session.onresult = null
      session.abort()
    }
  }, [])

  const toggleMicrophone = () => {
    if (recognitionRef.current) { recognitionRef.current.stop(); return }
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Engine) {
      notify("Type here or use keyboard dictation. This browser has no speech recognizer.", "info")
      inputRef.current?.focus()
      return
    }
    const session = new Engine()
    session.lang = locale
    session.onresult = (event) => {
      const words = Array.from(event.results, result => result[0].transcript).join(" ").trim()
      original.current = words
      setTranscript(words)
      inputRef.current?.focus()
    }
    session.onerror = ({ error }) => notify(`Microphone: ${error}. You can type or dictate into the text field.`, "error")
    session.onend = () => { setListening(false); recognitionRef.current = null }
    try {
      session.start()
      recognitionRef.current = session
      setListening(true)
    } catch { notify("Could not start the microphone. Check browser permissions.", "error") }
  }

  const outcome = lastOutcome
  const pending = confirmation
  const recent = state.voiceLogs.slice(0, 4)

  return (
    <div className={cn("flex flex-col gap-3.5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/50" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            <h2 className="font-display text-[19px] tracking-tight">Voice console</h2>
          </div>
          <p className="mt-0.5 text-muted-foreground text-xs">
            Speak in English, Hindi or Hinglish.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-full border px-2.5 font-semibold text-[10px] uppercase tracking-[0.12em]",
              languageStyles[language]
            )}
          >
            {language}
          </span>
          {onClose ? (
            <button
              aria-label="Close voice console"
              className="flex size-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
              onClick={onClose}
              type="button"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="rounded-[24px] border border-border/70 bg-card/75 p-3 shadow-[0_1px_0_rgba(255,255,255,0.7)_inset]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" aria-pressed={listening} onClick={toggleMicrophone}
            className="flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm text-primary-foreground">
            <Mic className="size-4" />{listening ? "Stop listening" : "Start microphone"}
          </button>
          <select aria-label="Dictation language" value={locale} disabled={listening} onChange={e => setLocale(e.target.value)} className="rounded-md bg-card p-2 text-xs">
            <option value="en-IN">English (India)</option><option value="hi-IN">Hindi / Hinglish</option>
          </select>
        </div>

        <div className="relative mt-1">
          <label className="sr-only" htmlFor={transcriptId}>
            Editable transcript
          </label>
          <input
            className="h-11 w-full rounded-xl border border-border bg-background/80 pr-11 pl-3 text-sm outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/20"
            id={transcriptId}
            onChange={(event) => setTranscript(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault()
                submit()
              }
            }}
            placeholder="e.g. add do kilo chawal"
            ref={inputRef}
            value={transcript}
          />
          <button
            aria-label="Run command"
            className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg bg-primary text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
            disabled={busy || !transcript.trim()}
            onClick={() => submit()}
            type="button"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ArrowUpRight className="size-4" />
            )}
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            {listening ? (
              <>
                <span className="size-1.5 animate-pulse rounded-full bg-red-500" />
                Listening…
              </>
            ) : (
              <>
                <Mic className="size-3" />
                Review the transcript, then run
              </>
            )}
          </span>
          <span className="text-[10px] text-muted-foreground/80 tabular">
            {Math.round(parsed.confidence * 100)}% confidence
          </span>
        </div>
      </div>

      <div className="rounded-[20px] border border-border/70 bg-card/65 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
            Parsed command
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-[10px] text-primary-text">
            <Wand2 className="size-3" />
            {describeIntent(parsed.intent)}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {parsed.customerName ? <LabelChip>customer · {parsed.customerName}</LabelChip> : null}
          {parsed.productName ? <LabelChip>item · {parsed.productName}</LabelChip> : null}
          {parsed.quantity !== undefined ? (
            <LabelChip>
              qty · {parsed.quantity} {parsed.unit ?? ""}
            </LabelChip>
          ) : null}
          {parsed.unitPricePaise !== undefined ? (
            <LabelChip>price · ₹{(parsed.unitPricePaise / 100).toFixed(2)}</LabelChip>
          ) : null}
          {parsed.priority ? <LabelChip>priority · {parsed.priority}</LabelChip> : null}
          {parsed.email ? <LabelChip>email · {parsed.email}</LabelChip> : null}
          {parsed.dateRange ? <LabelChip>period · {parsed.dateRange}</LabelChip> : null}
          {activeOrder && !parsed.customerName ? (
            <LabelChip>cart · {activeOrder.customerName}</LabelChip>
          ) : null}
          {parsed.entities.product === undefined &&
          parsed.entities.quantity === undefined &&
          !parsed.customerName &&
          !parsed.priority ? (
            <span className="text-[11px] text-muted-foreground">No entities extracted yet.</span>
          ) : null}
        </div>
      </div>

      {pending ? (
        <div
          className={cn(
            "rounded-[20px] border p-3.5",
            pending.destructive
              ? "border-red-200 bg-red-50/80 dark:border-red-500/30 dark:bg-red-500/10"
              : "border-amber-200 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-500/10"
          )}
        >
          <div className="flex items-start gap-2">
            <CircleAlert
              className={cn(
                "mt-0.5 size-4 shrink-0",
                pending.destructive ? "text-red-600 dark:text-red-300" : "text-amber-600 dark:text-amber-300"
              )}
            />
            <div className="min-w-0">
              <p className="font-medium text-sm leading-snug">{pending.title}</p>
              <p className="mt-1 text-muted-foreground text-xs leading-relaxed">
                {pending.description}
              </p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <ParticleButton
              className="h-9 flex-1 rounded-full text-xs"
              onClick={() => confirmAction(true)}
              size="sm"
            >
              Confirm
            </ParticleButton>
            <button
              className="h-9 flex-1 rounded-full border border-border bg-card px-3 font-medium text-xs transition hover:bg-muted"
              onClick={() => confirmAction(false)}
              type="button"
            >
              Not now
            </button>
          </div>
        </div>
      ) : outcome ? (
        <div
          className={cn(
            "rounded-[20px] border p-3.5",
            outcome.ok
              ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10"
              : outcome.confirmation
                ? "border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10"
                : "border-border bg-muted/50"
          )}
        >
          <div className="flex items-start gap-2">
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                outcome.ok
                  ? "bg-emerald-600 text-white"
                  : outcome.confirmation
                    ? "bg-amber-500 text-white"
                    : "bg-muted-foreground/20 text-muted-foreground"
              )}
            >
              {outcome.ok ? (
                <Check className="size-3" />
              ) : outcome.confirmation ? (
                <Info className="size-3" />
              ) : (
                <CircleAlert className="size-3" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-relaxed whitespace-pre-line">
                {outcome.reply}
              </p>
              {outcome.detail ? (
                <p className="mt-1 text-[11px] text-muted-foreground">{outcome.detail}</p>
              ) : null}
              {outcome.suggestions?.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {outcome.suggestions.map((suggestion) => (
                    <button
                      className="rounded-full border border-border bg-card/80 px-2.5 py-1 text-left text-[10px] text-muted-foreground transition hover:border-ring hover:text-foreground"
                      key={suggestion}
                      onClick={() => {
                        setTranscript(suggestion)
                        submit(suggestion)
                      }}
                      type="button"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
            Try saying
          </span>
          <Sparkles className="size-3.5 text-saffron" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_COMMANDS.slice(0, 6).map((sample) => (
            <button
              className="rounded-full border border-border/80 bg-card/70 px-2.5 py-1 text-[11px] text-muted-foreground transition hover:border-ring hover:text-foreground"
              key={sample}
              onClick={() => {
                original.current = ""
                setTranscript(sample)
                inputRef.current?.focus()
              }}
              type="button"
            >
              {sample}
            </button>
          ))}
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
            Recent commands
          </span>
          <span className="text-[10px] text-muted-foreground tabular">
            {state.voiceLogs.length} logged
          </span>
        </div>
        <ol className="space-y-1.5">
          {recent.map((log) => (
            <li
              className="rounded-xl border border-border/60 bg-card/55 px-2.5 py-2"
              key={log.id}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-[11px]">{log.raw}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide",
                    log.status === "SUCCESS"
                      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                      : log.status === "CLARIFICATION"
                        ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                        : log.status === "AWAITING_CONFIRMATION"
                          ? "bg-sky-500/12 text-sky-700 dark:text-sky-300"
                          : "bg-red-500/12 text-red-700 dark:text-red-300"
                  )}
                >
                  {log.status === "AWAITING_CONFIRMATION"
                    ? "confirm"
                    : log.status === "CLARIFICATION"
                      ? "clarify"
                      : log.status.toLowerCase()}
                </span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[10px] text-muted-foreground">
                {log.result}
              </p>
            </li>
          ))}
        </ol>
      </div>

      {pending ? (
        <button
          className="sr-only"
          onClick={(event) => {
            event.preventDefault()
            clearConfirmation()
          }}
          type="button"
        >
          dismiss
        </button>
      ) : null}
    </div>
  )
}
