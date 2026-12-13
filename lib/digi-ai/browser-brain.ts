import {lowStock,available} from "@/lib/digivoice/transactions"
import type { AppState } from "@/lib/digivoice/types"
import {
  customerBalances,
  dayKey,
  formatINR,
  pendingOrders,
  revenueInPeriod,
} from "@/lib/digivoice/billing"
import {
  isToolName,
  parseToolArguments,
  type ToolName,
} from "@/lib/digi-ai/tool-schemas"
import { resolveBrowserWrite } from "@/lib/digi-ai/browser-writes"
import { resolveBrowserRead } from "@/lib/digi-ai/browser-reads"
import { detectLanguage } from "@/lib/digivoice/parser"
import { OFF_TOPIC, offTopicMessage } from "@/lib/digi-ai/off-topic"
import type { AssistantResponse, ToolProposal } from "@/lib/digi-ai/types"

/**
 * Optional assistant brain that runs Qwen inside the visitor's browser with
 * WebGPU, so the public demo needs no model server. The local engine stays the
 * preferred path when it is reachable.
 */

export const BROWSER_MODEL = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC"
const SMALLER_MODEL = "Qwen2.5-0.5B-Instruct-q4f32_1-MLC"
const MAX_HISTORY = 4
const RESPONSE_TIMEOUT_MS = 90_000

/** Messages that ask for a shop write rather than a read. */
const WRITE_REQUEST =
  /\b(?:badha|badhao|ghata|ghatao|kam\s+kar|update|set|add|jod|record|save|bana|banao|bhej|bhejo|mark|deliver|dispatch|remove|increase|decrease|create|generate|send|delete|cancel|rename|undo|redo|hold|resume|clear|discount|chhoot|hatao|nikalo|radd|wapas|kharcha|waste|damaged?|expired|activate|deactivate)\b/i

export interface BrowserProgress {
  progress: number
  text: string
}

type Message = { role: "system" | "user" | "assistant"; content: string }
type ChatEngine = {
  interruptGenerate?: () => Promise<void> | void
  chat: {
    completions: {
      create: (request: Record<string, unknown>) => Promise<{
        choices?: Array<{ message?: { content?: string } }>
      }>
    }
  }
}

let engine: ChatEngine | null = null
let loading: Promise<ChatEngine> | null = null
let loadError = ""
let progress: BrowserProgress = { progress: 0, text: "" }
let progressListener: ((next: BrowserProgress) => void) | null = null
const history: Array<{ role: "user" | "assistant"; content: string }> = []

/** Clear a failed load so the banner's Retry button can try again. */
export function retryBrowserBrain() {
  loadError = ""
  loading = null
  progress = { progress: 0, text: "" }
}

export function browserBrainSupported() {
  if (typeof navigator === "undefined") return false
  const nav = navigator as Navigator & { gpu?: unknown }
  return Boolean(nav.gpu)
}

export function browserBrainReady() {
  return engine !== null
}

export function browserBrainProgress() {
  return progress
}

export function browserBrainError() {
  return loadError
}

export function setBrowserProgressListener(
  listener: ((next: BrowserProgress) => void) | null
) {
  progressListener = listener
  if (listener) listener(progress)
}

function report(next: BrowserProgress) {
  progress = next
  progressListener?.(next)
}

export async function loadBrowserBrain(): Promise<ChatEngine> {
  if (engine) return engine
  if (loadError) {
    // A previous attempt failed hard (no WebGPU or out of memory). Retrying
    // only helps after a reload, so fail fast instead of hammering the GPU.
    throw new Error(loadError)
  }
  if (!loading) {
    loading = (async () => {
      if (!browserBrainSupported()) {
        throw new Error(
          "This browser has no WebGPU. Try direct commands like 'Hey Digi, add 2 kg rice', or use a Chromium browser with WebGPU."
        )
      }
      const { CreateMLCEngine } = await import("@mlc-ai/web-llm")
      const attempt = async (model: string) =>
        (await CreateMLCEngine(model, {
          initProgressCallback: (init: { progress: number; text: string }) =>
            report({
              progress: Math.max(0, Math.min(1, init.progress)),
              text: init.text,
            }),
        })) as unknown as ChatEngine
      try {
        const created = await attempt(BROWSER_MODEL)
        engine = created
        return created
      } catch (error) {
        // Some GPUs and Safari lack shader-f16; the smaller model is the
        // safety net before giving up entirely.
        const fallback = await attempt(SMALLER_MODEL)
        engine = fallback
        void error
        return fallback
      }
    })()
  }
  try {
    return await loading
  } catch (error) {
    loadError =
      error instanceof Error
        ? error.message
        : "The on-device model could not start."
    loading = null
    throw new Error(loadError)
  }
}

