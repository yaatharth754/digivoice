import {
  billedLine,
  invoiceDues,
  netInvoice,
  paymentOwnerResolver,
  customerKey,
  itemDiscountPaise,
  lineTotalPaise,
  normalizeCustomerName,
  UNIT_META,
} from "@/lib/digivoice/billing"
import type {
  CustomerContact,
  Invoice,
  Order,
  OrderItem,
  Payment,
  Product,
  Unit,
} from "@/lib/digivoice/types"

/**
 * Customer 360 reads only immutable invoice snapshots for completed purchases.
 * Open carts are listed separately and never counted as revenue.
 */

export interface CustomerPurchaseLine {
  itemId: string
  productId?: string
  name: string
  quantity: number
  unit: Unit
  productUnit: Unit
  unitPricePaise: number
  discountPercent: number
  lineTotalPaise: number
  discountPaise: number
  netPaise: number
  billedPaise: number
}

export interface CustomerPurchase {
  invoiceId: string
  number: string
  orderId: string
  orderCode?: string
  createdAt: string
  items: CustomerPurchaseLine[]
  subtotalPaise: number
  discountPaise: number
  taxPaise: number
  totalPaise: number
  discountPercent: number
  paidPaise: number
  outstandingPaise: number
  emailStatus: Invoice["emailStatus"]
}

export interface CustomerProductStat {
  key: string
  name: string
  productId?: string
  quantity: number
  unit: Unit
  billedPaise: number
  orders: number
  lastPurchasedAt: string
}

export interface CustomerProfile {
  key: string
  name: string
  phone?: string
  email?: string
  purchases: CustomerPurchase[]
  payments: Payment[]
  products: CustomerProductStat[]
  openOrders: Order[]
  billedPaise: number
  paidPaise: number
  outstandingPaise: number
  invoiceCount: number
  totalDiscountPaise: number
  discountedInvoiceCount: number
  averageDiscountPercent: number
  averageBillPaise: number
  firstPurchaseAt?: string
  lastPurchaseAt?: string
  lastPaymentAt?: string
  lastPaymentPaise?: number
}

const activeStatuses: Order["status"][] = ["DRAFT", "ON_HOLD", "PENDING", "READY"]

const isActiveOrder = (order: Order) => activeStatuses.includes(order.status)

const newer = (a?: string, b?: string) => {
  if (!a) return b
  if (!b) return a
  return a.localeCompare(b) >= 0 ? a : b
}

const older = (a?: string, b?: string) => {
  if (!a) return b
  if (!b) return a
  return a.localeCompare(b) <= 0 ? a : b
}

function purchaseLine(item: OrderItem): CustomerPurchaseLine {
  const line = Number.isFinite(item.lineTotalPaise)
    ? item.lineTotalPaise
    : lineTotalPaise(
        item.quantity,
        item.unit,
        item.unitPricePaise,
        item.productUnit
      )
  const discount = itemDiscountPaise(item, line)
  return {
    itemId: item.id,
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
    productUnit: item.productUnit,
    unitPricePaise: item.unitPricePaise,
    discountPercent: item.fixedDiscountPaise !== undefined || item.billDiscountPercent !== undefined
      ? line > 0 ? Number(((discount / line) * 100).toFixed(2)) : 0
      : item.discountPercent,
    lineTotalPaise: line,
    discountPaise: discount,
    netPaise: line - discount,
    billedPaise: billedLine(item),
  }
}

interface MutableProfile extends Omit<CustomerProfile, "outstandingPaise"> {
  orderIds: Set<string>
  productMap: Map<string, CustomerProductStat & { orderIds: Set<string> }>
}

