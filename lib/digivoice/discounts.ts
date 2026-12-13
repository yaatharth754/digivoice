import {
  areUnitsCompatible,
  convertQuantity,
  lineTotalPaise,
  formatINR,
  recalculateOrder,
  UNIT_META,
} from "@/lib/digivoice/billing"
import type {
  AppState,
  DiscountPendingAction,
  Order,
  OrderItem,
  Product,
  Unit,
} from "@/lib/digivoice/types"

/**
 * Discounts are deliberately small, deterministic and auditable. A line
 * discount is stored as a percentage and every amount is recomputed from the
 * snapshot values, never from a model response.
 */

/** Normal discounts apply immediately; anything above needs a confirmation. */
export const STANDARD_DISCOUNT_LIMIT_PERCENT = 20
export const MAX_DISCOUNT_PERCENT = 100

export type DiscountValidation =
  | { ok: true; percent: number }
  | { ok: false; message: string }

/**
 * Canonicalise a spoken or typed discount. Negative, NaN, infinite and
 * out-of-range values are rejected rather than silently clamped, so a bad
 * transcript can never become a real financial write.
 */
export function validateDiscountPercent(
  value: unknown,
  options: { allowZero?: boolean } = {}
): DiscountValidation {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { ok: false, message: "Discount must be a number between 0 and 100." }
  }
  if (value < 0 || value > MAX_DISCOUNT_PERCENT) {
    return {
      ok: false,
      message: "Discount must be between 0 and 100 percent.",
    }
  }
  if (value === 0 && !options.allowZero) {
    return {
      ok: false,
      message: "Discount must be greater than 0 percent. Say “remove discount” to clear it.",
    }
  }
  return { ok: true, percent: Math.round(value * 100) / 100 }
}

export function requiresDiscountConfirmation(percent: number) {
  return percent > STANDARD_DISCOUNT_LIMIT_PERCENT
}

