import {uploadRecording,type VoiceRequest} from "./transcription"
import type {
  AssistantResponse,
  EngineErrorKind,
  EngineHealth,
} from "@/lib/digi-ai/types"
import { EngineError } from "@/lib/digi-ai/types"
import type { AppState } from "@/lib/digivoice/types"

const DEFAULT_URL = "http://127.0.0.1:8765"
const SESSION_KEY = "digivoice.digi-ai.session"

export function engineUrl() {
  const raw = process.env.NEXT_PUBLIC_DIGI_ENGINE_URL?.trim() || DEFAULT_URL
  return raw.replace(/\/+$/, "")
}

function engineToken() {
  return process.env.NEXT_PUBLIC_DIGI_ENGINE_TOKEN?.trim() ?? ""
}

export function engineConfigured() {
  return Boolean(engineToken())
}

export function isLoopback(url: string) {
  try {
    const host = new URL(url).hostname
    return ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)
  } catch {
    return false
  }
}

let memorySession = ""

export function assistantSessionId() {
  if (typeof window === "undefined") return "server"
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY)
    if (existing) return existing
    const created =
      globalThis.crypto?.randomUUID?.() ??
      `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    window.sessionStorage.setItem(SESSION_KEY, created)
    return created
  } catch {
    memorySession ||= `session-${Date.now().toString(36)}`
    return memorySession
  }
}

function errorKind(
  status: number,
  message: string,
  fallback: EngineErrorKind
): EngineErrorKind {
  if (status === 401) return "pairing"
  if (status === 403) return "origin"
  if (status === 503 && /pairing|token/i.test(message)) return "pairing"
  return fallback
}

async function engineFetch(
  path: string,
  init: RequestInit,
  options: { kind: EngineErrorKind; timeoutMs: number; pairing?: boolean }
) {
  const base = engineUrl()
  const url = `${base}${path}`
  const headers = new Headers(init.headers)
  if (options.pairing !== false && engineToken()) {
    headers.set("X-Digi-Pairing", engineToken())
  }
  const loopback = isLoopback(base)
  const request = {
    ...init,
    headers,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(options.timeoutMs),
    ...(loopback ? { targetAddressSpace: "loopback" } : {}),
  } as RequestInit

  let response: Response
  try {
    response = await fetch(url, request)
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new EngineError(
        options.kind === "transcription" ? "transcription" : "model",
        "The local engine took too long to respond."
      )
    }
    const insecure =
      typeof window !== "undefined" && window.location.protocol === "https:"
    throw new EngineError(
      "offline",
      insecure && isLoopback(base)
        ? "Digi could not reach the local engine. Start it on this PC and allow Local Network Access when the browser asks."
        : "Digi could not reach the local engine on this PC. Run local-engine/start.ps1."
    )
  }

  if (options.kind === "transcription") return response
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; detail?: string }
      | null
    const message =
      data?.error?.message ??
      data?.detail ??
      `The local engine returned ${response.status}.`
    throw new EngineError(
      errorKind(response.status, message, options.kind),
      message
    )
  }
  return response
}

export async function getEngineHealth(): Promise<EngineHealth> {
  const response = await engineFetch(
    "/health",
    { method: "GET" },
    { kind: "offline", timeoutMs: 6000, pairing: false }
  )
  return (await response.json()) as EngineHealth
}

export interface TranscriptResult {
  text: string
  language: string
  language_probability: number
  duration: number
}

export function transcribeAudio(blob: Blob, request: VoiceRequest): Promise<TranscriptResult> {
  return uploadRecording(blob,request,(form,signal)=>engineFetch("/transcribe",
    {method:"POST",body:form, signal},{kind:"transcription",timeoutMs:120000}))
}

export async function assistantTurn(input: {
  transcript: string
  shopName?: string
  language?: "auto" | "en" | "hi" | "hinglish"
}): Promise<AssistantResponse> {
  const response = await engineFetch(
    "/assistant/turn",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript: input.transcript,
        session_id: assistantSessionId(),
        context: {
          language: input.language ?? "auto",
          shop_name: input.shopName,
        },
      }),
    },
    { kind: "model", timeoutMs: 240_000 }
  )
  return (await response.json()) as AssistantResponse
}

export async function assistantResult(input: {
  proposalId: string
  ok: boolean
  result?: Record<string, unknown>
  error?: string
}): Promise<AssistantResponse> {
  const response = await engineFetch(
    "/assistant/result",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: assistantSessionId(),
        proposal_id: input.proposalId,
        ok: input.ok,
        result: input.result ?? {},
        error: input.error,
      }),
    },
    { kind: "model", timeoutMs: 240_000 }
  )
  return (await response.json()) as AssistantResponse
}

export async function resetAssistant() {
  await engineFetch(
    "/assistant/reset",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: assistantSessionId() }),
    },
    { kind: "model", timeoutMs: 15_000 }
  )
}

export async function speak(
  text: string,
  voice: "auto" | "hi" | "en" = "auto"
): Promise<{ blob: Blob; voice: string }> {
  const response = await engineFetch(
    "/speak",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice }),
    },
    { kind: "tts", timeoutMs: 60_000 }
  )
  return {
    blob: await response.blob(),
    voice: response.headers.get("X-Digi-Voice") ?? voice,
  }
}

export interface OnlineVoiceStatus {
  /** Free server transcription (Groq Whisper) is configured. */
  stt: boolean
  /** Free server speech synthesis is available. */
  tts: boolean
}

let onlineVoiceRequest: Promise<OnlineVoiceStatus> | null = null

async function probeOnlineVoice(): Promise<OnlineVoiceStatus> {
  const check = async (path: string) => {
    try {
      const response = await fetch(path, { cache: "no-store" })
      if (!response.ok) return false
      const data = (await response.json().catch(() => null)) as
        | { configured?: unknown }
        | null
      return data?.configured === true
    } catch {
      return false
    }
  }
  const [stt, tts] = await Promise.all([
    check("/api/digi-ai/transcribe"),
    check("/api/digi-ai/speak"),
  ])
  return { stt, tts }
}

/** Ask the server once which online voice paths are configured. */
export function getOnlineVoiceStatus(): Promise<OnlineVoiceStatus> {
  onlineVoiceRequest ??= probeOnlineVoice().finally(()=>{onlineVoiceRequest=null})
  return onlineVoiceRequest
}

/** Transcribe a recording with the server's free Groq Whisper route. */
export function transcribeOnline(blob: Blob, request:VoiceRequest):Promise<TranscriptResult> {
  return uploadRecording(blob,request)
}

/** Speak through the server's free online voice. */
export async function speakOnline(
  text: string,
  voice: "auto" | "hi" | "en" = "auto"
): Promise<{ blob: Blob; voice: string }> {
  let response: Response
  try {
    response = await fetch("/api/digi-ai/speak", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice }),
      signal: AbortSignal.timeout(35_000),
    })
  } catch {
    throw new EngineError("tts", "The online voice could not be reached.")
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as
      | { error?: { message?: unknown } }
      | null
    throw new EngineError(
      "tts",
      typeof data?.error?.message === "string"
        ? data.error.message
        : "The online voice could not speak that."
    )
  }
  return {
    blob: await response.blob(),
    voice: response.headers.get("X-Digi-Voice") ?? voice,
  }
}

export interface RagStatus {
  configured: boolean
  model: string | null
}

let ragDisabled = false
let ragStatusRequest: Promise<RagStatus> | null = null

async function probeRagStatus(): Promise<RagStatus> {
  try {
    const response = await fetch("/api/digi-ai/ask", { cache: "no-store" })
    if (!response.ok) return { configured: false, model: null }
    const data = (await response.json().catch(() => null)) as
      | { configured?: unknown; model?: unknown }
      | null
    const configured = data?.configured === true
    if (!configured) ragDisabled = true
    return {
      configured,
      model: typeof data?.model === "string" ? data.model : null,
    }
  } catch {
    ragStatusRequest = null
    return { configured: false, model: null }
  }
}

/** Ask the server once whether the free grounded reader is configured. */
export function getRagStatus(): Promise<RagStatus> {
  if (ragDisabled) {
    return Promise.resolve({ configured: false, model: null })
  }
  ragStatusRequest ??= probeRagStatus()
  return ragStatusRequest
}

function compactSnapshot(state: AppState) {
  return {
    shop: state.shop,
    products: state.products,
    orders: state.orders.map((order) => ({
      id: order.id,
      code: order.code,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerEmail: order.customerEmail,
      status: order.status,
      priority: order.priority,
      items: order.items,
      subtotalPaise: order.subtotalPaise,
      discountPaise: order.discountPaise,
      taxPaise: order.taxPaise,
      totalPaise: order.totalPaise,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      finalizedAt: order.finalizedAt,
      invoiceId: order.invoiceId,
    })),
    invoices: state.invoices.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      orderId: invoice.orderId,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      customerEmail: invoice.customerEmail,
      items: invoice.items,
      subtotalPaise: invoice.subtotalPaise,
      discountPaise: invoice.discountPaise,
      taxPaise: invoice.taxPaise,
      totalPaise: invoice.totalPaise,
      taxLabel: invoice.taxLabel,
      taxPercent: invoice.taxPercent,
      createdAt: invoice.createdAt,
      emailStatus: invoice.emailStatus,
      pdfUrl: invoice.pdfUrl,
    })),
    payments: state.payments,
    tasks: state.tasks,
  }
}

/**
 * Grounded free-form answer from the shop records. The route retrieves the
 * matching records and asks Groq with a strict, read-only prompt. A null result
 * means "not available" so the caller can fall through to the optional
 * on-device model without showing a quota or configuration error.
 */
export async function ragTurn(input: {
  transcript: string
  state: AppState
  shared: boolean
}): Promise<AssistantResponse | null> {
  if (ragDisabled) return null
  try {
    const response = await fetch("/api/digi-ai/ask", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript: input.transcript,
        shared: input.shared,
        ...(input.shared ? {} : { snapshot: compactSnapshot(input.state) }),
      }),
      signal: AbortSignal.timeout(30_000),
    })
    const data = (await response.json().catch(() => null)) as
      | (Partial<AssistantResponse> & { detail?: string | null })
      | null
    if (!data) return null
    if (!response.ok) {
      if (data.detail === "rag_unconfigured") ragDisabled = true
      return null
    }
    if (data.type !== "message" || typeof data.message !== "string") return null
    const message = data.message.trim()
    if (!message) return null
    return {
      type: "message",
      message,
      model: typeof data.model === "string" ? data.model : undefined,
      detail: typeof data.detail === "string" ? data.detail : null,
      sources: Array.isArray(data.sources)
        ? data.sources.filter((source): source is string => typeof source === "string")
        : undefined,
    }
  } catch {
    return null
  }
}

/** Execute one validated tool through the authenticated Next.js API. */
export async function runTool(input: {
  tool: string
  arguments: Record<string, unknown>
  confirmed?: boolean
  expectedRevision?: number
}) {
  const response = await fetch("/api/digi-ai/action", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
  if (response.status === 401 || response.status === 403) {
    return { ok: false, tool: input.tool, code: "unauthorized", error: "Sign in to update this shop." } as const
  }
  if (response.status >= 500) {
    return { ok: false, tool: input.tool, code: "storage", error: "The shop records are unavailable." } as const
  }
  const data = await response.json().catch(() => null)
  if (!data) {
    throw new EngineError("model", "The shop tool could not be completed.")
  }
  return data as import("@/lib/digi-ai/types").ActionResponse
}
