import type { AppState, Order, OrderItem, Payment } from "@/lib/digivoice/types"

const isCost = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0

function withCost(item: OrderItem, costs: Map<string, number>): OrderItem {
  if (isCost(item.costPaise)) return item
  const cost = item.productId ? costs.get(item.productId) : undefined
  return cost === undefined ? item : { ...item, costPaise: cost }
}

function normalizeOrder(order: Order, costs: Map<string, number>): Order {
  if (order.status === "FINALIZED") return order
  return { ...order, items: order.items.map((item) => withCost(item, costs)) }
}

function normalizePayment(payment: Payment): Payment | null {
  if (
    !payment ||
    typeof payment !== "object" ||
    typeof payment.id !== "string" ||
    typeof payment.customerName !== "string" ||
    !Number.isSafeInteger(payment.amountPaise) ||
    (payment.refundFor ? payment.amountPaise >= 0 : payment.amountPaise <= 0)
  ) {
    return null
  }
  return {
    ...payment,
    amountPaise: payment.amountPaise,
    method: ["cash", "upi", "card", "other"].includes(payment.method)
      ? payment.method
      : "other",
    createdAt: payment.createdAt || new Date().toISOString(),
    createdVia: payment.createdVia === "voice" ? "voice" : "manual",
  }
}

/**
 * Older browser snapshots predate cost prices and the payments ledger.
 * Normalizing on load keeps them usable without rewriting historical totals.
 */
export function normalizeAppState(state: AppState): AppState {
  const products = (state.products ?? []).map((product) =>
    isCost(product.costPaise) ? product : { ...product, costPaise: undefined }
  )
  const costs = new Map(
    products
      .filter((product) => isCost(product.costPaise))
      .map((product) => [product.id, product.costPaise!] as const)
  )
  const orders = (state.orders ?? []).map((order) =>
    normalizeOrder(order, costs)
  )
  const invoices = state.invoices ?? []
  const payments = Array.isArray(state.payments)
    ? state.payments
        .map(normalizePayment)
        .filter((entry): entry is Payment => Boolean(entry))
    : []
  return {
    ...state,
    products,
    orders,
    invoices,
    payments,
    tasks: Array.isArray(state.tasks) ? state.tasks : [],
    voiceLogs: Array.isArray(state.voiceLogs) ? state.voiceLogs : [],
    emailEvents: Array.isArray(state.emailEvents) ? state.emailEvents : [],
    dailySales: Array.isArray(state.dailySales) ? state.dailySales : [],
  }
}