function ensureProfile(
  map: Map<string, MutableProfile>,
  name: string,
  phone: string | undefined,
  email: string | undefined
): MutableProfile {
  const key = customerKey(name, phone)
  const existing = map.get(key)
  if (existing) {
    if (!existing.phone && phone) existing.phone = phone
    if (!existing.email && email) existing.email = email
    return existing
  }
  const created: MutableProfile = {
    key,
    name,
    phone,
    email,
    purchases: [],
    payments: [],
    products: [],
    openOrders: [],
    billedPaise: 0,
    paidPaise: 0,
    invoiceCount: 0,
    totalDiscountPaise: 0,
    discountedInvoiceCount: 0,
    averageDiscountPercent: 0,
    averageBillPaise: 0,
    orderIds: new Set<string>(),
    productMap: new Map(),
  }
  map.set(key, created)
  return created
}

export function buildCustomerProfiles(
  invoices: Invoice[],
  payments: Payment[],
  orders: Order[],
  contacts: CustomerContact[] = []
): CustomerProfile[] {
  const map = new Map<string, MutableProfile>()
  const resolve = paymentOwnerResolver(invoices)
  const byName = (name: string) => {
    const wanted = normalizeCustomerName(name)
    return [...map.values()].find(
      (profile) => normalizeCustomerName(profile.name) === wanted
    )
  }

  const dues=invoiceDues(invoices,payments)
  for (const invoice of invoices.map(netInvoice)) {
    const profile = ensureProfile(
      map,
      invoice.customerName,
      invoice.customerPhone,
      invoice.customerEmail
    )
    const order = orders.find((entry) => entry.id === invoice.orderId)
    const items = invoice.items.map(purchaseLine)
    const paidPaise=invoice.totalPaise-dues.get(invoice.id)!
    const discountPercent =
      invoice.subtotalPaise > 0
        ? (invoice.discountPaise / invoice.subtotalPaise) * 100
        : 0
    profile.purchases.push({
      invoiceId: invoice.id,
      number: invoice.number,
      orderId: invoice.orderId,
      orderCode: order?.code,
      createdAt: invoice.createdAt,
      items,
      subtotalPaise: invoice.subtotalPaise,
      discountPaise: invoice.discountPaise,
      taxPaise: invoice.taxPaise,
      totalPaise: invoice.totalPaise,
      discountPercent,
      paidPaise,
      outstandingPaise: invoice.totalPaise - paidPaise,
      emailStatus: invoice.emailStatus,
    })
    profile.billedPaise += invoice.totalPaise
    profile.invoiceCount += 1
    profile.totalDiscountPaise += invoice.discountPaise
    if (invoice.discountPaise > 0) profile.discountedInvoiceCount += 1
    profile.orderIds.add(invoice.orderId)
    profile.firstPurchaseAt = older(profile.firstPurchaseAt, invoice.createdAt)
    profile.lastPurchaseAt = newer(profile.lastPurchaseAt, invoice.createdAt)

    for (const item of items) {
      const statKey = item.productId ?? `name:${normalizeCustomerName(item.name)}`
      const current =
        profile.productMap.get(statKey) ??
        {
          key: statKey,
          name: item.name,
          productId: item.productId,
          quantity: 0,
          unit: item.productUnit,
          billedPaise: 0,
          orders: 0,
          lastPurchasedAt: invoice.createdAt,
          orderIds: new Set<string>(),
        }
      const itemMeta = UNIT_META[item.unit]
      const unitMeta = UNIT_META[item.productUnit]
      current.quantity +=
        itemMeta && unitMeta && itemMeta.family === unitMeta.family
          ? (item.quantity * itemMeta.factor) / unitMeta.factor
          : item.quantity
      current.billedPaise += item.billedPaise
      current.orderIds.add(invoice.orderId)
      current.orders = current.orderIds.size
      current.lastPurchasedAt =
        newer(current.lastPurchasedAt, invoice.createdAt) ?? invoice.createdAt
      profile.productMap.set(statKey, current)
    }
  }

  for (const payment of payments) {
    const { customer } = resolve(payment)
    const profile = ensureProfile(map, customer.customerName, customer.customerPhone, undefined)
    profile.payments.push(payment)
    profile.paidPaise += payment.amountPaise
    profile.lastPaymentAt = newer(profile.lastPaymentAt, payment.createdAt)
    if (
      !profile.lastPaymentPaise ||
      (profile.lastPaymentAt === payment.createdAt &&
        payment.amountPaise > 0)
    ) {
      profile.lastPaymentPaise = payment.amountPaise
    }
  }

  for (const contact of contacts) ensureProfile(map, contact.name, contact.phone, contact.email)

  for (const order of orders.filter(isActiveOrder)) {
    const profile =
      (order.customerPhone ? undefined : byName(order.customerName)) ??
      ensureProfile(
        map,
        order.customerName,
        order.customerPhone,
        order.customerEmail
      )
    profile.openOrders.push(order)
    profile.orderIds.add(order.id)
  }

  return [...map.values()]
    .map<CustomerProfile>((profile) => {
      const totalSubtotal = profile.purchases.reduce(
        (sum, purchase) => sum + purchase.subtotalPaise,
        0
      )
      const products = [...profile.productMap.values()]
        .map(({ orderIds: _orderIds, ...stat }) => ({
          ...stat,
          orders: _orderIds.size,
        }))
        .sort((a, b) => b.billedPaise - a.billedPaise || b.quantity - a.quantity)
      return {
        key: profile.key,
        name: profile.name,
        phone: profile.phone,
        email: profile.email,
        purchases: profile.purchases.sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
        payments: profile.payments.sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
        products,
        openOrders: profile.openOrders.sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt)
        ),
        billedPaise: profile.billedPaise,
        paidPaise: profile.paidPaise,
        outstandingPaise: profile.billedPaise - profile.paidPaise,
        invoiceCount: profile.invoiceCount,
        totalDiscountPaise: profile.totalDiscountPaise,
        discountedInvoiceCount: profile.discountedInvoiceCount,
        averageDiscountPercent:
          totalSubtotal > 0
            ? (profile.totalDiscountPaise / totalSubtotal) * 100
            : 0,
        averageBillPaise:
          profile.invoiceCount > 0
            ? Math.round(profile.billedPaise / profile.invoiceCount)
            : 0,
        firstPurchaseAt: profile.firstPurchaseAt,
        lastPurchaseAt: profile.lastPurchaseAt,
        lastPaymentAt: profile.lastPaymentAt,
        lastPaymentPaise: profile.lastPaymentPaise,
      }
    })
    .sort((a, b) => {
      if (b.outstandingPaise !== a.outstandingPaise) {
        return b.outstandingPaise - a.outstandingPaise
      }
      return (b.lastPurchaseAt ?? "").localeCompare(a.lastPurchaseAt ?? "")
    })
}

