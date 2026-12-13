import {
  areUnitsCompatible,
  buildInvoiceNumber,
  computeBill,
  convertQuantity,
  customerKey,
  invoiceDues,
  netInvoice,
  qtyLabel,
  recalculateOrder,
  UNIT_META,
} from "./billing"
import {
  PAYMENT_METHODS,
  type AppState,
  type Batch,
  type Invoice,
  type OrderItem,
  type Payment,
  type PaymentMethod,
  type Product,
  type StockChange,
  type Unit,
} from "./types"
import { dateKeyInIst } from "../digi-ai/periods"

export type Tender = {
  method: PaymentMethod
  amountPaise: number
  reference?: string
}
let sequence = 0
const id = () =>
  globalThis.crypto?.randomUUID?.() ?? "local-" + Date.now() + "-" + ++sequence
const round = (n: number) => Math.round(n * 1e9) / 1e9
const valid = (n: number) => Number.isSafeInteger(n) && n >= 0
export const today = () => dateKeyInIst(new Date())
export const available = (p: Product, date = today()) =>
  round(
    p.stock -
      (p.batches ?? []).reduce(
        (s, b) => s + (b.expiry <= date ? b.quantity : 0),
        0
      )
  )
export const lowStock = (p: Product) =>
  p.active && available(p) <= (p.minimumStock ?? p.reorderLevel ?? 10)
export const loose = (p: Product) =>
  round(p.stock - (p.batches ?? []).reduce((s, b) => s + b.quantity, 0))
export function validProduct(p: Product) {
  const batches = p.batches ?? []
  const date = (s: string) =>
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  return (
    valid(p.pricePaise) &&
    (p.costPaise === undefined || valid(p.costPaise)) &&
    Number.isFinite(p.stock) &&
    p.stock >= 0 &&
    loose(p) >= 0 &&
    areUnitsCompatible(p.unit, p.stockUnit) &&
    Number.isFinite(p.minimumStock ?? 10) &&
    (p.minimumStock ?? 10) >= 0 &&
    (p.reorderLevel === undefined ||
      (Number.isFinite(p.reorderLevel) && p.reorderLevel >= 0)) &&
    valid(p.leadDays ?? 2) &&
    (p.leadDays ?? 2) <= 365 &&
    valid(p.seasonalPercent ?? 100) &&
    (p.seasonalPercent ?? 100) > 0 &&
    (p.seasonalPercent ?? 100) <= 500 &&
    new Set(batches.map((b) => b.code)).size === batches.length &&
    batches.every(
      (b) =>
        b.code.trim() &&
        date(b.made) &&
        date(b.expiry) &&
        b.made < b.expiry &&
        valid(b.costPaise) &&
        Number.isFinite(b.quantity) &&
        b.quantity >= 0
    )
  )
}
function change(
  state: AppState,
  p: Product,
  next: Product,
  entry: Partial<StockChange>,
  at: string
) {
  if (!validProduct(next))
    throw Error("Check stock, units and batch quantities.")
  return {
    ...state,
    products: state.products.map((row) => (row.id === p.id ? next : row)),
    stockChanges: [
      ...(state.stockChanges ?? []),
      {
        product: p.name,
        productId: p.id,
        before: p.stock,
        after: next.stock,
        unit: p.stockUnit,
        at,
        ...entry,
      },
    ],
  }
}
export function batchChange(
  state: AppState,
  productId: string,
  input: Batch | string,
  quantity = 0,
  reason = "",
  assign = false
) {
  const p = state.products.find((row) => row.id === productId)
  if (!p) throw Error("Product missing.")
  const batches = p.batches ?? []
  const at = new Date().toISOString()
  if (typeof input !== "string") {
    if (assign && input.quantity > loose(p))
      throw Error("Not enough undated stock.")
    if (
      input.made > today() ||
      input.expiry <= today() ||
      input.quantity <= 0 ||
      batches.some((b) => b.code === input.code)
    )
      throw Error("Use a unique batch, positive quantity and valid dates.")
    return change(
      state,
      p,
      {
        ...p,
        stock: assign ? p.stock : round(p.stock + input.quantity),
        batches: [...batches, input],
      },
      { reason: (assign ? "Assigned " : "Received ") + input.code },
      at
    )
  }
  const b = batches.find((row) => row.code === input)
  if (!b || !(quantity > 0 && quantity <= b.quantity) || !reason.trim())
    throw Error("Check waste quantity and reason.")
  const lossPaise = Math.round(
    (quantity * b.costPaise * UNIT_META[p.stockUnit].factor) /
      UNIT_META[p.unit].factor
  )
  return change(
    state,
    p,
    {
      ...p,
      stock: round(p.stock - quantity),
      batches: batches.map((row) =>
        row === b ? { ...b, quantity: round(b.quantity - quantity) } : row
      ),
    },
    { reason: "Waste " + input + " · " + reason, lossPaise },
    at
  )
}

