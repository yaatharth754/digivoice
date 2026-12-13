import { parseCommand, findProduct } from "./parser"
import { allocate } from "./transactions"
import { normalizeCustomerPhone, recalculateOrder } from "./billing"
import type { AppState, Order } from "./types"

export function messageOrder(
  state: AppState,
  name: string,
  phone: string,
  text: string,
  code: string
) {
  const digits = normalizeCustomerPhone(phone)
  if (
    !name.trim() ||
    !/^\d{10}$/.test(digits) ||
    !/^\d{10}$|^91\d{10}$/.test(phone.replace(/[\s+()-]/g, ""))
  )
    throw Error("Enter a name and Indian mobile number.")
  if (
    state.orders.filter((o) => !["CANCELLED", "FINALIZED"].includes(o.status))
      .length >= (state.shop.maxActiveCarts ?? 5)
  )
    throw Error("Free a cart slot before importing.")
  const parts = text
    .replace(/^\s*(?:bhaiya|please|भैया)[, ]*/i, "")
    .split(/[,;\n+]|\band\b|\baur\b|और/i)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!parts.length) throw Error("Paste a customer message first.")
  const now = new Date().toISOString()
  const items = parts.map((part, index) => {
    const match = findProduct(part, state.products)
    const parsed = parseCommand(
      "add " +
        part.replace(
          /(?:bhej dena|bhejo|भेज देना|भेजो|please|deliver)[.! ]*$/i,
          ""
        ),
      { products: state.products, orders: [], activeOrderId: "" }
    )
    const p = match.product
    if (
      !p ||
      match.fuzzy ||
      parsed.intent !== "ADD_ITEM" ||
      !parsed.quantity ||
      parsed.productId !== p.id ||
      parsed.unitPricePaise !== undefined ||
      /\d+\D+\d+/.test(part.replace(/(\d)\.(\d)/g, "$1$2"))
    )
      throw Error(
        "Check product and quantity in “" +
          part +
          "”. Use separate lines and exact names. " +
          match.candidates.map((c) => c.name).join(" / ")
      )
    return {
      id: code + "-" + index,
      productId: p.id,
      name: p.name,
      quantity: parsed.quantity,
      unit: parsed.unit ?? p.unit,
      productUnit: p.unit,
      unitPricePaise: p.pricePaise,
      costPaise: p.costPaise,
      discountPercent: 0,
      taxPercent: state.shop.taxPercent,
      lineTotalPaise: 0,
    }
  })
  allocate(state, items, "preview", now)
  const order: Order = {
    id: "delivery-" + code,
    code,
    customerName: name.trim(),
    customerPhone: digits,
    status: "DRAFT",
    priority: "NORMAL",
    items,
    subtotalPaise: 0,
    discountPaise: 0,
    taxPaise: 0,
    totalPaise: 0,
    createdAt: now,
    updatedAt: now,
    history: [],
    delivery: "Preparing",
  }
  return recalculateOrder(order, state.shop.taxPercent)
}
