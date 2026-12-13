import { dateKeyInIst } from "../digi-ai/periods"
import { available, today, type Tender } from "./transactions"
import {
  formatINR,
  formatQty,
  invoiceDues,
  isSale,
  profitForOrders,
  qtyLabel,
  UNIT_META,
} from "./billing"
import type { AppState, PaymentMethod } from "./types"
import { findProduct } from "./parser"

const day = 86400000
const age = (date: string, key: string) =>
  (Date.parse(key) - Date.parse(date)) / day
export function intelligence(state: AppState, key = today()) {
  const sales = state.orders
    .filter(isSale)
    .map((o) => ({ o, days: age(dateKeyInIst(o.finalizedAt!), key) }))
  const period = (start: number, end: number) =>
    sales.filter((s) => s.days >= start && s.days < end).map((s) => s.o)
  const revenue = (a: number, b: number) =>
    period(a, b).reduce((s, o) => s + o.totalPaise, 0)
  const alerts: string[] = []
  const purchase: string[] = []
  const weekend = (d: number) =>
    [0, 6].includes(new Date(Date.parse(key) - d * day).getUTCDay())
  const weekends = Array.from({ length: 30 }, (_, i) => i + 1).filter(
    weekend
  ).length
  const history = sales.some((s) => s.days >= 30)
  const forecast = state.products
    .filter((p) => p.active)
    .map((p) => {
      let seven = 0,
        month = 0,
        weekendSales = 0
      for (const { o, days } of sales) {
        if (days < 1 || days > 30) continue
        for (const item of o.items.filter((i) => i.productId === p.id)) {
          const quantity =
            (item.quantity * UNIT_META[item.unit].factor) /
            UNIT_META[p.stockUnit].factor
          month += quantity
          if (days <= 7) seven += quantity
          if (weekend(days)) weekendSales += quantity
        }
      }
      const daily = seven / 7,
        weekday = (month - weekendSales) / (30 - weekends),
        holiday = weekendSales / weekends
      const lead = p.leadDays ?? 2,
        safety = p.minimumStock ?? 10,
        season = p.seasonalPercent ?? 100
      const rate = ((daily * 0.6 + (month / 30) * 0.4) * season) / 100
      const stock = available(p, key)
      const days = rate ? stock / rate : null
      let risk = 0
      for (const b of p.batches ?? []) {
        if (!b.quantity) continue
        const left = age(key, b.expiry)
        if (left <= 0)
          alerts.push(
            p.name +
              " · " +
              b.code +
              " expired. Blocked " +
              qtyLabel(b.quantity, p.stockUnit) +
              ". Review waste."
          )
        else if (left <= 7) {
          risk += b.quantity
          alerts.push(
            p.name +
              " · " +
              b.code +
              " expires " +
              b.expiry +
              ". Sell " +
              qtyLabel(b.quantity, p.stockUnit) +
              " first." +
              (b.quantity > rate * left
                ? " Consider a 10% discount after checking margin."
                : "")
          )
        }
      }
      const target = safety + rate * (lead + 7)
      const buy =
        stock <= safety + rate * lead
          ? Math.max(0, Math.ceil(target - stock))
          : 0
      const cost =
        p.costPaise === undefined
          ? null
          : Math.round(
              (buy * p.costPaise * UNIT_META[p.stockUnit].factor) /
                UNIT_META[p.unit].factor
            )
      const reason =
        p.name +
        " · " +
        qtyLabel(stock, p.stockUnit) +
        " available. " +
        (days === null
          ? "No recent demand."
          : formatQty(rate) +
            "/day, about " +
            formatQty(days) +
            " days left.") +
        " Lead " +
        lead +
        " days, safety " +
        safety +
        ", seasonal factor " +
        season +
        "%. " +
        (buy
          ? "Buy " +
            qtyLabel(buy, p.stockUnit) +
            " for delivery time plus 7 days" +
            (cost === null ? " (cost unknown)" : " · " + formatINR(cost)) +
            "."
          : "No purchase needed.")
      if (buy) purchase.push(reason)
      if (history && stock > 0 && !month)
        alerts.push(
          p.name +
            " has no sales in 30 complete days. Review stock before reordering."
        )
      else if (month > 0 && stock > month * 2)
        alerts.push(
          p.name +
            " has more than 60 days of stock at the monthly rate. Pause reorders."
        )
      return {
        p,
        stock,
        buy,
        cost,
        reason,
        daily,
        month: month / 30,
        weekday,
        holiday,
        days,
        risk,
      }
    })
  const thisWeek = revenue(1, 8),
    previous = revenue(8, 15)
  const margin = (a: number, b: number) => {
    const p = profitForOrders(period(a, b))
    return p.complete && p.salesPaise
      ? (100 * p.grossProfitPaise) / p.salesPaise
      : null
  }
  const m = margin(1, 8),
    old = margin(8, 15)
  const weekly =
    "Last 7 complete days " +
    formatINR(thisWeek) +
    " vs " +
    formatINR(previous) +
    (previous
      ? " (" + ((thisWeek / previous - 1) * 100).toFixed(1) + "% growth)."
      : " (no growth baseline).")
  if (m !== null && old !== null && m < old)
    alerts.push(
      "Gross margin fell from " +
        old.toFixed(1) +
        "% to " +
        m.toFixed(1) +
        "%. Review costs and discounts."
    )
  const yesterday = revenue(1, 2),
    average = revenue(2, 9) / 7
  if (
    sales.some((s) => s.days >= 8) &&
    average &&
    Math.abs(yesterday - average) > average * 0.3
  )
    alerts.push(
      "Unusual sales yesterday. " +
        formatINR(yesterday) +
        " vs prior 7-day average " +
        formatINR(average) +
        "."
    )
  const dues = invoiceDues(state.invoices, state.payments)
  for (const i of state.invoices) {
    const due = dues.get(i.id)!
    const days = age(dateKeyInIst(i.createdAt), key)
    if (due > 0 && days >= 7)
      alerts.push(
        i.customerName +
          " · " +
          i.number +
          " has " +
          formatINR(due) +
          " unpaid for " +
          days +
          " days. Follow up."
      )
  }
  const payments = state.payments.filter(
    (p) => dateKeyInIst(p.createdAt) === key
  )
  const received = (method: string) =>
    formatINR(
      payments
        .filter((p) => p.method === method)
        .reduce((s, p) => s + p.amountPaise, 0)
    )
  const profit = profitForOrders(period(0, 1))
  const waste = (state.stockChanges ?? [])
    .filter((c) => dateKeyInIst(c.at) === key)
    .reduce((s, c) => s + (c.lossPaise ?? 0), 0)
  const expenses = (state.expenses ?? [])
    .filter((e) => dateKeyInIst(e.at) === key)
    .reduce((s, e) => s + e.amountPaise, 0)
  const summary =
    "Today · " +
    formatINR(revenue(0, 1)) +
    " sales · " +
    received("cash") +
    " cash · " +
    received("upi") +
    " UPI · " +
    received("card") +
    " card · " +
    received("other") +
    " other · " +
    formatINR(waste) +
    " waste · " +
    formatINR(expenses) +
    " expenses. " +
    (profit.complete
      ? "Gross profit " +
        formatINR(profit.grossProfitPaise) +
        ", after expenses and waste " +
        formatINR(profit.grossProfitPaise - waste - expenses) +
        "."
      : "Missing costs for " + profit.missing.join(", ") + ".")
  const briefing =
    "Yesterday’s sales were " +
    formatINR(yesterday) +
    ". " +
    purchase.length +
    " products need replenishment. " +
    weekly
  return { briefing, summary, forecast, alerts, purchase, weekly }
}
export function businessAnswer(text: string, state: AppState) {
  if (
    !/morning briefing|daily briefing|business briefing|good morning|end.of.day summary|weekly growth|margin fell|profit lower|reorder|purchase list|stock forecast|run out|will .* finish|expiry alerts|wastage|subah ki report|khatam hoga|kitne din chalega|सुबह की रिपोर्ट|कब खत्म होगा/i.test(
      text
    )
  )
    return
  if (/^(set|add|update|remove|delete|change|mark)\b/i.test(text)) return
  const r = intelligence(state)
  const product = findProduct(text, state.products).product
  if (product && /reorder|run out|forecast|finish|khatam hoga|kitne din|खत्म होगा/i.test(text))
    return {
      text:
        r.forecast.find((f) => f.p.id === product.id)?.reason ??
        "Check the catalogue.",
      entries: [
        "Demand uses 60% of the 7-day rate and 40% of the 30-day rate, adjusted for season.",
      ],
    }
  if (/purchase list|reorder|stock forecast|run out|khatam hoga|खत्म होगा/i.test(text))
    return { text: r.briefing, entries: r.purchase }
  return {
    text:
      (/good morning/i.test(text) ? "Good morning, sir. " : "") +
      r.briefing +
      " " +
      r.summary,
    entries: [...r.alerts, ...r.purchase],
  }
}