export function adjustStock(
  state: AppState,
  productId: string,
  mode: "add" | "remove" | "set",
  quantity: number,
  unit?: Unit,
  reason = "Stock update"
) {
  const p = state.products.find((row) => row.id === productId)
  if (!p) throw Error("Product missing.")
  if (!Number.isFinite(quantity) || (mode === "set" ? quantity < 0 : quantity <= 0))
    throw Error("Enter a valid stock quantity.")
  const converted = convertQuantity(quantity, unit ?? p.stockUnit, p.stockUnit)
  if (converted === undefined)
    throw Error(`Use ${UNIT_META[p.stockUnit].label} for ${p.name} stock.`)
  const target =
    mode === "add"
      ? round(p.stock + converted)
      : mode === "remove"
        ? round(p.stock - converted)
        : round(converted)
  if (target < 0) throw Error("Not enough stock for that reduction.")
  const minTracked = (p.batches ?? []).reduce((s, b) => s + b.quantity, 0)
  if (target < minTracked)
    throw Error("Tracked batch stock exceeds that level; record batch waste instead.")
  return change(state, p, { ...p, stock: target }, { reason }, new Date().toISOString())
}

export function wasteStock(
  state: AppState,
  productId: string,
  quantity: number,
  reason: string,
  unit?: Unit,
  batchCode?: string
) {
  const p = state.products.find((row) => row.id === productId)
  if (!p) throw Error("Product missing.")
  const converted = convertQuantity(quantity, unit ?? p.stockUnit, p.stockUnit)
  if (converted === undefined || !(converted > 0) || !reason.trim())
    throw Error("Check waste quantity, unit and reason.")
  if (batchCode) return batchChange(state, productId, batchCode, converted, reason)
  if (converted <= loose(p)) {
    const lossPaise = p.costPaise
      ? Math.round(
          (converted * p.costPaise * UNIT_META[p.stockUnit].factor) /
            UNIT_META[p.unit].factor
        )
      : undefined
    return change(
      state,
      p,
      { ...p, stock: round(p.stock - converted) },
      { reason: "Waste · " + reason.trim(), ...(lossPaise ? { lossPaise } : {}) },
      new Date().toISOString()
    )
  }
  const activeBatches = (p.batches ?? []).filter((b) => b.quantity > 0)
  if (activeBatches.length === 1 && converted <= activeBatches[0].quantity) {
    return batchChange(state, productId, activeBatches[0].code, converted, reason)
  }
  throw Error("Specify which batch code had waste, or keep waste within undated stock.")
}

