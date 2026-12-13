import type { AppState } from "@/lib/digivoice/types"
import { convertQuantity } from "@/lib/digivoice/billing"
import {
  detectLanguage,
  extractQuantity,
  findProduct,
} from "@/lib/digivoice/parser"
import { parseToolArguments, type ToolName } from "@/lib/digi-ai/tool-schemas"
import type { AssistantResponse, ToolProposal } from "@/lib/digi-ai/types"
import { stripWakePhrase } from "@/lib/digi-ai/wake"

/**
 * Deterministic first pass for common shop writes in browser mode. A 0.5B
 * model is unreliable at emitting tool calls, so the writes visitors use most
 * (stock, payments, bills, tasks) are resolved from the transcript itself and
 * still go through the normal confirmation card.
 */

function makeProposal(
  name: ToolName,
  args: Record<string, unknown>
): ToolProposal | null {
  const parsed = parseToolArguments(name, args)
  if (!parsed.ok) return null
  return {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `browser-${Date.now().toString(36)}`,
    name,
    arguments: parsed.data as Record<string, unknown>,
  }
}

function lower(text: string) {
  return text.toLowerCase().replace(/[’']/g, "")
}

function customerNames(state: AppState) {
  const names = new Map<string, string>()
  for (const invoice of state.invoices) {
    if (invoice.customerName) names.set(lower(invoice.customerName), invoice.customerName)
  }
  for (const payment of state.payments) {
    if (payment.customerName) names.set(lower(payment.customerName), payment.customerName)
  }
  for (const order of state.orders) {
    if (order.customerName) names.set(lower(order.customerName), order.customerName)
  }
  return [...names.entries()].map(([key, name]) => ({ key, name }))
}

/**
 * Every distinct customer a transcript could mean. A full-name hit wins
 * outright; a first-name hit returns all matches so the caller can ask which
 * one instead of guessing.
 */
export function customerMatches(text: string, state: AppState) {
  const padded = ` ${lower(text).replace(/[^a-z0-9\u0900-\u097F]+/g, " ")} `
  const exact = new Set<string>()
  const partial = new Set<string>()
  for (const { key, name } of customerNames(state)) {
    if (padded.includes(` ${key} `)) {
      exact.add(name)
      continue
    }
    const first = key.split(" ")[0]
    if (first.length >= 3 && padded.includes(` ${first} `)) partial.add(name)
  }
  return [...(exact.size ? exact : partial)]
}

export function findCustomer(text: string, state: AppState) {
  const padded = ` ${lower(text).replace(/[^a-z0-9\u0900-\u097F]+/g, " ")} `
  let best: { name: string; length: number } | null = null
  for (const { key, name } of customerNames(state)) {
    const first = key.split(" ")[0]
    const hit = padded.includes(` ${key} `)
      ? key
      : first.length >= 3 && padded.includes(` ${first} `)
        ? first
        : ""
    if (hit && (!best || hit.length > best.length)) {
      best = { name, length: hit.length }
    }
  }
  return best?.name
}

function amountIn(text: string) {
  const normalized = text.replace(/[०-९]/g, (d) =>
    String(d.charCodeAt(0) - 0x966)
  )
  const patterns = [
    /(?:₹|rs\.?|rupees?|rupaye?|रुपये?)\s*(\d+(?:\.\d{1,2})?)/i,
    /(\d+(?:\.\d{1,2})?)\s*(?:₹|rs\.?|rupees?|rupaye?|रुपये?|cash|upi|card|online)/i,
    /\b(\d{1,6}(?:\.\d{1,2})?)\b/,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(normalized)
    if (!match?.[1]) continue
    const value = Number(match[1])
    if (Number.isFinite(value) && value > 0) return value
  }
  return undefined
}

function paymentMethod(text: string) {
  if (/\b(?:upi|online|gpay|phonepe|paytm)\b|यूपीआई/i.test(text)) return "upi"
  if (/\b(?:card|swipe)\b|कार्ड/i.test(text)) return "card"
  if (/\bcash\b|नकद/i.test(text)) return "cash"
  return undefined
}

function unitLabel(quantity: number, unit: string) {
  if (quantity === 1) return `${quantity} ${unit}`
  if (["packet", "box", "bundle", "piece"].includes(unit)) {
    return `${quantity} ${unit}s`
  }
  return `${quantity} ${unit}`
}

export function resolveBrowserWrite(
  transcript: string,
  state: AppState
): AssistantResponse | null {
  const text = stripWakePhrase(transcript)
  if (!text) return null
  const question = /\b(?:kitna|kitne|kitni|kya|kaise|kaun|kab|how many|how much|what|which|when|where)\b/i.test(
    text
  )
  const imperative = /\b(?:do|dena|karo|kar do|kardo|please|badhao|ghatao|rakho|banao|bana do|bhejo|bhej do|set|add|update|record|mark|generate|create|remind)\b/i.test(
    text
  )
  if (question && !imperative) return null
  const english = detectLanguage(text) === "English"

  // Payments: "Meena ne 500 cash diya", "record ₹500 upi from Anil".
  if (
    /\b(?:payment|pay|paid|diya|diyaa|di|jama|received|mila|mile|cash|upi|card|online)\b/i.test(
      text
    )
  ) {
    const matchedCustomers = customerMatches(text, state)
    const customer = matchedCustomers.length === 1 ? matchedCustomers[0] : undefined
    const amount = amountIn(text)
    const method = paymentMethod(text)
    if (customer && amount !== undefined && method) {
      const proposal = makeProposal("record_customer_payment", {
        customer,
        amount_rupees: amount,
        method,
      })
      if (proposal) {
        return {
          type: "tool_call",
          message: english
            ? `Record ${customer}'s ₹${amount} ${method} payment?`
            : `${customer} ka ₹${amount} ${method} payment record karoon?`,
          proposal,
        }
      }
    }
  }

  // Inventory: "Amul Curd ka stock 5 packets badha do".
  if (
    /\b(?:stock|inventory|maal)\b/i.test(text) &&
    /\b(?:badha|badhao|bada|increase|add|jod|kam|ghata|ghatao|reduce|decrease|remove|nikal|hata|set|rakh|update|karo|kar do)\b/i.test(
      text
    )
  ) {
    const match = findProduct(text, state.products)
    const parsedQty = extractQuantity(text)
    const quantity = parsedQty.quantity
    const mode = /\b(?:kam|ghata|ghatao|reduce|decrease|nikal|hata|remove)\b/i.test(
      text
    )
      ? "remove"
      : /\b(?:set|rakh|exact|fix)\b/i.test(text)
        ? "set"
        : "add"
    if (
      match.product &&
      quantity !== undefined &&
      (mode === "set" ? quantity >= 0 : quantity > 0)
    ) {
      const converted = convertQuantity(
        quantity,
        parsedQty.unit ?? match.product.stockUnit,
        match.product.stockUnit
      )
      if (converted === undefined) return null
      const proposal = makeProposal("update_inventory", {
        product: match.product.name,
        quantity: converted,
        mode,
      })
      if (proposal) {
        const unit = match.product.stockUnit
        const quantityLabel = unitLabel(converted, unit)
        return {
          type: "tool_call",
          message: english
            ? mode === "remove"
              ? `Remove ${quantityLabel} from ${match.product.name} stock?`
              : mode === "set"
                ? `Set ${match.product.name} stock to ${quantityLabel}?`
                : `Add ${quantityLabel} to ${match.product.name} stock?`
            : mode === "remove"
              ? `${match.product.name} ka stock ${quantityLabel} kam karoon?`
              : mode === "set"
                ? `${match.product.name} ka stock ${quantityLabel} set karoon?`
                : `${match.product.name} ka stock ${quantityLabel} badha doon?`,
          proposal,
        }
      }
    }
  }

  // Bills: "ORD-1001 ka bill banao".
  if (
    /\b(?:bill|invoice)\b/i.test(text) &&
    /\b(?:banao|bana|generate|create|make|nikalo|bhej|issue)\b/i.test(text)
  ) {
    const code = /\b[a-z]{2,5}-?\d{2,6}\b/i.exec(text)?.[0]?.toUpperCase()
    const order = state.orders.find(
      (entry) =>
        (code && entry.code.toUpperCase() === code) ||
        (code && entry.id.toUpperCase() === code)
    )
    const customer = order ? undefined : findCustomer(text, state)
    const target =
      order ??
      state.orders.find(
        (entry) =>
          customer &&
          lower(entry.customerName) === lower(customer) &&
          entry.status !== "FINALIZED" &&
          entry.status !== "CANCELLED"
      )
    if (target) {
      const proposal = makeProposal("generate_bill", { order: target.code })
      if (proposal) {
        return {
          type: "tool_call",
          message: english
            ? `Generate the bill for ${target.code}?`
            : `${target.code} ka bill banao?`,
          proposal,
        }
      }
    }
  }

  // Tasks: "remind me to call Meena", "add a task: order milk".
  if (
    /\b(?:task|kaam|todo|remind|yaad|priority\s+list)\b/i.test(text) &&
    /\b(?:add|banao|bana|dal|daal|lagao|create|set|jod|remind)\b/i.test(text)
  ) {
    const title = text
      .replace(
        /^.*?\b(?:remind(?:er)?\s+(?:me\s+)?(?:to\s+)?|add\s+(?:a\s+)?task\s*:?|task\s+(?:add|banao|create)\s*:?|naya\s+kaam\s*:?|new\s+task\s*:?)/i,
        ""
      )
      .replace(/[.?!]+$/, "")
      .trim()
    if (title.length >= 3) {
      const priority = /\b(?:urgent|jaldi|abhi)\b/i.test(text)
        ? "URGENT"
        : /\b(?:high|important|zaroori)\b/i.test(text)
          ? "HIGH"
          : "NORMAL"
      const proposal = makeProposal("add_priority_item", { title, priority })
      if (proposal) {
        return {
          type: "tool_call",
          message: english
            ? `Add "${title}" to the priority list?`
            : `"${title}" ko priority list mein add karoon?`,
          proposal,
        }
      }
    }
  }

  return null
}
