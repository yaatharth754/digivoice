import type { ButlerLanguage } from "./butler-responses"
import type { ButlerRequest } from "./butler-knowledge"

export const BUTLER_CONTEXT_TTL_MS = 5 * 60_000

export interface ButlerContext {
  at: number
  language: ButlerLanguage
  cartId?: string
  productId?: string
  cartProductId?: string
  customerKey?: string
  invoiceId?: string
  report?: ButlerRequest
  pending?: ButlerRequest
  lastAdd?: { cartId: string; command: string }
}

export function currentButlerContext(
  context?: ButlerContext,
  now = Date.now()
): ButlerContext {
  return context &&
    now >= context.at &&
    now - context.at < BUTLER_CONTEXT_TTL_MS
    ? context
    : { at: now, language: "hinglish" }
}