export function formatPercent(value: number) {
  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded}%`
}

export interface DiscountApplyResult {
  ok: boolean
  state: AppState
  message: string
  orderId?: string
}

const editableStatus = (order: Order) =>
  order.status === "DRAFT" || order.status === "ON_HOLD"

let itemSequence = 0
function nextItemId() {
  itemSequence += 1
  return `oi-discount-${Date.now().toString(36)}-${itemSequence.toString(36)}`
}

function withHistory(
  previous: Order,
  next: Order,
  label: string,
  now: string
): Order {
  return {
    ...next,
    history: [
      ...next.history,
      {
        label,
        items: previous.items.map((item) => ({
          ...item,
          ...(item.allocations
            ? { allocations: item.allocations.map((entry) => ({ ...entry })) }
            : {}),
        })),
        customerName: previous.customerName,
        customerPhone: previous.customerPhone,
        customerEmail: previous.customerEmail,
        notes: previous.notes,
        priority: previous.priority,
        status: previous.status,
        delivery: previous.delivery,
        at: Date.parse(now) || Date.now(),
      },
    ].slice(-10),
    redoHistory: [],
  }
}

function replaceOrder(state: AppState, order: Order): AppState {
  return {
    ...state,
    orders: state.orders.map((entry) => (entry.id === order.id ? order : entry)),
  }
}

function resolveProduct(
  products: Product[],
  productId: string
): Product | undefined {
  return products.find((product) => product.id === productId)
}

/**
 * Apply a previously validated (and, above the normal limit, confirmed)
 * discount action. The action carries the exact cart, items and percentages it
 * was proposed for; it is re-validated here before anything changes.
 */
export function applyDiscountAction(
  state: AppState,
  action: DiscountPendingAction,
  now = new Date().toISOString()
): DiscountApplyResult {
  const order = state.orders.find((entry) => entry.id === action.orderId)
  if (!order) {
    return { ok: false, state, message: "That cart no longer exists." }
  }
  if (!editableStatus(order)) {
    return {
      ok: false,
      state,
      message: `Cannot change discounts in a ${order.status.toLowerCase()} order.`,
      orderId: order.id,
    }
  }

  if (action.kind === "ADD_ITEMS") {
    const lines = action.items ?? []
    if (!lines.length) {
      return { ok: false, state, message: "There are no items to add." }
    }
    const added: OrderItem[] = []
    const replacements = new Map<string, OrderItem>()
    for (const line of lines) {
      const discount = validateDiscountPercent(line.discountPercent, {
        allowZero: true,
      })
      if (!discount.ok) {
        return { ok: false, state, message: discount.message, orderId: order.id }
      }
      const product = resolveProduct(state.products, line.productId)
      if (!product || !product.active) {
        return {
          ok: false,
          state,
          message: `${line.productId} is no longer in the active catalogue.`,
          orderId: order.id,
        }
      }
      const unit: Unit = line.unit ?? product.unit
      if (
        !Number.isFinite(line.quantity) ||
        line.quantity <= 0 ||
        !UNIT_META[unit] ||
        !areUnitsCompatible(unit, product.unit)
      ) {
        return {
          ok: false,
          state,
          message: `Enter a positive quantity for ${product.name} in a compatible unit.`,
          orderId: order.id,
        }
      }
      const price = line.unitPricePaise ?? product.pricePaise
      if (!Number.isFinite(price) || price < 0) {
        return {
          ok: false,
          state,
          message: `The price for ${product.name} is invalid.`,
          orderId: order.id,
        }
      }
      const currentExisting =
        order.items.find(
          (item) => item.productId === product.id && item.unit === unit
        ) ??
        order.items.find(
          (item) =>
            item.productId === product.id &&
            areUnitsCompatible(unit, item.unit)
        )
      const pendingNew =
        added.find(
          (item) => item.productId === product.id && item.unit === unit
        ) ??
        added.find(
          (item) =>
            item.productId === product.id &&
            areUnitsCompatible(unit, item.unit)
        )

      if (currentExisting) {
        const currentLine = replacements.get(currentExisting.id) ?? currentExisting
        const converted = convertQuantity(line.quantity, unit, currentLine.unit)
        if (converted === undefined) {
          return {
            ok: false,
            state,
            message: `Enter a positive quantity for ${product.name} in a compatible unit.`,
            orderId: order.id,
          }
        }
        const explicitPriceConflict =
          line.unitPricePaise !== undefined &&
          line.unitPricePaise !== currentLine.unitPricePaise
        const explicitDiscountConflict =
          line.discountPercent !== undefined &&
          line.discountPercent > 0 &&
          line.discountPercent !== currentLine.discountPercent
        if (explicitPriceConflict || explicitDiscountConflict) {
          return {
            ok: false,
            state,
            message: `${product.name} has different pricing in this cart. Update its line directly.`,
            orderId: order.id,
          }
        }
        const quantity = Math.round((currentLine.quantity + converted) * 1000) / 1000
        if (!Number.isFinite(quantity)) {
          return { ok: false, state, message: "Enter a valid quantity.", orderId: order.id }
        }
        replacements.set(currentExisting.id, {
          ...currentLine,
          quantity,
        })
        continue
      }
      if (pendingNew) {
        const converted = convertQuantity(line.quantity, unit, pendingNew.unit)
        if (converted !== undefined) {
          pendingNew.quantity =
            Math.round((pendingNew.quantity + converted) * 1000) / 1000
          pendingNew.lineTotalPaise = lineTotalPaise(
            pendingNew.quantity,
            pendingNew.unit,
            pendingNew.unitPricePaise,
            product.unit
          )
          continue
        }
      }
      added.push({
        id: nextItemId(),
        productId: product.id,
        name: product.name,
        quantity: line.quantity,
        unit,
        productUnit: product.unit,
        unitPricePaise: price,
        costPaise: product.costPaise,
        discountPercent: discount.percent,
        taxPercent: state.shop.taxPercent,
        lineTotalPaise: lineTotalPaise(line.quantity, unit, price, product.unit),
      })
    }
    const updated = recalculateOrder(
      withHistory(
        order,
        {
          ...order,
          items: [...order.items.map(item => replacements.get(item.id) ?? item), ...added],
          updatedAt: now,
        },
        `Add ${lines.length} item line${lines.length === 1 ? "" : "s"}`,
        now
      ),
      state.shop.taxPercent
    )
    return {
      ok: true,
      state: replaceOrder(state, updated),
      message: `Added ${lines.length} item${lines.length === 1 ? "" : "s"} to ${order.customerName}'s cart.`,
      orderId: order.id,
    }
  }

  if (action.kind === "SET_BILL") {
    const discount = validateDiscountPercent(action.discountPercent, { allowZero: true })
    if (!discount.ok || !order.items.length) {
      return { ok: false, state, message: discount.ok ? "The cart is empty." : discount.message, orderId: order.id }
    }
    const updated = recalculateOrder(withHistory(order, {
      ...order,
      items: order.items.map(entry => ({ ...entry, billDiscountPercent: discount.percent })),
      updatedAt: now,
    }, `Bill discount ${discount.percent}%`, now), state.shop.taxPercent)
    return { ok: true, state: replaceOrder(state, updated), orderId: order.id, message: `Applied a ${discount.percent}% bill discount.` }
  }

  const item = order.items.find((entry) =>
    action.itemId
      ? entry.id === action.itemId
      : action.productId
        ? entry.productId === action.productId
        : false
  )
  if (!item) {
    return {
      ok: false,
      state,
      message: "That item is not in this cart any more.",
      orderId: order.id,
    }
  }

  if (action.kind === "SET_FIXED") {
    const amount = action.fixedDiscountPaise
    if (amount === undefined || !Number.isSafeInteger(amount) || amount <= 0 || amount > item.lineTotalPaise) {
      return { ok: false, state, message: "The fixed discount must be positive and within the line total.", orderId: order.id }
    }
    const updated = recalculateOrder(withHistory(order, {
      ...order,
      items: order.items.map(entry => entry.id === item.id ? {
        ...entry, discountPercent: 0, fixedDiscountPaise: amount,
      } : entry),
      updatedAt: now,
    }, `Fixed discount on ${item.name}`, now), state.shop.taxPercent)
    return { ok: true, state: replaceOrder(state, updated), orderId: order.id, message: `Applied ${formatINR(amount)} off ${item.name}.` }
  }

  if (action.kind === "CLEAR_ITEM") {
    const updated = recalculateOrder(
      withHistory(
        order,
        {
          ...order,
          items: order.items.map((entry) =>
            entry.id === item.id ? { ...entry, discountPercent: 0, fixedDiscountPaise: undefined } : entry
          ),
          updatedAt: now,
        },
        `Remove discount from ${item.name}`,
        now
      ),
      state.shop.taxPercent
    )
    return {
      ok: true,
      state: replaceOrder(state, updated),
      message: `Removed the discount from ${item.name}.`,
      orderId: order.id,
    }
  }

  const discount = validateDiscountPercent(action.discountPercent, {
    allowZero: true,
  })
  if (!discount.ok) {
    return { ok: false, state, message: discount.message, orderId: order.id }
  }
  const updated = recalculateOrder(
    withHistory(
      order,
      {
        ...order,
        items: order.items.map((entry) =>
          entry.id === item.id
            ? { ...entry, discountPercent: discount.percent, fixedDiscountPaise: undefined }
            : entry
        ),
        updatedAt: now,
      },
      `Set ${item.name} discount to ${discount.percent}%`,
      now
    ),
    state.shop.taxPercent
  )
  return {
    ok: true,
    state: replaceOrder(state, updated),
    message: `Set ${item.name} discount to ${discount.percent}%.`,
    orderId: order.id,
  }
}
