import { dateKeyInIst } from "../digi-ai/periods"
import { isDeepStrictEqual as equal } from "node:util"
import {
  computeBill,
  customerKey,
  invoiceDues,
  netInvoice,
  UNIT_META,
} from "../digivoice/billing"
import { validProduct } from "../digivoice/transactions"
import type { AppState } from "../digivoice/types"

/** Validate append-only receipts and credit notes on optimistic snapshot saves. */
export function validateRetail(next: AppState, prior?: AppState) {
  const check = (ok: unknown) => {
    if (!ok) throw Error("Inconsistent ledger")
  }
  const changes = next.stockChanges ?? []
  const previous = prior?.stockChanges ?? []
  check(equal(changes.slice(0, previous.length), previous))
  check(next.products.every(validProduct))
  check(new Set(next.products.map((p) => p.id)).size === next.products.length)
  check(new Set(next.orders.map((o) => o.id)).size === next.orders.length)
  const oldPayments = new Map(prior?.payments.map((p) => [p.id, p]))
  const payments = new Map(next.payments.map((p) => [p.id, p]))
  for (const [id, p] of oldPayments) check(equal(payments.get(id), p))
  const dues = invoiceDues(next.invoices, next.payments)
  const before = invoiceDues(prior?.invoices ?? [], prior?.payments ?? [])
  const refs = new Map<string, string>()
  for (const p of next.payments) {
    if (p.reference) {
      const key = p.reference.trim().toUpperCase()
      check(
        p.transactionId && (!refs.has(key) || refs.get(key) === p.transactionId)
      )
      refs.set(key, p.transactionId!)
    }
    if (oldPayments.has(p.id)) continue
    if (p.method === "cash")
      check(!prior?.closings?.some((c) => c.date === dateKeyInIst(p.createdAt)))
    const i = next.invoices.find((i) => i.id === p.invoiceId)
    if (!i) throw Error("Missing invoice")
    check(
      Number.isFinite(Date.parse(p.createdAt)) &&
        i.orderId === p.orderId &&
        customerKey(i.customerName, i.customerPhone) ===
          customerKey(p.customerName, p.customerPhone)
    )
    check(
      p.refundFor
        ? i.credits?.some(
            (c) => c.id === p.refundFor && c.refundPaise === -p.amountPaise
          )
        : p.amountPaise > 0
    )
  }
  for (const c of next.closings ?? []) {
    if (!prior?.closings?.some((old) => old.date === c.date))
      check(
        c.receivedPaise ===
          next.payments
            .filter(
              (p) => p.method === "cash" && dateKeyInIst(p.createdAt) === c.date
            )
            .reduce((s, p) => s + p.amountPaise, 0)
      )
  }
  for (const i of next.invoices) {
    const old = prior?.invoices.find((b) => b.id === i.id)
    const credits = i.credits ?? []
    check(
      equal(credits.slice(0, old?.credits?.length ?? 0), old?.credits ?? [])
    )
    check(dues.get(i.id)! >= Math.min(0, before.get(i.id) ?? 0))
    if (old && credits.length === (old.credits?.length ?? 0)) {
      const original = prior?.orders.find((o) => o.id === i.orderId)
      const current = next.orders.find((o) => o.id === i.orderId)
      if (original && current)
        check(
          equal(
            {
              ...original,
              updatedAt: current.updatedAt,
              delivery: current.delivery,
            },
            { ...current, delivery: current.delivery }
          )
        )
      else check(!original)
      continue
    }
    const net = netInvoice(i)
    const order = next.orders.find((o) => o.id === i.orderId)
    check(
      order &&
        order.status === "FINALIZED" &&
        order.invoiceId === i.id &&
        equal(order.items, net.items) &&
        order.customerName === i.customerName &&
        order.customerPhone === i.customerPhone &&
        order.finalizedAt === i.createdAt &&
        order.totalPaise === net.totalPaise &&
        order.taxPaise === net.taxPaise &&
        order.discountPaise === net.discountPaise &&
        order.subtotalPaise === net.subtotalPaise
    )
    const ids = new Set<string>()
    const moves = changes
      .slice(previous.length)
      .filter((c) => c.invoiceId === i.id)
    const verifyMove = (item: (typeof i.items)[number], direction: number) => {
      const index = moves.findIndex(
        (c) =>
          c.productId === item.productId &&
          Math.abs(
            (c.after - c.before) * UNIT_META[c.unit].factor -
              direction * item.quantity * UNIT_META[item.unit].factor
          ) < 1e-5
      )
      check(index >= 0)
      moves.splice(index, 1)
    }
    if (!old) {
      check(new Set(i.items.map((item) => item.id)).size === i.items.length)
      for (const item of i.items) {
        verifyMove(item, -1)
        check(
          [item.taxPercent, item.discountPercent].every(
            (n) => Number.isFinite(n) && n >= 0 && n <= 100
          )
        )
        check(
          item.soldCostPaise === undefined ||
            (Number.isSafeInteger(item.soldCostPaise) &&
              item.soldCostPaise >= 0)
        )
      }
    }
    for (const [n, c] of credits.entries()) {
      check(
        c.id &&
          c.reason.trim() &&
          Number.isFinite(Date.parse(c.at)) &&
          c.itemIds.length > 0
      )
      for (const id of c.itemIds) {
        check(!ids.has(id))
        ids.add(id)
      }
      const lines = i.items.filter((item) => c.itemIds.includes(item.id))
      check(
        lines.length === c.itemIds.length &&
          computeBill(lines, i.taxPercent).totalPaise === c.amountPaise
      )
      check(
        Number.isSafeInteger(c.refundPaise) &&
          c.refundPaise >= 0 &&
          c.refundPaise <= c.amountPaise
      )
      const refunds = next.payments.filter(
        (p) => p.invoiceId === i.id && p.refundFor === c.id
      )
      check(refunds.length === (c.refundPaise ? 1 : 0))
      if (n >= (old?.credits?.length ?? 0))
        for (const item of lines) verifyMove(item, 1)
    }
    check(!moves.length)
  }
  for (const p of next.products) {
    const entries = changes
      .slice(previous.length)
      .filter((c) => c.productId === p.id)
    const old = prior?.products.find((row) => row.id === p.id)
    let last = old?.stock ?? entries[0]?.before ?? p.stock
    for (const c of entries) {
      check(c.before === last)
      last = c.after
    }
    if (entries.length || old) check(last === p.stock)
  }
}