export function splitRequest(text: string, state: AppState) {
  if (
    !/(?:cash|upi|card|नकद|यूपीआई)/i.test(text) ||
    (!/(?:baaki|baki|rest|remaining|credit|udhaar|udhar|बाकी|उधार|split)/i.test(
      text
    ) &&
      !/(?:cash|upi|card).*(?:cash|upi|card)/i.test(text))
  )
    return
  if (!/\d/.test(text)) return
  const normalized = text
    .toLowerCase()
    .replaceAll("नकद", "cash")
    .replaceAll("यूपीआई", "upi")
  const tenders: Tender[] = []
  const remaining = normalized.replace(
    /₹?\s*(\d+(?:\.\d{1,2})?)\s*(?:rupees|rs)?\s*(cash|upi|card)\b/g,
    (_, amount, method) => {
      tenders.push({
        method: method as PaymentMethod,
        amountPaise: Math.round(Number(amount) * 100),
      })
      return " "
    }
  )
  if (
    !tenders.length ||
    /[\d-]|\b(?:cash|upi|card|no|not|cancel|refund|don't)\b/.test(remaining) ||
    new Set(tenders.map((t) => t.method)).size !== tenders.length
  )
    throw Error(
      "Use one amount per method, like ₹300 UPI, ₹100 cash, baaki udhaar."
    )
  const name = remaining
    .replace(
      /\b(?:ne|paid|diya|baaki|baki|rest|remaining|credit|udhaar|udhar|likh|do|split|and|as|on|the|for|aur|checkout)\b|बाकी|उधार|दिया|ने|लिख|दो|[,?.!]/g,
      " "
    )
    .trim()
  const matches = state.orders.filter(
    (o) =>
      o.status === "READY" &&
      (name
        ? o.customerName.toLowerCase() === name ||
          o.customerName.toLowerCase().startsWith(name + " ")
        : o.id === state.activeOrderId)
  )
  if (matches.length !== 1)
    throw Error(
      "Select one matching cart and mark it ready before split checkout."
    )
  const order = matches[0],
    paid = tenders.reduce((s, t) => s + t.amountPaise, 0)
  if (paid > order.totalPaise || tenders.some((t) => !t.amountPaise))
    throw Error(
      "Check the amounts against " + formatINR(order.totalPaise) + "."
    )
  return { order, tenders }
}