export function resetBrowserBrain() {
  history.length = 0
}

export function browserBrainTools(): ToolName[] {
  return [
    "update_inventory",
    "add_priority_item",
    "generate_bill",
    "create_delivery",
    "update_delivery_status",
    "record_customer_payment",
  ]
}

function money(paise: number) {
  return formatINR(paise)
}

/** Compact, read-only snapshot the small model can ground its answers in. */
export function buildShopContext(state: AppState, shared: boolean) {
  const today = dayKey(new Date())
  const revenue = revenueInPeriod(state.orders, "today")
  const open = pendingOrders(state.orders)
  const low = state.products
    .filter((product) => lowStock(product))
    .slice(0, 6)
  const balances = customerBalances(state.invoices, state.payments)
    .filter((balance) => balance.outstandingPaise > 0)
    .slice(0, 4)
  const orders = [...state.orders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5)
  const tasks = state.tasks.filter((task) => !task.done).slice(0, 4)
  const invoices = [...state.invoices]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 2)

  const lines = [
    `SHOP: ${state.shop.name}${shared ? " (signed-in workspace)" : " (public demo, changes stay in this browser)"}`,
    `TODAY: ${today}. GST ${state.shop.taxPercent}%. Today's revenue: ${money(revenue)}. Open orders: ${open.length}.`,
    "",
    "STOCK (name | stock | price):",
    ...state.products
      .filter((product) => product.active)
      .slice(0, 16)
      .map(
        (product) =>
          `- ${product.name} | ${available(product)} ${product.stockUnit} | ${money(product.pricePaise)}/${product.unit}`
      ),
    "",
    "LOW STOCK:",
    ...(low.length
      ? low.map(
          (product) =>
            `- ${product.name}: ${available(product)} ${product.stockUnit} left`
        )
      : ["- none"]),
    "",
    "RECENT ORDERS (code | customer | status | priority | total):",
    ...orders.map(
      (order) =>
        `- ${order.code} | ${order.customerName} | ${order.status} | ${order.priority} | ${money(order.totalPaise)}`
    ),
    "",
    "MONEY DUE (customer | outstanding):",
    ...(balances.length
      ? balances.map(
          (balance) => `- ${balance.name} | ${money(balance.outstandingPaise)}`
        )
      : ["- none"]),
    "",
    "RECENT INVOICES (number | customer | total):",
    ...invoices.map(
      (invoice) =>
        `- ${invoice.number} | ${invoice.customerName} | ${money(invoice.totalPaise)}`
    ),
    "",
    "OPEN TASKS:",
    ...(tasks.length
      ? tasks.map((task) => `- [${task.priority}] ${task.title}`)
      : ["- none"]),
  ]
  return lines.join("\n")
}

function systemPrompt(context: string, shared: boolean) {
  const unavailable = shared
    ? ""
    : "\nDelivery tracking (create_delivery, update_delivery_status) needs a signed-in workspace, so do not call those tools in the public demo."
  return `You are Digi, the voice assistant inside DigiVoice, a kirana shop app in India.
Answer in the language the user used (English, Hindi or Hinglish). Keep replies to one or two short sentences (under 30 words). Use ₹ for money.
Be direct: no preamble, no repeating the question, no lists unless asked.

Use ONLY the DATA block for facts. Never invent products, customers, amounts, dates or order numbers. If the data does not contain something, say you do not have it.
Do not call read tools; every read-only fact you need is already in DATA.

Reply with raw JSON only, no markdown fences:
- For a question: {"reply":"..."}
- For a change the user explicitly asked for: {"tool":"<tool_name>","arguments":{...},"say":"one short line asking to confirm"}
Never say an action is finished; the app asks the owner to confirm first.${unavailable}

EXAMPLES (follow exactly):
User: aaj ki sale kitni hai?
{"reply":"Aaj ki sale ₹1,750.35 hai."}
User: Amul Curd ka stock 5 packets badha do
{"tool":"update_inventory","arguments":{"product":"Amul Curd","quantity":5,"mode":"add"},"say":"Amul Curd ka stock 5 packets badha doon?"}
User: Meena ne 500 cash diya
{"tool":"record_customer_payment","arguments":{"customer":"Meena","amount_rupees":500,"method":"cash"},"say":"Meena ka ₹500 cash payment record karoon?"}

WRITE TOOLS:
- update_inventory {product, quantity, mode: "set"|"add"|"remove"}
- add_priority_item {title, priority: "LOW"|"NORMAL"|"HIGH"|"URGENT", due_label?}
- generate_bill {order?}
- create_delivery {order}
- update_delivery_status {tracking, to: "Processing"|"Dispatched"|"Out for delivery"|"Delivered"|"Cancelled"|"Failed"}
- record_customer_payment {customer, phone?, amount_rupees, method: "cash"|"upi"|"card"|"other", note?}

DATA:
${context}`
}

