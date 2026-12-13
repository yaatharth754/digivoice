import {stockValue} from "../digivoice/transactions"
import {lowStock, available} from "@/lib/digivoice/transactions"
import type { AppState, Product } from "@/lib/digivoice/types"
import type { Period } from "@/lib/digi-ai/types"
import {
  billedLine,
  categoryBreakdown,
  customerBalances,
  formatINR,
  inPeriod,
  pendingOrders,
  profitInPeriod,
  qtyLabel,
  revenueInPeriod,
  salesInPeriod,
  topProducts,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { detectLanguage, findProduct } from "@/lib/digivoice/parser"
import { findCustomer, customerMatches } from "@/lib/digi-ai/browser-writes"
import { buildCustomerProfiles, type CustomerPurchase } from "@/lib/digivoice/customer-360"
import { stripWakePhrase } from "@/lib/digi-ai/wake"

/**
 * Instant, grounded answers for the questions shopkeepers ask most. These skip
 * the model entirely and read the same records the screens show, so the public
 * demo answers them quickly and cannot invent a number.
 */

const QUERY =
  /\b(?:kitn[ai]|kitne|kya|kaise|kaun|kaunse?|kaunsi|how|what|which|total|batao|bata|show|dikhao|hai|hain|hui|hue|hua|summary|overview|list|give|tell|status|value|price|rate|stock|order|bill|invoice|customer|grahak|product|payment|paid|due|balances?|outstanding|task|kaam|work|pending|profit|sale|top|best|upi|cash|card|margin|gst|tax|phone|address|gstin|history|discount|chhoot|riayat|kharid)\b|बकाया/i

const ALL_TIME = /\b(?:all time|overall|ab tak|since start|everything|total business)\b/i

function periodIn(
  text: string,
  fallback: Period = "today"
): { period: Period; label: string; english: string } {
  if (ALL_TIME.test(text)) {
    return { period: "all", label: "Ab tak", english: "All time" }
  }
  if (/\b(?:yesterday|kal)\b/i.test(text)) {
    return { period: "yesterday", label: "Kal", english: "Yesterday" }
  }
  if (/\b(?:week|hafte|saptah)\b/i.test(text)) {
    return { period: "week", label: "Is hafte", english: "This week" }
  }
  if (/\b(?:month|mahine|mahina)\b/i.test(text)) {
    return { period: "month", label: "Is mahine", english: "This month" }
  }
  if (/\b(?:today|aaj)\b/i.test(text)) {
    return { period: "today", label: "Aaj", english: "Today" }
  }
  if (fallback === "all") {
    return { period: "all", label: "Ab tak", english: "All time" }
  }
  return { period: fallback, label: "Aaj", english: "Today" }
}

function pluralBills(count: number) {
  return `${count} bill${count === 1 ? "" : "s"}`
}

/** "This week's", "Today's", but "All-time" rather than "All time's". */
function possessive(label: string) {
  return label === "All time" ? "All-time" : `${label}'s`
}

function plain(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}

function paymentLabel(method: string) {
  if (method === "upi") return "UPI"
  if (method === "card") return "card"
  return "cash"
}

/** Paise value of the current stock, converting stock units to pricing units. */
function purchaseLine(purchase: CustomerPurchase) {
  const items = purchase.items
    .map(
      (item) =>
        `${item.name} ${qtyLabel(item.quantity, item.unit)}${
          item.discountPercent > 0
            ? ` (-${item.discountPercent}%, ${formatINR(item.billedPaise)})`
            : ` (${formatINR(item.billedPaise)})`
        }`
    )
    .join(", ")
  return `${purchase.number} ${purchase.createdAt.slice(0, 10)} (${items}, total ${formatINR(purchase.totalPaise)})`
}

function productSales(state: AppState, product: Product, period: Period) {
  let quantity = 0
  let revenuePaise = 0
  let bills = 0
  for (const order of salesInPeriod(state.orders, period)) {
    const matching = order.items.filter(
      (item) =>
        item.productId === product.id ||
        plain(item.name) === plain(product.name)
    )
    if (!matching.length) continue
    bills += 1
    for (const item of matching) {
      const itemMeta = UNIT_META[item.unit]
      const unitMeta = UNIT_META[item.productUnit]
      quantity +=
        itemMeta && unitMeta
          ? (item.quantity * itemMeta.factor) / unitMeta.factor
          : item.quantity
      revenuePaise += billedLine(item)
    }
  }
  return { quantity, revenuePaise, bills }
}

export function resolveBrowserRead(
  transcript: string,
  state: AppState
): { message: string } | null {
  const text = stripWakePhrase(transcript)
  if (!text) return null
  if (!QUERY.test(text) && text.split(/\s+/).length > 4) return null
  const english = detectLanguage(text) === "English"
  const customer = findCustomer(text, state)
  const candidates = customerMatches(text, state)
  if (candidates.length > 1) {
    return {
      message: english
        ? `I found more than one customer: ${candidates.join(", ")}. Which one do you mean?`
        : `Ek se zyada customer mile: ${candidates.join(", ")}. Aap kaunse wale ki baat kar rahe hain?`,
    }
  }

  // One-line business summary used by the chip of the same name.
  if (/\b(?:summary|overview)\b/i.test(text)) {
    const revenue = revenueInPeriod(state.orders, "today")
    const pending = pendingOrders(state.orders).length
    const low = state.products.filter(
      (product) => lowStock(product)
    ).length
    const dues = customerBalances(state.invoices, state.payments)
      .filter((balance) => balance.outstandingPaise > 0)
      .reduce((sum, balance) => sum + balance.outstandingPaise, 0)
    return {
      message: english
        ? `Today: ${formatINR(revenue)}, ${pending} pending orders, ${low} low-stock items, ${formatINR(dues)} in dues.`
        : `Aaj: ${formatINR(revenue)}, ${pending} order pending, ${low} low-stock items, ${formatINR(dues)} baaki.`,
    }
  }

  // Shop identity and contact details. Customer-specific "phone" questions are
  // excluded because they belong to the customer branch below.
  if (
    !customer &&
    (/\b(?:gstin|gst number|gst no|tax number)\b/i.test(text) ||
      /\b(?:shop|store|dukaan)\b.*\b(?:address|pata|location)\b/i.test(text) ||
      /\b(?:shop|store|dukaan)\b.*\b(?:phone|number|contact)\b/i.test(text) ||
      /\bupi\s*(?:id|address)\b/i.test(text) ||
      /\b(?:shop|store|dukaan)\b.*\bupi\b/i.test(text) ||
      /\b(?:owner|malik)\b/i.test(text))
  ) {
    const shop = state.shop
    if (/\b(?:gstin|gst number|gst no|tax number)\b/i.test(text)) {
      return {
        message: english
          ? `GSTIN: ${shop.gstin || "not set"}.`
          : `GSTIN: ${shop.gstin || "set nahi hai"}.`,
      }
    }
    if (
      /\bupi\s*(?:id|address)\b/i.test(text) ||
      /\b(?:shop|store|dukaan)\b.*\bupi\b/i.test(text)
    ) {
      return {
        message: english
          ? `UPI ID: ${shop.upiId || "not set"}.`
          : `UPI ID: ${shop.upiId || "set nahi hai"}.`,
      }
    }
    if (/\b(?:owner|malik)\b/i.test(text)) {
      return {
        message: english
          ? `${shop.name} is owned by ${shop.ownerName || "the owner"}.`
          : `${shop.name} ke malik ${shop.ownerName || "owner"} hain.`,
      }
    }
    if (/\b(?:address|pata|location)\b/i.test(text)) {
      return {
        message: english
          ? `Shop address: ${shop.address || "not set"}.`
          : `Dukaan ka pata: ${shop.address || "set nahi hai"}.`,
      }
    }
    return {
      message: english
        ? `Shop phone: ${shop.phone || "not set"}.`
        : `Dukaan ka phone: ${shop.phone || "set nahi hai"}.`,
    }
  }

  // How many products, customers or orders exist.
  if (/\b(?:kitne|how many)\s+(?:products?|items?)\b/i.test(text)) {
    const count = state.products.filter((product) => product.active).length
    return {
      message: english
        ? `The shop has ${count} active products.`
        : `Shop mein ${count} active products hain.`,
    }
  }
  if (
    /\b(?:kitne|how many)\s+(?:customers?|grahak|buyers?)\b/i.test(text) &&
    !/\b(?:due|dues|baaki|baki|udhaar|outstanding|owe|owes)\b/i.test(text)
  ) {
    const count = customerBalances(state.invoices, state.payments).length
    return {
      message: english
        ? `The shop has ${count} customers on record.`
        : `Shop mein ${count} customers ke records hain.`,
    }
  }
  if (/\b(?:kitne|how many)\s+(?:orders?)\b/i.test(text)) {
    return {
      message: english
        ? `There are ${state.orders.length} orders in total.`
        : `Total ${state.orders.length} orders hain.`,
    }
  }
  if (/\b(?:kitne|how many)\s+(?:invoices?)\b/i.test(text)) {
    return {
      message: english
        ? `There are ${state.invoices.length} invoices in total.`
        : `Total ${state.invoices.length} invoices hain.`,
    }
  }

  // Products in one category.
  const category = text.match(
    /\b(dairy|vegetables?|fruits?|snacks?|beverages?|staples?|household|personal care|bakery)\b/i
  )
  if (
    category &&
    /\b(?:kaunse?|kaun|which|list|products?|items?|hain|what)\b/i.test(text)
  ) {
    const wanted = category[1].toLowerCase().replace(/s$/, "")
    const items = state.products
      .filter(
        (product) =>
          product.active &&
          product.category.toLowerCase().replace(/s$/, "") === wanted
      )
      .slice(0, 12)
    if (!items.length) {
      return {
        message: english
          ? `No active products are listed under ${category[1]}.`
          : `${category[1]} mein koi active product nahi hai.`,
      }
    }
    const list = items
      .map(
        (product) =>
          `${product.name} (${qtyLabel(available(product), product.stockUnit)})`
      )
      .join(", ")
    return {
      message: english
        ? `${category[1]} has: ${list}.`
        : `${category[1]} mein: ${list}.`,
    }
  }

  // An exact order or invoice lookup.
  const code = text.match(/\b(?:ORD|INV)-[A-Za-z0-9-]+\b/i)?.[0]
  if (code) {
    const order = state.orders.find(
      (entry) => entry.code.toLowerCase() === code.toLowerCase()
    )
    if (order) {
      return {
        message: english
          ? `${order.code} is ${order.status.toLowerCase()} for ${order.customerName}, total ${formatINR(order.totalPaise)}, ${order.items.length} item${order.items.length === 1 ? "" : "s"}.`
          : `${order.code} ${order.status.toLowerCase()} hai, customer ${order.customerName}, total ${formatINR(order.totalPaise)}, ${order.items.length} item.`,
      }
    }
    const invoice = state.invoices.find(
      (entry) => entry.number.toLowerCase() === code.toLowerCase()
    )
    if (invoice) {
      return {
        message: english
          ? `${invoice.number} is for ${invoice.customerName}, total ${formatINR(invoice.totalPaise)} including ${formatINR(invoice.taxPaise)} tax, email ${invoice.emailStatus.toLowerCase()}.`
          : `${invoice.number} customer ${invoice.customerName} ke liye hai, total ${formatINR(invoice.totalPaise)} (tax ${formatINR(invoice.taxPaise)}), email ${invoice.emailStatus.toLowerCase()}.`,
      }
    }
    return {
      message: english
        ? `I could not find ${code} in your records.`
        : `${code} aapke records mein nahi mila.`,
    }
  }

  // The latest order or invoice, when no customer is named.
  if (
    !customer &&
    /\b(?:last|latest|recent)\b/i.test(text) &&
    /\b(?:order|bill|invoice)\b/i.test(text)
  ) {
    if (/\b(?:bill|invoice)\b/i.test(text) && state.invoices.length) {
      const invoice = [...state.invoices].sort((a, b) =>
        (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
      )[0]
      return {
        message: english
          ? `Latest invoice ${invoice.number} is for ${invoice.customerName}, ${formatINR(invoice.totalPaise)}.`
          : `Latest invoice ${invoice.number} customer ${invoice.customerName} ke liye, ${formatINR(invoice.totalPaise)}.`,
      }
    }
    if (state.orders.length) {
      const order = [...state.orders].sort((a, b) =>
        (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
      )[0]
      return {
        message: english
          ? `Latest order ${order.code} is ${order.status.toLowerCase()} for ${order.customerName}, ${formatINR(order.totalPaise)}.`
          : `Latest order ${order.code} ${order.status.toLowerCase()} hai, customer ${order.customerName}, ${formatINR(order.totalPaise)}.`,
      }
    }
  }

  // A specific product's price, stock, sales, cost or margin. Only an exact
  // name or alias may trigger this branch: the fuzzy spoken fallback can map an
  // ordinary word like "sale" to a product like "Salt".
  const match = findProduct(text, state.products)
  if (match.product && !match.fuzzy) {
    const product = match.product
    const asksPrice =
      /\b(?:price|rate|daam|dam|mrp|keemat|how much)\b|\bkitne\s+(?:ka|ki)\b/i.test(
        text
      )
    const asksStock =
      /\b(?:stock|available|remaining|bacha|bache|how many)\b|\bkitn[aei]\s+hai\b/i.test(
        text
      )
    const asksSales =
      /\b(?:sold|sell|bika|bikta|becha|sales?|performance|movement)\b/i.test(text)
    const asksMargin = /\b(?:margin|munafa|profit|cost)\b/i.test(text)
    const asksCategory = /\b(?:category|department|section)\b/i.test(text)
    const asksHsn = /\b(?:hsn|hsn code)\b/i.test(text)

    if (asksPrice || asksStock) {
      const price = `${formatINR(product.pricePaise)} per ${product.unit}`
      const stock = qtyLabel(available(product), product.stockUnit)
      if (asksPrice && asksStock) {
        return {
          message: english
            ? `${product.name} is ${price}, with ${stock} in stock.`
            : `${product.name} ${price} hai, aur stock ${stock} hai.`,
        }
      }
      if (asksPrice) {
        return {
          message: english
            ? `${product.name} is ${price}.`
            : `${product.name} ka price ${price} hai.`,
        }
      }
      return {
        message: english
          ? `${product.name} has ${stock} in stock.`
          : `${product.name} ka stock ${stock} hai.`,
      }
    }
    if (asksMargin) {
      if (
        typeof product.costPaise === "number" &&
        Number.isFinite(product.costPaise) &&
        product.pricePaise > 0
      ) {
        const marginPaise = product.pricePaise - product.costPaise
        const percent = Math.round((marginPaise / product.pricePaise) * 1000) / 10
        return {
          message: english
            ? `${product.name}: price ${formatINR(product.pricePaise)}, cost ${formatINR(product.costPaise)}, margin ${formatINR(marginPaise)} per ${product.unit} (${percent}%).`
            : `${product.name}: price ${formatINR(product.pricePaise)}, cost ${formatINR(product.costPaise)}, margin ${formatINR(marginPaise)} per ${product.unit} (${percent}%).`,
        }
      }
      return {
        message: english
          ? `No cost is saved for ${product.name}, so its margin cannot be calculated.`
          : `${product.name} ka cost saved nahi hai, isliye margin nahi nikal sakta.`,
      }
    }
    if (asksCategory) {
      return {
        message: english
          ? `${product.name} is in ${product.category || "Other"}.`
          : `${product.name} ${product.category || "Other"} category mein hai.`,
      }
    }
    if (asksHsn) {
      return {
        message: english
          ? `${product.name} has HSN ${product.hsn || "not set"}.`
          : `${product.name} ka HSN ${product.hsn || "set nahi hai"}.`,
      }
    }
    if (asksSales) {
      const askedPeriod = ALL_TIME.test(text) || !/\b(?:today|aaj|yesterday|kal|week|hafte|month|mahine)\b/i.test(text)
      const { period, label, english: englishLabel } = periodIn(
        text,
        askedPeriod ? "all" : "today"
      )
      const total = productSales(state, product, period)
      if (!total.bills) {
        return {
          message: english
            ? `${product.name} has no completed sales ${englishLabel === "All time" ? "yet" : englishLabel.toLowerCase()}.`
            : `${product.name} ki koi sale ${label} complete nahi hui.`,
        }
      }
      return {
        message: english
          ? `${product.name} sold ${qtyLabel(total.quantity, product.unit)} across ${pluralBills(total.bills)} for ${formatINR(total.revenuePaise)} ${englishLabel.toLowerCase()}.`
          : `${label} ${product.name} ${qtyLabel(total.quantity, product.unit)} bika, ${pluralBills(total.bills)} mein ${formatINR(total.revenuePaise)} ki sale.`,
      }
    }
  }

  // A customer's completed purchases, discounts, products, payments or
  // balance. Completed history comes from immutable invoices only; open carts
  // are never counted as purchases.
  if (customer) {
    const profile = buildCustomerProfiles(
      state.invoices,
      state.payments,
      state.orders
    ).find((entry) => entry.name === customer)
    const balance = customerBalances(state.invoices, state.payments).find(
      (row) => row.name === customer
    )
    const wantsDiscounts =
      /\b(?:discounts?|chhoot|chhut|riayat|percent off|pratishat)\b/i.test(text)
    const wantsHistory =
      /\b(?:history|last order|purchases?|bought|buy|kharid\w*|kharida|kharide|liya|liye)\b/i.test(
        text
      )
    const wantsProducts =
      /\b(?:frequent|favourite|favorite|most bought|usually)\b/i.test(text) ||
      (/\b(?:products?|items?)\b/i.test(text) &&
        /\b(?:buy|bought|kharid|purchase|order)\b/i.test(text))

    if (wantsDiscounts) {
      if (!profile || profile.invoiceCount === 0) {
        return {
          message: english
            ? `${customer} has no completed purchases, so there is no discount history.`
            : `${customer} ki koi complete purchase nahi hai, isliye discount history nahi hai.`,
        }
      }
      if (profile.discountedInvoiceCount === 0) {
        return {
          message: english
            ? `${customer} has ${pluralBills(profile.invoiceCount)} and no line discounts.`
            : `${customer} ke ${profile.invoiceCount} bill hain, koi line discount nahi.`,
        }
      }
      const discounted = profile.purchases
        .filter((purchase) => purchase.items.some((item) => item.discountPercent > 0))
        .slice(0, 3)
        .map((purchase) => {
          const lines = purchase.items
            .filter((item) => item.discountPercent > 0)
            .map(
              (item) =>
                `${item.name} ${item.discountPercent}% (-${formatINR(item.discountPaise)})`
            )
            .join(", ")
          return `${purchase.number}: ${lines}`
        })
        .join("; ")
      return {
        message: english
          ? `${customer}: ${formatINR(profile.totalDiscountPaise)} total discount across ${pluralBills(profile.discountedInvoiceCount)} (average ${profile.averageDiscountPercent.toFixed(1)}%). Recent: ${discounted}.`
          : `${customer}: ${pluralBills(profile.discountedInvoiceCount)} par total ${formatINR(profile.totalDiscountPaise)} discount (average ${profile.averageDiscountPercent.toFixed(1)}%). Recent: ${discounted}.`,
      }
    }

    if (wantsHistory) {
      if (!profile || profile.invoiceCount === 0) {
        const open = profile?.openOrders.length ?? 0
        return {
          message: english
            ? `${customer} has no completed purchases${open ? ` (${open} open cart${open === 1 ? "" : "s"})` : ""}.`
            : `${customer} ki koi complete purchase nahi hai${open ? ` (${open} open cart)` : ""}.`,
        }
      }
      if (/\b(?:history|purchases?)\b/i.test(text)) {
        const recent = profile.purchases
          .slice(0, 3)
          .map(purchaseLine)
          .join("; ")
        return {
          message: english
            ? `${customer}'s completed purchases (${pluralBills(profile.invoiceCount)}, ${formatINR(profile.billedPaise)}): ${recent}.`
            : `${customer} ki completed purchases (${profile.invoiceCount} bill, ${formatINR(profile.billedPaise)}): ${recent}.`,
        }
      }
      const last = profile.purchases[0]
      return {
        message: english
          ? `${customer}'s last purchase ${purchaseLine(last)}.`
          : `${customer} ki last purchase ${purchaseLine(last)}.`,
      }
    }

    if (wantsProducts) {
      if (!profile || profile.products.length === 0) {
        return {
          message: english
            ? `${customer} has no completed purchases yet.`
            : `${customer} ki koi complete purchase nahi hai.`,
        }
      }
      const list = profile.products
        .slice(0, 5)
        .map(
          (product) =>
            `${product.name} ${qtyLabel(product.quantity, product.unit)} across ${product.orders} order${product.orders === 1 ? "" : "s"}`
        )
        .join("; ")
      return {
        message: english
          ? `${customer}'s frequent products: ${list}.`
          : `${customer} ke frequent products: ${list}.`,
      }
    }

    if (/\b(?:phone|mobile|number|contact)\b/i.test(text) && profile?.phone) {
      return {
        message: english
          ? `${customer}'s phone number is ${profile.phone}.`
          : `${customer} ka phone number ${profile.phone} hai.`,
      }
    }
    if (
      /\b(?:last payment|paid|payment|jama)\b/i.test(text) &&
      !/\b(?:pending|due|baaki|outstanding)\b/i.test(text)
    ) {
      const payments = (profile?.payments ?? [])
        .slice()
        .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
      if (payments.length) {
        const payment = payments[0]
        return {
          message: english
            ? `${customer}'s last payment was ${formatINR(payment.amountPaise)} by ${paymentLabel(payment.method)}.`
            : `${customer} ka last payment ${formatINR(payment.amountPaise)} ${paymentLabel(payment.method)} se tha.`,
        }
      }
      return {
        message: english
          ? `${customer} has no payments recorded.`
          : `${customer} ka koi payment record nahi hai.`,
      }
    }
    if (
      balance &&
      /\b(?:total|billed|purchase|kharid|spent|kharch|business)\b/i.test(text)
    ) {
      return {
        message: english
          ? `${customer}: ${formatINR(balance.billedPaise)} billed, ${formatINR(balance.paidPaise)} paid, ${formatINR(Math.max(0, balance.outstandingPaise))} outstanding across ${profile?.invoiceCount ?? 0} invoice${(profile?.invoiceCount ?? 0) === 1 ? "" : "s"}.`
          : `${customer}: ${formatINR(balance.billedPaise)} ka bill, ${formatINR(balance.paidPaise)} paid, ${formatINR(Math.max(0, balance.outstandingPaise))} baaki, ${profile?.invoiceCount ?? 0} invoice.`,
      }
    }
  }

  // Product with the best margin percentage.
  if (
    /\b(?:margin|munafa)\b/i.test(text) &&
    /\b(?:best|highest|most|sabse|top)\b/i.test(text) &&
    /\b(?:products?|items?)\b/i.test(text)
  ) {
    const ranked = state.products
      .filter(
        (product) =>
          product.active &&
          typeof product.costPaise === "number" &&
          Number.isFinite(product.costPaise) &&
          product.pricePaise > 0
      )
      .map((product) => {
        const marginPaise = product.pricePaise - (product.costPaise ?? 0)
        return {
          product,
          marginPaise,
          percent: Math.round((marginPaise / product.pricePaise) * 1000) / 10,
        }
      })
      .sort((a, b) => b.percent - a.percent || b.marginPaise - a.marginPaise)
      .slice(0, 3)
    if (!ranked.length) {
      return {
        message: english
          ? "No product has a saved cost, so margins cannot be compared."
          : "Kisi product ka cost saved nahi hai, isliye margin compare nahi kar sakta.",
      }
    }
    const list = ranked
      .map(
        (entry) =>
          `${entry.product.name} ${entry.percent}% (${formatINR(entry.marginPaise)} per ${entry.product.unit})`
      )
      .join("; ")
    return {
      message: english
        ? `Best product margins: ${list}.`
        : `Sabse best margin: ${list}.`,
    }
  }

  // Top products, by revenue by default or by quantity when explicitly asked.
  if (
    /\b(?:top|best|most|sabse|highest)\b/i.test(text) &&
    /\b(?:products?|items?|sell|sold|bika|bikta|becha)\b/i.test(text) &&
    !/\b(?:stock|inventory|margin|munafa|profit|cost)\b/i.test(text)
  ) {
    const { period, label, english: englishLabel } = periodIn(text)
    const requested = Number(text.match(/\btop\s*(\d+)\b/i)?.[1] ?? 1)
    const limit = Math.min(Math.max(requested, 1), 5)
    const byQuantity =
      /\b(?:quantity|qty|most sold|sabse zyada bika|kitna bika)\b/i.test(text) &&
      !/\b(?:revenue|value|amount|rupaye)\b/i.test(text)
    const ranked = topProducts(state.orders, period, 50)
    if (byQuantity) ranked.sort((a, b) => b.quantity - a.quantity)
    const top = ranked.slice(0, limit)
    if (!top.length) {
      return {
        message: english
          ? `${englishLabel} has no completed sales yet.`
          : `${label} koi sale complete nahi hui.`,
      }
    }
    if (limit === 1) {
      const best = top[0]
      return {
        message: english
          ? `${possessive(englishLabel)} top product is ${best.name}: ${qtyLabel(best.quantity, best.unit)}, ${formatINR(best.revenuePaise)} in sales.`
          : `${label} ka top product ${best.name} hai: ${qtyLabel(best.quantity, best.unit)}, ${formatINR(best.revenuePaise)} ki sale.`,
      }
    }
    const list = top
      .map(
        (entry, index) =>
          `${index + 1}) ${entry.name} ${qtyLabel(entry.quantity, entry.unit)} ${formatINR(entry.revenuePaise)}`
      )
      .join("; ")
    return {
      message: english
        ? `${possessive(englishLabel)} top products: ${list}.`
        : `${label} ke top products: ${list}.`,
    }
  }

  // Top categories.
  if (
    /\b(?:top|best|most|sabse|highest)\b/i.test(text) &&
    /\b(?:categor(?:y|ies)|department|section)\b/i.test(text)
  ) {
    const { period, label, english: englishLabel } = periodIn(text)
    const top = categoryBreakdown(state.products, state.orders, period)
      .slice(0, 3)
      .map((entry) => `${entry.name} ${formatINR(Math.round(entry.amount * 100))}`)
    return {
      message: top.length
        ? english
          ? `${possessive(englishLabel)} top categories: ${top.join("; ")}.`
          : `${label} ki top categories: ${top.join("; ")}.`
        : english
          ? `${englishLabel} has no completed sales yet.`
          : `${label} koi sale complete nahi hui.`,
    }
  }

  // Top customers by billed amount.
  if (
    /\b(?:top|best|most|biggest|sabse|highest)\b/i.test(text) &&
    /\b(?:customers?|grahak|buyer|kharidar)\b/i.test(text)
  ) {
    const requested = Number(text.match(/\btop\s*(\d+)\b/i)?.[1] ?? 3)
    const limit = Math.min(Math.max(requested, 1), 5)
    const top = customerBalances(state.invoices, state.payments)
      .filter((balance) => balance.billedPaise > 0)
      .sort((a, b) => b.billedPaise - a.billedPaise)
      .slice(0, limit)
    if (!top.length) {
      return { message: english ? "No customer purchases yet." : "Abhi koi customer purchase nahi hai." }
    }
    const list = top
      .map(
        (balance, index) =>
          `${index + 1}) ${balance.name} ${formatINR(balance.billedPaise)}`
      )
      .join("; ")
    return {
      message: english
        ? `Top customers by purchases: ${list}.`
        : `Sabse zyada kharidne wale customers: ${list}.`,
    }
  }

  // Payments received by method.
  if (
    !customer &&
    /\b(?:cash|upi|card|online|payments?|paid|pay|received|collection|jama)\b/i.test(
      text
    ) &&
    !/\b(?:pending|due|baaki|outstanding|profit|sale)\b/i.test(text)
  ) {
    const { period, label, english: englishLabel } = periodIn(text)
    const wanted: string[] = []
    if (/\bcash\b/i.test(text)) wanted.push("cash")
    if (/\bupi\b/i.test(text)) wanted.push("upi")
    if (/\b(?:card|online)\b/i.test(text)) wanted.push("card")
    const payments = state.payments
      .filter((payment) => inPeriod(payment.createdAt, period))
      .filter(
        (payment) =>
          !wanted.length ||
          wanted.includes(payment.method) ||
          (wanted.includes("card") && !["cash", "upi"].includes(payment.method))
      )
    if (!payments.length) {
      return {
        message: english
          ? `${englishLabel} has no matching payments recorded.`
          : `${label} koi matching payment record nahi hai.`,
      }
    }
    if (/\b(?:who|kaun|kisne)\b/i.test(text)) {
      const recent = [...payments]
        .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
        .slice(0, 5)
        .map(
          (payment) =>
            `${payment.customerName} ${formatINR(payment.amountPaise)} (${paymentLabel(payment.method)})`
        )
        .join("; ")
      return {
        message: english
          ? `${possessive(englishLabel)} payments: ${recent}.`
          : `${label} ke payments: ${recent}.`,
      }
    }
    const methods = new Map<string, { amount: number; count: number }>()
    for (const payment of payments) {
      const key = paymentLabel(payment.method)
      const current = methods.get(key) ?? { amount: 0, count: 0 }
      current.amount += payment.amountPaise
      current.count += 1
      methods.set(key, current)
    }
    const total = payments.reduce((sum, payment) => sum + payment.amountPaise, 0)
    const breakdown = [...methods.entries()]
      .map(([name, value]) => `${name} ${formatINR(value.amount)} (${value.count})`)
      .join("; ")
    return {
      message: english
        ? `${possessive(englishLabel)} receipts: ${formatINR(total)} across ${payments.length} payment${payments.length === 1 ? "" : "s"}. ${breakdown}.`
        : `${label} ki receipt ${formatINR(total)} hai, ${payments.length} payment. ${breakdown}.`,
    }
  }

  // Bill count for a period, including the sale value when both are asked.
  if (
    /\b(?:bills?|invoices?)\b/i.test(text) &&
    /\b(?:kitne|how many|count|number)\b/i.test(text)
  ) {
    const { period, label, english: englishLabel } = periodIn(text)
    const count = salesInPeriod(state.orders, period).length
    const wantsSales = /\b(?:sale|sales|revenue|turnover|kamai)\b/i.test(text)
    if (wantsSales) {
      const revenue = revenueInPeriod(state.orders, period)
      return {
        message: english
          ? `${englishLabel}'s sales are ${formatINR(revenue)} across ${pluralBills(count)}.`
          : `${label} ki sale ${formatINR(revenue)} hai, ${count} bill bane.`,
      }
    }
    return {
      message: english
        ? `${englishLabel} has ${pluralBills(count)}.`
        : `${label} ${count} bill bane.`,
    }
  }

  // Sales, revenue, profit, margin, tax, average and highest bill.
  if (
    /\b(?:sale|sales|revenue|turnover|becha|bech|kamai|profit|munafa|margin|tax|gst|average|avg)\b/i.test(
      text
    ) ||
    (/\b(?:highest|biggest|largest|max)\b/i.test(text) &&
      /\b(?:bill|invoice)\b/i.test(text))
  ) {
    const { period, label, english: englishLabel } = periodIn(text)
    const sales = salesInPeriod(state.orders, period)
    const revenue = revenueInPeriod(state.orders, period)
    const asksTax = /\b(?:tax|gst)\b/i.test(text)
    const asksAverage = /\b(?:average|avg|per bill|ausat)\b/i.test(text)
    const asksHighest = /\b(?:highest|biggest|largest|max)\b/i.test(text)
    const asksMargin = /\b(?:margin|percent|percentage)\b/i.test(text)

    if (asksTax) {
      const taxPaise = sales.reduce((sum, order) => sum + order.taxPaise, 0)
      return {
        message: english
          ? `${possessive(englishLabel)} tax collected is ${formatINR(taxPaise)} across ${pluralBills(sales.length)}.`
          : `${label} ka tax ${formatINR(taxPaise)} hai (${sales.length} bill).`,
      }
    }
    if (asksAverage) {
      if (!sales.length) {
        return {
          message: english
            ? `${englishLabel} has no completed sales yet.`
            : `${label} koi sale complete nahi hui.`,
        }
      }
      const average = Math.round(revenue / sales.length)
      return {
        message: english
          ? `${possessive(englishLabel)} average bill is ${formatINR(average)} across ${pluralBills(sales.length)}.`
          : `${label} ka average bill ${formatINR(average)} hai (${sales.length} bill).`,
      }
    }
    if (asksHighest && /\b(?:bill|invoice|sale)\b/i.test(text)) {
      if (!sales.length) {
        return {
          message: english
            ? `${englishLabel} has no completed sales yet.`
            : `${label} koi sale complete nahi hui.`,
        }
      }
      const highest = [...sales].sort((a, b) => b.totalPaise - a.totalPaise)[0]
      return {
        message: english
          ? `${possessive(englishLabel)} highest bill is ${highest.code} for ${highest.customerName}, ${formatINR(highest.totalPaise)}.`
          : `${label} ka highest bill ${highest.code} hai, customer ${highest.customerName}, ${formatINR(highest.totalPaise)}.`,
      }
    }
    if (asksMargin) {
      const profit = profitInPeriod(state.orders, period)
      if(!profit.complete)return {message:"Missing costs for "+profit.missing.join(", ")}
      if (!sales.length) {
        return {
          message: english
            ? `${englishLabel} has no completed sales yet.`
            : `${label} koi sale complete nahi hui.`,
        }
      }
      if(!profit.salesPaise)return {message:"No net sales in this period."}
      const percent = Math.round((profit.grossProfitPaise / profit.salesPaise) * 1000) / 10
      return {
        message: english
          ? `${possessive(englishLabel)} gross margin is ${percent}%: ${formatINR(profit.grossProfitPaise)} profit on ${formatINR(profit.salesPaise)} net sales.`
          : `${label} ka gross margin ${percent}% hai: ${formatINR(profit.salesPaise)} sale par ${formatINR(profit.grossProfitPaise)} profit.`,
      }
    }
    if (/\b(?:profit|munafa|kamai)\b/i.test(text)) {
      const profit = profitInPeriod(state.orders, period)
      if(!profit.complete)return {message:"Missing costs for "+profit.missing.join(", ")}
      if (english) {
        return {
          message:
            profit.grossProfitPaise === 0 && profit.orders === 0
              ? `${englishLabel} has no completed sales yet.`
              : `${possessive(englishLabel)} gross profit is ${formatINR(profit.grossProfitPaise)} across ${pluralBills(profit.orders)}.`,
        }
      }
      return {
        message:
          profit.grossProfitPaise === 0 && profit.orders === 0
            ? `${label} koi sale complete nahi hui.`
            : `${label} ka gross profit ${profit.complete?formatINR(profit.grossProfitPaise):"unknown"} hai (${profit.orders} bill).`,
      }
    }
    if (english) {
      return {
        message: sales.length
          ? `${possessive(englishLabel)} sale is ${formatINR(revenue)} across ${pluralBills(sales.length)}.`
          : `${englishLabel} has no completed sales yet.`,
      }
    }
    return {
      message: sales.length
        ? `${label} ki sale ${formatINR(revenue)} hai (${sales.length} bill).`
        : `${label} koi sale complete nahi hui.`,
    }
  }

  // Outstanding dues, optionally for one customer.
  if (
    /\b(?:dues?|udhaar|udhar|baaki|baki|bakaya|outstanding|balances?|owed|owe|owes|owing)\b|बकाया/i.test(
      text
    )
  ) {
    const balances = customerBalances(state.invoices, state.payments).filter(
      (balance) => balance.outstandingPaise > 0
    )
    if (customer) {
      const row = balances.find((balance) => balance.name === customer)
      const amount = row?.outstandingPaise ?? 0
      return {
        message: english
          ? amount
            ? `${customer} owes ${formatINR(amount)}.`
            : `${customer} has nothing outstanding.`
          : amount
            ? `${customer} ka ${formatINR(amount)} baaki hai.`
            : `${customer} ka kuch baaki nahi hai.`,
      }
    }
    if (/\b(?:kitne|how many)\b/i.test(text)) {
      return {
        message: english
          ? `${balances.length} customer${balances.length === 1 ? "" : "s"} owe money, ${formatINR(balances.reduce((sum, balance) => sum + balance.outstandingPaise, 0))} in total.`
          : `${balances.length} customers ka paisa baaki hai, total ${formatINR(balances.reduce((sum, balance) => sum + balance.outstandingPaise, 0))}.`,
      }
    }
    const total = balances.reduce(
      (sum, balance) => sum + balance.outstandingPaise,
      0
    )
    const top = balances
      .sort((a, b) => b.outstandingPaise - a.outstandingPaise)
      .slice(0, 3)
    if (english) {
      return {
        message: total
          ? `${formatINR(total)} is outstanding across ${balances.length} customer${balances.length === 1 ? "" : "s"}. Biggest: ${top.map((row) => `${row.name} ${formatINR(row.outstandingPaise)}`).join(", ")}.`
          : "No customer has anything outstanding.",
      }
    }
    return {
      message: total
        ? `Total ${formatINR(total)} baaki hai ${balances.length} customers se. Sabse zyada: ${top.map((row) => `${row.name} ${formatINR(row.outstandingPaise)}`).join(", ")}.`
        : "Kisi customer ka kuch baaki nahi hai.",
    }
  }

  // Stock value and stock ranking.
  if (/\b(?:stock|inventory)\s+(?:value|worth)|maal\s+ki\s+value\b/i.test(text)) {
    const active = state.products.filter((product) => product.active)
    const retail = active.reduce(
      (sum, product) => sum + (stockValue(product,false)??0),
      0
    )
    if(active.some(p=>stockValue(p,true)===null))return {message:"Retail value "+formatINR(retail)+". Some purchase costs are missing."}
    const cost = active.reduce(
      (sum, product) => sum + (stockValue(product,true)??0),
      0
    )
    return {
      message: english
        ? `Stock value: ${formatINR(retail)} at retail, ${formatINR(cost)} at cost, across ${active.length} active products.`
        : `Stock value: retail ${formatINR(retail)}, cost ${formatINR(cost)}, ${active.length} active products.`,
    }
  }
  if (
    /\b(?:most|highest|sabse zyada)\b/i.test(text) &&
    /\bstock\b/i.test(text)
  ) {
    const top = [...state.products]
      .filter((product) => product.active)
      .sort((a, b) => available(b) - available(a))
      .slice(0, 3)
    if (!top.length) {
      return { message: english ? "No active products." : "Koi active product nahi hai." }
    }
    return {
      message: english
        ? `Most stock: ${top.map((product) => `${product.name} (${qtyLabel(available(product), product.stockUnit)})`).join(", ")}.`
        : `Sabse zyada stock: ${top.map((product) => `${product.name} (${qtyLabel(available(product), product.stockUnit)})`).join(", ")}.`,
    }
  }

  // Low stock first, because "khatam hone wala" means nearly empty.
  if (
    /\b(?:low stock|stock kam|khatam hone|hone wala|reorder|jaldi khatam)\b/i.test(
      text
    )
  ) {
    const low = state.products
      .filter((product) => lowStock(product))
      .sort((a, b) => available(a) - available(b))
      .slice(0, 8)
    if (!low.length) {
      return {
        message: english
          ? "Every product is above the low-stock line."
          : "Har product ka stock theek hai.",
      }
    }
    const list = low
      .map(
        (product) =>
          `${product.name} (${available(product)} ${product.stockUnit})`
      )
      .join(", ")
    return {
      message: english ? `Low stock: ${list}.` : `Stock kam hai: ${list}.`,
    }
  }

  // Out of stock is different from nearly empty.
  if (
    /\b(?:out of stock|zero stock|stock khatam|khatm|khatam hai|nahi bacha)\b/i.test(
      text
    )
  ) {
    const empty = state.products.filter(
      (product) => product.active && available(product) <= 0
    )
    return {
      message: empty.length
        ? english
          ? `Out of stock: ${empty.map((product) => product.name).join(", ")}.`
          : `Stock khatam: ${empty.map((product) => product.name).join(", ")}.`
        : english
          ? "No product is fully out of stock."
          : "Koi product pura khatam nahi hai.",
    }
  }

  // Pending orders, plus open tasks when the question says "kaam" or "work".
  if (
    /\b(?:pending|queue|open order)\b/i.test(text) ||
    (/\borders?\b/i.test(text) &&
      /\b(?:kitne|kaunse?|kaun|how many|list|bache|baki)\b/i.test(text))
  ) {
    const pending = pendingOrders(state.orders)
    const wantsTasks = /\b(?:task|kaam|work|todo)\b/i.test(text)
    const openTasks = wantsTasks ? state.tasks.filter((task) => !task.done) : []
    if (!pending.length && !openTasks.length) {
      return {
        message: english
          ? "No orders or tasks are pending."
          : "Koi order ya task pending nahi hai.",
      }
    }
    const orderValue = pending.reduce((sum, order) => sum + order.totalPaise, 0)
    const orderText = pending.length
      ? english
        ? `${pending.length} pending order${pending.length === 1 ? "" : "s"} worth ${formatINR(orderValue)}: ${pending
            .slice(0, 5)
            .map(
              (order) =>
                `${order.code} (${order.customerName}, ${order.status.toLowerCase()}, ${formatINR(order.totalPaise)})`
            )
            .join("; ")}.`
        : `${pending.length} pending order${pending.length === 1 ? "" : "s"}, total ${formatINR(orderValue)}: ${pending
            .slice(0, 5)
            .map(
              (order) =>
                `${order.code} (${order.customerName}, ${order.status.toLowerCase()}, ${formatINR(order.totalPaise)})`
            )
            .join("; ")}.`
      : ""
    const taskText = openTasks.length
      ? english
        ? `Open tasks: ${openTasks.slice(0, 5).map((task) => `${task.title} (${task.priority.toLowerCase()})`).join("; ")}.`
        : `Open tasks: ${openTasks.slice(0, 5).map((task) => `${task.title} (${task.priority.toLowerCase()})`).join("; ")}.`
      : ""
    return {
      message: english
        ? [orderText, taskText].filter(Boolean).join(" ")
        : [orderText, taskText].filter(Boolean).join(" "),
    }
  }

  // Open tasks on their own.
  if (/\b(?:tasks?|kaam|todo|to-do)\b/i.test(text)) {
    const open = state.tasks
      .filter((task) => !task.done)
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    return {
      message: open.length
        ? english
          ? `${open.length} open tasks: ${open.slice(0, 8).map((task) => `${task.title} (${task.priority.toLowerCase()})`).join("; ")}.`
          : `${open.length} tasks pending: ${open.slice(0, 8).map((task) => `${task.title} (${task.priority.toLowerCase()})`).join("; ")}.`
        : english
          ? "No tasks are pending."
          : "Koi task pending nahi hai.",
    }
  }

  return null
}