export function findCustomerProfiles(
  profiles: CustomerProfile[],
  query: string
): CustomerProfile[] {
  const needle = normalizeCustomerName(query)
  if (!needle) return profiles
  const phoneNeedle = query.replace(/\D/g, "")
  return profiles.filter((profile) => {
    const name = normalizeCustomerName(profile.name)
    const phone = (profile.phone ?? "").replace(/\D/g, "")
    const email = (profile.email ?? "").toLowerCase()
    return (
      name.includes(needle) ||
      (phoneNeedle.length > 0 && phone.includes(phoneNeedle)) ||
      email.includes(query.toLowerCase())
    )
  })
}

export function customerOutstanding(profile: CustomerProfile) {
  return Math.max(0, profile.outstandingPaise)
}

/** A plain number, in rupees, suitable for a CSV cell. */
function rupees(paise: number) {
  return (paise / 100).toFixed(2)
}

function csvCell(value: string | number | undefined) {
  const text = value === undefined ? "" : String(value)
  // Stop spreadsheet formula injection without changing ordinary negatives.
  const guarded = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)
    ? `'${text}`
    : text
  return /[",\n\r]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
}

function csvRow(cells: (string | number | undefined)[]) {
  return cells.map(csvCell).join(",")
}

export function customerCsv(profile: CustomerProfile): string {
  const rows = [
    csvRow([
      "Customer",
      "Phone",
      "Email",
      "Invoice",
      "Order",
      "Date",
      "Items",
      "Subtotal",
      "Discount",
      "Discount %",
      "Tax",
      "Total",
      "Paid",
      "Outstanding",
      "Line discounts",
    ]),
  ]
  for (const purchase of profile.purchases) {
    rows.push(
      csvRow([
        profile.name,
        profile.phone,
        profile.email,
        purchase.number,
        purchase.orderCode,
        purchase.createdAt,
        purchase.items
          .map(
            (item) =>
              `${item.name} ${item.quantity} ${item.unit}${
                item.discountPercent ? ` (-${item.discountPercent}%)` : ""
              } net ${rupees(item.billedPaise)}`
          )
          .join("; "),
        rupees(purchase.subtotalPaise),
        rupees(purchase.discountPaise),
        purchase.discountPercent.toFixed(2),
        rupees(purchase.taxPaise),
        rupees(purchase.totalPaise),
        rupees(purchase.paidPaise),
        rupees(purchase.outstandingPaise),
        purchase.items
          .filter((item) => item.discountPercent > 0)
          .map(
            (item) =>
              `${item.name} ${item.discountPercent}% (-${rupees(item.discountPaise)})`
          )
          .join("; "),
      ])
    )
  }
  return rows.join("\r\n")
}