function firstJsonObject(text: string) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const source = fenced?.[1] ?? text
  const start = source.indexOf("{")
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === "{") depth += 1
    else if (char === "}") {
      depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
  }
  return null
}

function cleanText(text: string) {
  return text
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .replace(/^\s*(?:Digi(?:\s+AI)?|Assistant)\s*:\s*/i, "")
    .trim()
}

function remember(user: string, assistant: string) {
  history.push(
    { role: "user", content: user },
    { role: "assistant", content: assistant }
  )
  while (history.length > MAX_HISTORY) history.shift()
}

function proposalFor(name: ToolName, args: unknown): ToolProposal | null {
  const parsed = parseToolArguments(name, args ?? {})
  if (!parsed.ok) return null
  return {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `browser-${Date.now().toString(36)}`,
    name,
    arguments: parsed.data as Record<string, unknown>,
  }
}

export function parseBrowserReply(raw: string): AssistantResponse {
  const text = cleanText(raw)
  const json = firstJsonObject(text)
  if (json) {
    try {
      const parsed = JSON.parse(json) as {
        reply?: unknown
        tool?: unknown
        arguments?: unknown
        say?: unknown
      }
      if (typeof parsed.reply === "string" && parsed.reply.trim()) {
        return { type: "message", message: cleanText(parsed.reply) }
      }
      if (parsed.tool !== undefined) {
        if (!isToolName(parsed.tool)) {
          return {
            type: "message",
            message:
              "That action is not one of the approved shop tools, so I did not run it.",
          }
        }
        const proposal = proposalFor(parsed.tool, parsed.arguments)
        if (!proposal) {
          return {
            type: "message",
            message:
              "I understood the action but some details were missing. Please say it again with the product or customer name and amount.",
          }
        }
        return {
          type: "tool_call",
          message:
            typeof parsed.say === "string" && parsed.say.trim()
              ? cleanText(parsed.say)
              : "Please confirm this action before I change the shop.",
          proposal,
        }
      }
      return {
        type: "message",
        message:
          "I could not format that answer. Please ask again in a few words.",
      }
    } catch {
      // Fall through to the plain-text reply below.
    }
  }
  return {
    type: "message",
    message: text || "I could not answer that. Try asking about sales or stock.",
  }
}

