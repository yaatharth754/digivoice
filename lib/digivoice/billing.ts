import type {
  DailySalesPoint,
  Invoice,
  Order,
  OrderItem,
  Product,
  Unit,
} from "@/lib/digivoice/types"

export const UNIT_META: Record<
  Unit,
  { family: "weight" | "volume" | "count"; factor: number; label: string; short: string }
> = {
  kg: { family: "weight", factor: 1000, label: "kilogram", short: "kg" },
  g: { family: "weight", factor: 1, label: "gram", short: "g" },
  litre: { family: "volume", factor: 1000, label: "litre", short: "L" },
  ml: { family: "volume", factor: 1, label: "millilitre", short: "ml" },
  piece: { family: "count", factor: 1, label: "piece", short: "pc" },
  dozen: { family: "count", factor: 12, label: "dozen", short: "dozen" },
  packet: { family: "count", factor: 1, label: "packet", short: "packet" },
  box: { family: "count", factor: 1, label: "box", short: "box" },
  bundle: { family: "count", factor: 1, label: "bundle", short: "bundle" },
}

export const roundPaise = (value: number) => Math.round(value)

/** Deterministic line total, in paise, from display quantity and price per catalogue unit. */
export function lineTotalPaise(
  quantity: number,
  unit: Unit,
  unitPricePaise: number,
  productUnit: Unit
) {
  const itemMeta = UNIT_META[unit]
  const productMeta = UNIT_META[productUnit]
  if (itemMeta.family !== productMeta.family) return 0
  const baseUnits = Math.round(quantity * itemMeta.factor)
  return roundPaise((baseUnits * Math.max(0, unitPricePaise)) / productMeta.factor)
}

export function lineDiscountPaise(linePaise: number, discountPercent: number) {
  return roundPaise((linePaise * Math.min(100, Math.max(0, discountPercent))) / 100)
}

export function lineTaxPaise(
  linePaise: number,
  discountPercent: number,
  taxPercent: number
) {
  const taxable = linePaise - lineDiscountPaise(linePaise, discountPercent)
  return roundPaise((taxable * Math.max(0, taxPercent)) / 100)
}

export interface BillTotals {
  subtotalPaise: number
  discountPaise: number
  taxPaise: number
  totalPaise: number
}

export function computeBill(items: OrderItem[], taxPercent: number): BillTotals {
  let subtotal = 0
  let discount = 0
  let tax = 0
  for (const item of items) {
    const line = lineTotalPaise(
      item.quantity,
      item.unit,
      item.unitPricePaise,
      item.productUnit
    )
    const itemDiscount = lineDiscountPaise(line, item.discountPercent)
    subtotal += line
    discount += itemDiscount
    tax += lineTaxPaise(line, item.discountPercent, item.taxPercent ?? taxPercent)
  }
  return {
    subtotalPaise: subtotal,
    discountPaise: discount,
    taxPaise: tax,
    totalPaise: subtotal - discount + tax,
  }
}

export function recalculateOrder(order: Order, taxPercent: number): Order {
  const items = order.items.map((item) => ({
    ...item,
    lineTotalPaise: lineTotalPaise(
      item.quantity,
      item.unit,
      item.unitPricePaise,
      item.productUnit
    ),
  }))
  return { ...order, ...computeBill(items, taxPercent), items }
}

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const inrCompact = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
})

export function formatINR(paise: number, opts?: { compact?: boolean }) {
  const value = (Number.isFinite(paise) ? paise : 0) / 100
  return (opts?.compact ? inrCompact : inr).format(value)
}

export function formatRupees(value: number) {
  return formatINR(Math.round(value * 100))
}

export function formatQty(quantity: number) {
  const rounded = Math.round(quantity * 1000) / 1000
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 3,
  }).format(rounded)
}

export function qtyLabel(quantity: number, unit: Unit) {
  return `${formatQty(quantity)} ${UNIT_META[unit].short}`
}

export function unitPriceLabel(pricePaise: number, unit: Unit) {
  return `${formatINR(pricePaise)}/${UNIT_META[unit].short}`
}

export function shortDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso))
}

export function indianDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso))
}

export function clockTime(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso))
}

export function dateTime(iso: string) {
  return `${indianDate(iso)}, ${clockTime(iso)}`
}