export function allocate(
  state: AppState,
  items: OrderItem[],
  invoiceId: string,
  at: string
) {
  const sold = items.map((item) => {
    const p = state.products.find((p) => p.id === item.productId)
    if (
      !p?.active ||
      p.unit !== item.productUnit ||
      UNIT_META[item.unit].family !== UNIT_META[p.unit].family
    )
      throw Error("Review product and units for " + item.name)
    const base = item.quantity * UNIT_META[item.unit].factor
    if (
      !Number.isSafeInteger(Math.round(base)) ||
      Math.abs(base - Math.round(base)) > 1e-7 ||
      base <= 0 ||
      !valid(item.unitPricePaise) ||
      ![
        item.discountPercent,
        item.billDiscountPercent ?? 0,
        item.taxPercent,
      ].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) ||
      !valid(item.fixedDiscountPaise ?? 0)
    )
      throw Error("Invalid quantity, price, discount or tax for " + item.name)
    const date = dateKeyInIst(at)
    const qty = round(base / UNIT_META[p.stockUnit].factor)
    if (qty > available(p, date) + 1e-9)
      throw Error(
        p.name +
          " has only " +
          qtyLabel(available(p, date), p.stockUnit) +
          " available."
      )
    let left = qty
    const allocations: NonNullable<OrderItem["allocations"]> = []
    const batches = [...(p.batches ?? [])]
      .sort((a, b) => a.expiry.localeCompare(b.expiry))
      .map((b) => {
        if (!left || !b.quantity || b.expiry <= date) return b
        const quantity = Math.min(left, b.quantity)
        allocations.push({ code: b.code, quantity, costPaise: b.costPaise })
        left = round(left - quantity)
        return { ...b, quantity: round(b.quantity - quantity) }
      })
    if (left > 0) allocations.push({ quantity: left, costPaise: p.costPaise })
    const soldCostPaise = allocations.some((a) => a.costPaise === undefined)
      ? undefined
      : Math.round(
          (allocations.reduce((s, a) => s + a.quantity * a.costPaise!, 0) *
            UNIT_META[p.stockUnit].factor) /
            UNIT_META[p.unit].factor
        )
    state = change(
      state,
      p,
      { ...p, batches, stock: Math.max(0, round(p.stock - qty)) },
      { invoiceId, reason: "Sale" },
      at
    )
    return { ...item, costPaise: p.costPaise, soldCostPaise, allocations }
  })
  return { state, items: sold }
}

export function collect(
  state: AppState,
  key: string,
  tenders: Tender[],
  invoiceId?: string,
  via: Payment["createdVia"] = "manual",
  at = new Date().toISOString()
) {
  const dues = invoiceDues(state.invoices, state.payments)
  const bills = state.invoices
    .filter(
      (i) =>
        (!invoiceId || invoiceId === i.id) &&
        customerKey(i.customerName, i.customerPhone) === key
    )
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
  if (!bills.length || !tenders.length)
    throw Error("Select a matching invoice or customer.")
  const payments: Payment[] = []
  const transactionId = id()
  const refs = new Set(state.payments.map((p) => p.reference).filter(Boolean))
  for (const t of tenders) {
    if (
      t.method === "cash" &&
      state.closings?.some((c) => c.date === dateKeyInIst(at))
    )
      throw Error("Today's cash drawer is closed.")
    let left = t.amountPaise
    const reference = t.reference?.trim().toUpperCase() || undefined
    if (!valid(left) || !left || !PAYMENT_METHODS.includes(t.method))
      throw Error("Check payment amount and method.")
    if (reference && refs.has(reference))
      throw Error("Payment reference already recorded.")
    if (reference) refs.add(reference)
    for (const i of bills) {
      const due = dues.get(i.id)!
      if (due <= 0 || !left) continue
      const amountPaise = Math.min(left, due)
      payments.push({
        id: id(),
        transactionId,
        invoiceId: i.id,
        orderId: i.orderId,
        customerName: i.customerName,
        customerPhone: i.customerPhone,
        amountPaise,
        method: t.method,
        reference,
        createdVia: via,
        createdAt: at,
      })
      left -= amountPaise
      dues.set(i.id, due - amountPaise)
    }
    if (left) throw Error("Payment exceeds the outstanding balance.")
  }
  return { ...state, payments: [...payments, ...state.payments] }
}