async function complete(
  llm: ChatEngine,
  messages: Message[],
  maxTokens: number
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Reject before interrupting: canceling the WebGPU generation can block
      // this callback, and the race must settle even if it does.
      reject(
        new Error(
          "The on-device model took too long. Try a shorter question or a direct command like 'Hey Digi, add 2 kg rice'."
        )
      )
      setTimeout(() => {
        try {
          void llm.interruptGenerate?.()
        } catch {
          // The engine is already gone; nothing left to interrupt.
        }
      }, 0)
    }, RESPONSE_TIMEOUT_MS)
  })
  try {
    const response = await Promise.race([
      llm.chat.completions.create({
        messages,
        temperature: 0.2,
        max_tokens: maxTokens,
      }),
      timeout,
    ])
    return response.choices?.[0]?.message?.content?.trim() ?? ""
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** A small model sometimes narrates a completed change without proposing a
 *  tool. Never show that as fact: only the confirmation card can apply a write. */
export function guardBrowserReply(
  transcript: string,
  reply: AssistantResponse
): AssistantResponse {
  if (
    reply.type === "message" &&
    WRITE_REQUEST.test(transcript) &&
    !reply.message.trim().endsWith("?")
  ) {
    return {
      type: "message",
      message:
        "I have not changed anything yet. Say it again with the product or customer and the exact amount.",
    }
  }
  return reply
}

/**
 * The honest reply when neither the server reader nor the on-device model is
 * available. It says why free-form answers are missing instead of repeating
 * the same capability list for every unrelated question.
 */
export function setupMessage(transcript: string) {
  const english = detectLanguage(transcript) === "English"
  if (OFF_TOPIC.test(transcript)) return offTopicMessage(english)
  return english
    ? "Free-form answers are not enabled on this server. I can still answer sales, stock, dues, pending orders and bills from your records. Add a free Groq key on the server or load the on-device model for anything else."
    : "Is server par free-form answers enabled nahi hain. Sale, stock, udhaar, pending orders aur bills main records se bata sakta hoon. Baaki sawaalon ke liye server par free Groq key add karein ya on-device model load karein."
}

function capabilitiesMessage(english: boolean, transcript = "") {
  if (OFF_TOPIC.test(transcript)) return offTopicMessage(english)
  return english
    ? "I can answer questions about sales, profit, stock, dues, pending orders and bills, and I can prepare cart, stock, payment and bill changes for your confirmation. Try 'Hey Digi, add 2 kg rice' or ask about your shop."
    : "Main sale, profit, stock, udhaar, pending orders aur bills ke sawaal answer kar sakta hoon, aur cart, stock, payment ya bill changes bhi kar sakta hoon. Jaise 'Hey Digi, add 2 kg rice' ya aaj ki sale poochhiye."
}

/** The 0.5B model sometimes just repeats the prompt. Treat that as no answer. */
function echoesQuestion(reply: string, transcript: string) {
  const clean = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  const a = clean(reply)
  const b = clean(transcript)
  return !a || a === b || (a.length < 24 && b.includes(a))
}

/**
 * Resolve the common deterministic writes and reads without loading a model.
 * The Assistant panel calls this before the server-side reader so routine
 * questions stay instant and never spend the database or Groq quota.
 */
export function resolveBrowserLocal(
  transcript: string,
  state: AppState
): AssistantResponse | null {
  const write = resolveBrowserWrite(transcript, state)
  if (write) return { ...write, model: BROWSER_MODEL }
  const read = resolveBrowserRead(transcript, state)
  if (read) {
    return { type: "message", message: read.message, model: BROWSER_MODEL }
  }
  return null
}

export async function browserTurn(input: {
  transcript: string
  state: AppState
  shared: boolean
}): Promise<AssistantResponse> {
  // Resolve common writes and reads without loading the model: faster, and it
  // works even before the 400 MB download finishes.
  const local = resolveBrowserLocal(input.transcript, input.state)
  if (local) {
    remember(input.transcript, local.message)
    return local
  }
  // Never start a 400 MB download or a long GPU turn on the user's question.
  // The model is opt-in through the "Load on-device AI" button; until then an
  // honest, instant answer is better than a frozen panel.
  if (!browserBrainReady()) {
    const message = capabilitiesMessage(
      detectLanguage(input.transcript) === "English",
      input.transcript
    )
    remember(input.transcript, message)
    return { type: "message", message, model: BROWSER_MODEL }
  }
  const llm = await loadBrowserBrain()
  const context = buildShopContext(input.state, input.shared)
  const messages: Message[] = [
    { role: "system", content: systemPrompt(context, input.shared) },
    ...history.slice(-MAX_HISTORY),
    { role: "user", content: input.transcript },
  ]
  const raw = await complete(llm, messages, 80)
  let reply = guardBrowserReply(input.transcript, parseBrowserReply(raw))
  if (
    reply.type === "message" &&
    echoesQuestion(reply.message, input.transcript)
  ) {
    reply = {
      type: "message",
      message: capabilitiesMessage(
        detectLanguage(input.transcript) === "English",
        input.transcript
      ),
    }
  }
  remember(
    input.transcript,
    reply.type === "message"
      ? reply.message
      : reply.message || "Proposed a shop action."
  )
  return { ...reply, model: BROWSER_MODEL }
}