export function customerListCsv(profiles: CustomerProfile[]): string {
  const rows = [
    csvRow([
      "Customer",
      "Phone",
      "Email",
      "Invoices",
      "Billed",
      "Paid",
      "Outstanding",
      "Total discount",
      "Last purchase",
      "Last payment",
    ]),
  ]
  for (const profile of profiles) {
    rows.push(
      csvRow([
        profile.name,
        profile.phone,
        profile.email,
        profile.invoiceCount,
        rupees(profile.billedPaise),
        rupees(profile.paidPaise),
        rupees(profile.outstandingPaise),
        rupees(profile.totalDiscountPaise),
        profile.lastPurchaseAt,
        profile.lastPaymentAt,
      ])
    )
  }
  return rows.join("\r\n")
}

export interface RepeatLine {
  productId: string
  name: string
  quantity: number
  unit: Unit
  productUnit: Unit
  unitPricePaise: number
  costPaise?: number
  discountPercent: number
  taxPercent: number
}

export interface RepeatPreview {
  lines: RepeatLine[]
  missing: string[]
}

/**
 * Rebuild a past invoice as an editable cart. Availability and prices come
 * from the current catalogue; unavailable lines are reported, never invented.
 */
export function buildRepeatLines(
  purchase: CustomerPurchase,
  products: Product[],
  taxPercent: number
): RepeatPreview {
  const lines: RepeatLine[] = []
  const missing: string[] = []
  for (const item of purchase.items) {
    const product =
      (item.productId
        ? products.find((entry) => entry.id === item.productId)
        : undefined) ??
      products.find(
        (entry) =>
          normalizeCustomerName(entry.name) ===
            normalizeCustomerName(item.name) ||
          entry.aliases.some(
            (alias) =>
              normalizeCustomerName(alias) === normalizeCustomerName(item.name)
          )
      )
    if (!product || !product.active) {
      missing.push(item.name)
      continue
    }
    const itemMeta = UNIT_META[item.unit]
    const productMeta = UNIT_META[product.unit]
    if (!itemMeta || !productMeta || itemMeta.family !== productMeta.family) {
      missing.push(item.name)
      continue
    }
    lines.push({
      productId: product.id,
      name: product.name,
      quantity: item.quantity,
      unit: item.unit,
      productUnit: product.unit,
      unitPricePaise: product.pricePaise,
      costPaise: product.costPaise,
      discountPercent: item.discountPercent,
      taxPercent,
    })
  }
  return { lines, missing }
}