export function createInvoiceFor(
  state: AppState,
  orderId: string,
  tenders: Tender[] = [],
  now = new Date().toISOString(),
  via: Payment["createdVia"] = "manual"
): {
  state: AppState
  invoice?: Invoice
  error?: string
  idempotent?: boolean
} {
  try {
    const order = state.orders.find((o) => o.id === orderId)
    if (!order) throw Error("Order missing.")
    const existing = state.invoices.find((i) => i.orderId === orderId)
    if (existing)
      return tenders.length
        ? { state, error: "Already billed. Record receipts on the invoice." }
        : { state, invoice: existing, idempotent: true }
    if (!order.items.length) throw Error("This order has no items to bill.")
    if (order.status !== "READY")
      throw Error("Mark the order ready before generating an invoice.")
    const invoiceId = id()
    const stock = allocate(state, order.items, invoiceId, now)
    const sale = recalculateOrder(
      {
        ...order,
        items: stock.items,
        status: "FINALIZED",
        finalizedAt: now,
        updatedAt: now,
        invoiceId,
      },
      state.shop.taxPercent
    )
    if (!valid(sale.totalPaise) || sale.totalPaise !== order.totalPaise)
      throw Error("Review the cart total before billing.")
    const invoice: Invoice = {
      id: invoiceId,
      shop: { ...state.shop },
      number: buildInvoiceNumber(
        state.shop.invoicePrefix,
        state.invoices,
        new Date(now)
      ),
      orderId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerEmail: order.customerEmail,
      items: sale.items,
      ...computeBill(sale.items, state.shop.taxPercent),
      taxLabel: state.shop.taxLabel,
      taxPercent: state.shop.taxPercent,
      createdAt: now,
      emailStatus: "NOT_SENT",
    }
    const next = {
      ...stock.state,
      orders: state.orders.map((o) => (o.id === orderId ? sale : o)),
      invoices: [invoice, ...state.invoices],
    }
    return {
      invoice,
      state: tenders.length
        ? collect(
            next,
            customerKey(order.customerName, order.customerPhone),
            tenders,
            invoiceId,
            via,
            now
          )
        : next,
    }
  } catch (e) {
    return { state, error: (e as Error).message }
  }
}

export function returnLines(
  state: AppState,
  invoiceId: string,
  itemIds: string[],
  reason: string,
  method: PaymentMethod
) {
  const bill = state.invoices.find((i) => i.id === invoiceId)
  if (!bill || !reason.trim() || !PAYMENT_METHODS.includes(method))
    throw Error("Check return details.")
  const items = netInvoice(bill).items.filter((i) => itemIds.includes(i.id))
  if (!items.length || items.length !== itemIds.length)
    throw Error("Select unreturned items.")
  const at = new Date().toISOString()
  const amountPaise = computeBill(items, bill.taxPercent).totalPaise
  const refundPaise = Math.max(
    0,
    amountPaise -
      Math.max(0, invoiceDues(state.invoices, state.payments).get(invoiceId)!)
  )
  if (
    refundPaise &&
    method === "cash" &&
    state.closings?.some((c) => c.date === today())
  )
    throw Error("Today's cash drawer is closed.")
  const credit = { id: id(), at, itemIds, amountPaise, refundPaise, reason }
  for (const item of items) {
    const p = state.products.find((p) => p.id === item.productId)
    if (!p || p.unit !== item.productUnit)
      throw Error("Restore the original product and units first.")
    const qty =
      (item.quantity * UNIT_META[item.unit].factor) /
      UNIT_META[p.stockUnit].factor
    const batches = p.batches?.map((b) => ({
      ...b,
      quantity: round(
        b.quantity +
          (item.allocations?.find((a) => a.code === b.code)?.quantity ?? 0)
      ),
    }))
    state = change(
      state,
      p,
      { ...p, batches, stock: round(p.stock + qty) },
      { invoiceId, reason: "Return · " + reason },
      at
    )
  }
  const updated = { ...bill, credits: [...(bill.credits ?? []), credit] }
  const net = netInvoice(updated)
  const refund: Payment = {
    id: id(),
    invoiceId,
    orderId: bill.orderId,
    refundFor: credit.id,
    customerName: bill.customerName,
    customerPhone: bill.customerPhone,
    amountPaise: -refundPaise,
    method,
    createdAt: at,
    createdVia: "manual",
  }
  return {
    ...state,
    payments: refundPaise ? [refund, ...state.payments] : state.payments,
    invoices: state.invoices.map((i) => (i.id === invoiceId ? updated : i)),
    orders: state.orders.map((o) =>
      o.id === bill.orderId
        ? { ...o, items: net.items, ...computeBill(net.items, bill.taxPercent) }
        : o
    ),
  }
}

export function stockValue(p: Product, cost: boolean, date = today()) {
  const factor = UNIT_META[p.stockUnit].factor / UNIT_META[p.unit].factor
  if (!cost) return Math.round(available(p, date) * factor * p.pricePaise)
  if (loose(p) > 0 && p.costPaise === undefined) return null
  const batches = (p.batches ?? [])
    .filter((b) => b.expiry > date)
    .reduce((s, b) => s + b.quantity * b.costPaise, 0)
  return Math.round((batches + loose(p) * (p.costPaise ?? 0)) * factor)
}
