import type { AppState } from "@/lib/digivoice/types"
import type { DeliveryRecord } from "@/lib/digivoice/tracking"
import type { ToolName } from "@/lib/digi-ai/tool-schemas"

/** Shared contract between the browser, the Next.js tool API and the local engine. */

export type Period = "today" | "yesterday" | "week" | "month" | "all"

export interface ToolProposal {
  id: string
  name: string
  arguments: Record<string, unknown>
}

export interface AssistantResponse {
  type: "message" | "tool_call" | "error"
  message: string
  proposal?: ToolProposal | null
  model?: string
  detail?: string | null
  /** Record titles the server-side reader used, when available. */
  sources?: string[]
}

export interface EngineHealth {
  ok: boolean
  version: string
  transport: "http" | "https"
  model: string
  fallback_model: string
  ollama: {
    reachable: boolean
    model_available: boolean
    fallback_available: boolean
    active_model: string
  }
  whisper: { available: boolean; model: string }
  piper: { available: boolean; engine?: string; voices: Record<string, boolean>; browser_fallback: boolean }
  pairing_configured: boolean
}

export interface EngineFailure {
  error: { code: string; message: string }
}

export interface ActionSuccess {
  ok: true
  tool: ToolName
  result: Record<string, unknown>
  revision: number
  snapshot?: AppState
}

export interface ActionFailure {
  ok: false
  tool: string
  error: string
  code?: "revision_conflict" | "confirmation_required" | "not_found" | "ambiguous"
  revision?: number
  snapshot?: AppState
}

export type ActionResponse = ActionSuccess | ActionFailure

export type EngineErrorKind =
  | "offline"
  | "pairing"
  | "origin"
  | "transcription"
  | "tts"
  | "model"
  | "unknown"

export class EngineError extends Error {
  kind: EngineErrorKind

  constructor(kind: EngineErrorKind, message: string) {
    super(message)
    this.name = "EngineError"
    this.kind = kind
  }
}

/** The delivery record as returned by /api/tracking and the tool API. */
export type { DeliveryRecord }
