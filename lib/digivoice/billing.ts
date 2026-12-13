import {dateKeyInIst,periodBounds} from "../digi-ai/periods"
import type {
  DailySalesPoint,
  Invoice,
  Order,
  OrderItem,
  Payment,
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

/** True when two units can safely convert (weight, volume, piece/dozen; packet/box/bundle only match themselves). */
export function areUnitsCompatible(a: Unit, b: Unit) {
  if (a === b) return true
  if (UNIT_META[a].family !== UNIT_META[b].family) return false
  if (UNIT_META[a].family === "count") {
    return (a === "piece" && b === "dozen") || (a === "dozen" && b === "piece")
  }
  return true
}

/** Convert a display quantity from `from` unit to `to` unit when compatible. */
export function convertQuantity(quantity: number, from: Unit, to: Unit) {
  if (!areUnitsCompatible(from, to)) return undefined
  if (from === to) return Math.round(quantity * 1000) / 1000
  return Math.round(((quantity * UNIT_META[from].factor) / UNIT_META[to].factor) * 1000) / 1000
}

/** Deterministic line total, in paise, from display quantity and price per catalogue unit. */
export function lineTotalPaise(
  quantity: number,
  unit: Unit,
  unitPricePaise: number,
  productUnit: Unit
) {
  const itemMeta = UNIT_META[unit]
  const productMeta = UNIT_META[productUnit]
  if (!areUnitsCompatible(unit, productUnit)) return 0
  const baseUnits = Math.round(quantity * itemMeta.factor)
  return roundPaise((baseUnits * Math.max(0, unitPricePaise)) / productMeta.factor)
}

export function lineDiscountPaise(linePaise: number, discountPercent: number) {
  return roundPaise((linePaise * Math.min(100, Math.max(0, discountPercent))) / 100)
}

export function itemDiscountPaise(
  item: Pick<OrderItem, "discountPercent" | "fixedDiscountPaise" | "billDiscountPercent">,
  linePaise: number
) {
  const base = item.fixedDiscountPaise === undefined
    ? lineDiscountPaise(linePaise, item.discountPercent)
    : Math.min(linePaise, Math.max(0, item.fixedDiscountPaise))
  return base + lineDiscountPaise(linePaise - base, item.billDiscountPercent ?? 0)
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
    const itemDiscount = itemDiscountPaise(item, line)
    subtotal += line
    discount += itemDiscount
    tax += roundPaise(((line - itemDiscount) * Math.max(0, item.taxPercent ?? taxPercent)) / 100)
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
  return dateKeyInIst(value)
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
  const {startMs,endMs}=periodBounds(period)
  return Number.isFinite(time)&&(startMs===undefined||time>=startMs)&&(endMs===undefined||time<endMs)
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
  const net = item.lineTotalPaise - itemDiscountPaise(item, item.lineTotalPaise)
  return net + roundPaise((net * Math.max(0, item.taxPercent)) / 100)
}

export interface CostOfGoods {
  cogsPaise: number
  missing: string[]
}

/** Cost of goods for one line, using the cost snapshot captured when it was sold. */
export function lineCogsPaise(item: OrderItem) {
  if (item.soldCostPaise !== undefined) return item.soldCostPaise
  if (!Number.isSafeInteger(item.costPaise) || (item.costPaise ?? 0) < 0) return null
  const itemMeta = UNIT_META[item.unit]
  const productMeta = UNIT_META[item.productUnit]
  if (itemMeta.family !== productMeta.family) return null
  const baseUnits = Math.round(item.quantity * itemMeta.factor)
  return roundPaise((baseUnits * item.costPaise!) / productMeta.factor)
}

export function orderCogsPaise(order: Order): CostOfGoods {
  let cogsPaise = 0
  const missing: string[] = []
  for (const item of order.items) {
    const cost = lineCogsPaise(item)
    if (cost === null) missing.push(item.name)
    else cogsPaise += cost
  }
  return { cogsPaise, missing }
}

export interface ProfitSummary {
  salesPaise: number
  cogsPaise: number
  grossProfitPaise: number
  orders: number
  complete: boolean
  missing: string[]
}

/** Gross profit excludes tax: net sales = subtotal - discount, then subtract COGS. */
export function profitForOrders(orders: Order[]): ProfitSummary {
  let salesPaise = 0
  let cogsPaise = 0
  let count = 0
  const missing = new Set<string>()
  for (const order of orders.filter(isSale)) {
    count += 1
    salesPaise += order.subtotalPaise - order.discountPaise
    const cost = orderCogsPaise(order)
    cogsPaise += cost.cogsPaise
    for (const name of cost.missing) missing.add(name)
  }
  return {
    salesPaise,
    cogsPaise,
    grossProfitPaise: salesPaise - cogsPaise,
    orders: count,
    complete: missing.size === 0,
    missing: [...missing],
  }
}

export function profitInPeriod(orders: Order[], period: Period) {
  return profitForOrders(salesInPeriod(orders, period))
}

export function normalizeCustomerPhone(phone?: string) {
  const digits = (phone ?? "").replace(/\D/g, "")
  return digits.length > 10 ? digits.slice(-10) : digits
}

export function normalizeCustomerName(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
}

/** Phone wins when present; otherwise the normalized name identifies the customer. */
export function customerKey(name: string, phone?: string) {
  const normalizedPhone = normalizeCustomerPhone(phone)
  return normalizedPhone ? `phone:${normalizedPhone}` : `name:${normalizeCustomerName(name)}`
}

export interface CustomerBalance {
  key: string
  name: string
  phone?: string
  billedPaise: number
  paidPaise: number
  outstandingPaise: number
  invoices: string[]
  lastActivityAt: string
}

// Older receipts may have only an order reference or a customer name.
// Resolve them consistently for the invoice register, reports and history.
export function paymentOwnerResolver(invoices: Invoice[]) {
  const byInvoice = new Map(invoices.map(invoice => [invoice.id, invoice]))
  const byOrder = new Map(invoices.map(invoice => [invoice.orderId, invoice]))
  const byName = new Map<string, Invoice | null>()
  for (const invoice of invoices) {
    const name = normalizeCustomerName(invoice.customerName)
    const previous = byName.get(name)
    if (previous === undefined) byName.set(name, invoice)
    else if (previous && customerKey(previous.customerName, previous.customerPhone) !==
      customerKey(invoice.customerName, invoice.customerPhone)) byName.set(name, null)
  }
  return (payment: Payment) => {
    const linked = byInvoice.get(payment.invoiceId ?? "") ?? byOrder.get(payment.orderId ?? "")
    const owner = linked ?? (normalizeCustomerPhone(payment.customerPhone)
      ? undefined : byName.get(normalizeCustomerName(payment.customerName)))
    return { invoiceId: linked?.id, customer: owner ?? payment }
  }
}

export function customerBalances(
  invoices: Invoice[],
  payments: Payment[]
): CustomerBalance[] {
  const map = new Map<string, CustomerBalance>()
  const ensure = (name: string, phone: string | undefined, at: string) => {
    const key = customerKey(name, phone)
    const current = map.get(key)
    if (current) {
      if (new Date(at).getTime() > new Date(current.lastActivityAt).getTime()) {
        current.lastActivityAt = at
      }
      return current
    }
    const created: CustomerBalance = {
      key,
      name,
      phone,
      billedPaise: 0,
      paidPaise: 0,
      outstandingPaise: 0,
      invoices: [],
      lastActivityAt: at,
    }
    map.set(key, created)
    return created
  }

  for (const invoice of invoices) {
    const balance = ensure(invoice.customerName, invoice.customerPhone, invoice.createdAt)
    balance.billedPaise += netInvoice(invoice).totalPaise
    balance.invoices.push(invoice.number)
  }
  const resolve = paymentOwnerResolver(invoices)
  for (const payment of payments) {
    const { customer } = resolve(payment)
    const balance = ensure(customer.customerName, customer.customerPhone, payment.createdAt)
    balance.paidPaise += payment.amountPaise
  }
  return [...map.values()]
    .map((balance) => ({
      ...balance,
      outstandingPaise: balance.billedPaise - balance.paidPaise,
      invoices: [...new Set(balance.invoices)],
    }))
    .sort((a, b) => b.outstandingPaise - a.outstandingPaise)
}

export function findCustomerBalances(
  balances: CustomerBalance[],
  query: string
): CustomerBalance[] {
  const phone = normalizeCustomerPhone(query)
  const name = normalizeCustomerName(query)
  if (!name && !phone) return []
  if (phone.length >= 4) {
    const byPhone = balances.filter((entry) =>
      normalizeCustomerPhone(entry.phone).endsWith(phone)
    )
    if (byPhone.length) return byPhone
  }
  return balances.filter((entry) => {
    const entryName = normalizeCustomerName(entry.name)
    return entryName === name || entryName.includes(name) || name.includes(entryName)
  })
}

export function dailyLedger(orders: Order[], products: Product[]): DailySalesPoint[] {
  const days = new Map<string, DailySalesPoint>()
  for (let offset = 29; offset >= 0; offset--) {
    const date = new Date(Date.now()-offset*86400000)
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
    if (parts.length >= 3 && parts.at(-2) === prefix) {
      max = Math.max(max, Number(parts.at(-1)) || 0)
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

export function netInvoice(invoice:Invoice):Invoice {
  if (!invoice.credits?.length) return invoice
  const returned = new Set(invoice.credits.flatMap(c=>c.itemIds))
  const items = invoice.items.filter(i=>!returned.has(i.id))
  return {...invoice,items,...computeBill(items,invoice.taxPercent)}
}

// Older receipts may only identify a customer. Allocate those after explicit links.
export function invoiceDues(invoices:Invoice[],payments:Payment[]){
  const dues=new Map(invoices.map(i=>[i.id,netInvoice(i).totalPaise]))
  const resolve = paymentOwnerResolver(invoices)
  const unlinked=new Map<string,number>()
  for(const p of payments){
    const { invoiceId: id, customer } = resolve(p)
    if(id && dues.has(id)) dues.set(id,dues.get(id)!-p.amountPaise)
    else {
      const key = customerKey(customer.customerName, customer.customerPhone)
      unlinked.set(key,(unlinked.get(key)??0)+p.amountPaise)
    }
  }
  for(const i of [...invoices].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))){
    const key=customerKey(i.customerName,i.customerPhone)
    const amount=Math.min(Math.max(0,dues.get(i.id)!),unlinked.get(key)??0)
    dues.set(i.id,dues.get(i.id)!-amount)
    unlinked.set(key,(unlinked.get(key)??0)-amount)
  }
  return dues
}

export function nextOrderCode(orders: Order[]) {
  const max = orders.reduce((value, order) => {
    const match = /ORD-(\d+)/.exec(order.code)
    return match ? Math.max(value, Number(match[1])) : value
  }, 1000)
  return `ORD-${max + 1}`
}