export function dayKey(value: Date | string) {
  const d = typeof value === "string" ? new Date(value) : value
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function todayKey() {
  return dayKey(new Date())
}

export function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export function startOfWeek() {
  const d = startOfToday()
  const day = d.getDay()
  d.setDate(d.getDate() - ((day + 6) % 7))
  return d
}

export function startOfMonth() {
  const d = startOfToday()
  d.setDate(1)
  return d
}

export type Period = "today" | "yesterday" | "week" | "month" | "all"

export function periodStart(period: Period): Date | null {
  const today = startOfToday()
  switch (period) {
    case "today":
      return today
    case "yesterday": {
      const d = new Date(today)
      d.setDate(d.getDate() - 1)
      return d
    }
    case "week":
      return startOfWeek()
    case "month":
      return startOfMonth()
    default:
      return null
  }
}

export function periodEnd(period: Period): Date | null {
  if (period === "yesterday") return startOfToday()
  return null
}

export function inPeriod(iso: string, period: Period) {
  const time = new Date(iso).getTime()
  const start = periodStart(period)
  const end = periodEnd(period)
  if (start && time < start.getTime()) return false
  if (end && time >= end.getTime()) return false
  return true
}

export const isSale = (order: Order) =>
  order.status === "FINALIZED" && Boolean(order.finalizedAt)

export function salesInPeriod(orders: Order[], period: Period) {
  return orders.filter(
    (order) => isSale(order) && inPeriod(order.finalizedAt ?? order.updatedAt, period)
  )
}

export function revenueInPeriod(orders: Order[], period: Period) {
  return salesInPeriod(orders, period).reduce(
    (sum, order) => sum + order.totalPaise,
    0
  )
}

export function pendingOrders(orders: Order[]) {
  return orders.filter((order) =>
    ["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)
  )
}

export function pendingByPriority(orders: Order[]) {
  const pending = pendingOrders(orders)
  return {
    URGENT: pending.filter((order) => order.priority === "URGENT").length,
    HIGH: pending.filter((order) => order.priority === "HIGH").length,
    NORMAL: pending.filter((order) => order.priority === "NORMAL").length,
    LOW: pending.filter((order) => order.priority === "LOW").length,
    total: pending.length,
  }
}

export interface TopProduct {
  name: string
  quantity: number
  unit: Unit
  revenuePaise: number
  orders: number
}

export function topProducts(orders: Order[], period: Period, limit = 5): TopProduct[] {
  const map = new Map<string, TopProduct & { orderIds: Set<string> }>()
  for (const order of salesInPeriod(orders, period)) {
    for (const item of order.items) {
      const key = item.productId ?? item.name.toLowerCase()
      const current =
        map.get(key) ??
        {
          name: item.name,
          quantity: 0,
          unit: item.productUnit,
          revenuePaise: 0,
          orders: 0,
          orderIds: new Set<string>(),
        }
      current.quantity += item.quantity * UNIT_META[item.unit].factor / UNIT_META[current.unit].factor
      current.revenuePaise += billedLine(item)
      current.orderIds.add(order.id)
      map.set(key, current)
    }
  }
  return [...map.values()]
    .map((value) => ({
      name: value.name,
      quantity: value.quantity,
      unit: value.unit,
      revenuePaise: value.revenuePaise,
      orders: value.orderIds.size,
    }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise)
    .slice(0, limit)
}

export function categoryBreakdown(
  products: Product[],
  orders: Order[],
  period: Period
): { name: string; amount: number }[] {
  const productById = new Map(products.map((product) => [product.id, product]))
  const map = new Map<string, number>()
  for (const order of salesInPeriod(orders, period)) {
    for (const item of order.items) {
      const category =
        (item.productId && productById.get(item.productId)?.category) || "Other"
      map.set(category, (map.get(category) ?? 0) + billedLine(item) / 100)
    }
  }
  return [...map.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
}

export function billedLine(item: OrderItem) {
  return item.lineTotalPaise - lineDiscountPaise(item.lineTotalPaise, item.discountPercent)
    + lineTaxPaise(item.lineTotalPaise, item.discountPercent, item.taxPercent)
}

export function dailyLedger(orders: Order[], products: Product[]): DailySalesPoint[] {
  const days = new Map<string, DailySalesPoint>()
  for (let offset = 29; offset >= 0; offset--) {
    const date = startOfToday()
    date.setDate(date.getDate() - offset)
    const key = dayKey(date)
    days.set(key, { date: key, groceryPaise: 0, householdPaise: 0, dairyPaise: 0, totalPaise: 0, orders: 0 })
  }
  const categories = new Map(products.map(product => [product.id, product.category]))
  for (const order of orders.filter(isSale)) {
    const point = days.get(dayKey(order.finalizedAt!))
    if (!point) continue
    point.orders++
    point.totalPaise += order.totalPaise
    for (const item of order.items) {
      const category = categories.get(item.productId ?? "")
      const field = category === "Dairy" ? "dairyPaise" : category === "Household" ? "householdPaise" : "groceryPaise"
      point[field] += billedLine(item)
    }
  }
  return [...days.values()]
}

export function dailyRevenueSeries(dailySales: DailySalesPoint[], days = 7) {
  return dailySales.slice(-days).map((point) => {
    const d = new Date(`${point.date}T00:00:00`)
    return {
      ...point,
      label: new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
      }).format(d),
      shortLabel: new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
      }).format(d),
      revenue: point.totalPaise / 100,
    }
  })
}

export function invoiceSequence(invoices: Invoice[], dateKey: string) {
  const prefix = dateKey.replaceAll("-", "")
  let max = 0
  for (const invoice of invoices) {
    const parts = invoice.number.split("-")
    if (parts.length === 3 && parts[1] === prefix) {
      max = Math.max(max, Number(parts[2]) || 0)
    }
  }
  return max + 1
}

export function buildInvoiceNumber(prefix: string, invoices: Invoice[], date = new Date()) {
  const key = dayKey(date)
  const seq = invoiceSequence(invoices, key)
  return `${prefix}-${key.replaceAll("-", "")}-${String(seq).padStart(4, "0")}`
}

export function priorityWeight(priority: Order["priority"]) {
  return { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 }[priority]
}

export function statusLabel(status: Order["status"]) {
  return {
    DRAFT: "Draft",
    ON_HOLD: "On hold",
    PENDING: "Pending",
    READY: "Ready",
    FINALIZED: "Finalized",
    CANCELLED: "Cancelled",
  }[status]
}
