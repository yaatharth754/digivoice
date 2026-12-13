import test from "node:test"
import assert from "node:assert/strict"
import { createSeedState } from "../lib/digivoice/seed"
import {
  available,
  allocate,
  collect,
  createInvoiceFor,
  returnLines,
  batchChange,
  lowStock,
  today,
} from "../lib/digivoice/transactions"
import {
  customerKey,
  customerBalances,
  invoiceDues,
  lineCogsPaise,
  netInvoice,
  profitForOrders,
} from "../lib/digivoice/billing"
import { messageOrder } from "../lib/digivoice/message-order"
import {
  businessAnswer,
  intelligence,
  splitRequest,
} from "../lib/digivoice/intelligence"
import { normalizeAppState } from "../lib/digivoice/normalize"
import { applyWriteTool, runReadTool } from "../lib/digi-ai/tool-executor"
import { validateRetail } from "../lib/server/retail-validation"
import { planButlerTurn } from "../lib/digi-ai/butler-turn"
import { buildCustomerProfiles } from "../lib/digivoice/customer-360"
const json = <T>(s: T): T => JSON.parse(JSON.stringify(s))
const orderId = "ord-kavita"
const batch = {
  code: "A",
  made: "2020-01-01",
  expiry: "2099-01-01",
  quantity: 3,
  costPaise: 1500,
}
const milk = (s: ReturnType<typeof createSeedState>) =>
  s.products.find((p) => p.id === "p-milk")!
test("FEFO spanning batches and loose stock captures exact cost and restores stock on return", () => {
  const seed = createSeedState()
  const s = batchChange(batchChange(seed, "p-milk", batch), "p-milk", {
    ...batch,
    code: "B",
    expiry: "2098-01-01",
    costPaise: 1800,
    quantity: 2,
  })
  const { state, invoice } = createInvoiceFor(s, orderId, [
    { method: "upi", amountPaise: 25000, reference: "123" },
    { method: "cash", amountPaise: 3770 },
  ])
  assert.ok(invoice)
  validateRetail(json(state), json(seed))
  assert.equal(lineCogsPaise(invoice.items[0]), 6600)
  assert.equal(milk(state).stock, 55)
  assert.deepEqual(
    milk(state).batches?.map((b) => b.quantity),
    [0, 1]
  )
  assert.equal(createInvoiceFor(state, orderId).state, state)
  const returned = returnLines(
    state,
    invoice.id,
    [invoice.items[0].id],
    "correction",
    "upi"
  )
  validateRetail(json(returned), json(state))
  validateRetail(json(returned), json(seed))
  assert.deepEqual(
    milk(returned).batches?.map((b) => b.quantity),
    [2, 3]
  )
  assert.equal(returned.payments[0].amountPaise, -12600)
  assert.equal(
    invoiceDues(returned.invoices, returned.payments).get(invoice.id),
    0
  )
  assert.equal(
    normalizeAppState(json(returned)).payments[0].amountPaise,
    -12600
  )
  assert.throws(() =>
    returnLines(
      returned,
      invoice.id,
      [invoice.items[0].id],
      "duplicate",
      "cash"
    )
  )
  const all = returnLines(
    returned,
    invoice.id,
    invoice.items.slice(1).map((i) => i.id),
    "rest",
    "cash"
  )
  validateRetail(json(all), json(returned))
  assert.equal(
    profitForOrders(all.orders.filter((o) => o.id === orderId))
      .grossProfitPaise,
    0
  )
  assert.equal(netInvoice(all.invoices[0]).totalPaise, 0)
  assert.equal(all.invoices[0].totalPaise, 28770)
})
test("expired stock cannot be sold or silently consumed, waste posts a cost", () => {
  const s = createSeedState()
  const p = milk(s)
  p.batches = [{ ...batch, quantity: p.stock, expiry: today() }]
  assert.equal(available(p), 0)
  assert.ok(lowStock(p))
  assert.match(createInvoiceFor(s, orderId).error!, /available/)
  assert.equal(applyWriteTool("generate_bill", { order: orderId }, s).ok, false)
  assert.equal(
    applyWriteTool(
      "update_inventory",
      { product: p.name, mode: "remove", quantity: 1 },
      s
    ).ok,
    false
  )
  const next = batchChange(s, p.id, "A", 2, "expired")
  validateRetail(json(next), json(s))
  assert.equal(next.stockChanges?.at(-1)?.lossPaise, 3000)
  assert.equal(available(milk(next)), 0)
  assert.throws(() => batchChange(s, p.id, "A", 55, "expired"))
  assert.throws(() => batchChange(s, p.id, batch))
})
test("late stock failure and invalid payment leave the entire state untouched", () => {
  const seed = createSeedState()
  seed.products.find((p) => p.id === "p-biscuit")!.stock = 0
  const original = json(seed)
  assert.ok(createInvoiceFor(seed, orderId).error)
  assert.deepEqual(json(seed), original)
  for (const amountPaise of [-1, 0, 1.2, 28771, NaN, Infinity]) {
    const s = createSeedState()
    const r = createInvoiceFor(s, orderId, [{ method: "cash", amountPaise }])
    assert.equal(r.state, s)
    assert.ok(r.error)
  }
})
test("voice receipt links the invoice and clears credit in all reports", () => {
  const { state: s, invoice: i } = createInvoiceFor(createSeedState(), orderId)
  assert.ok(i)
  const result = applyWriteTool(
    "record_customer_payment",
    {
      customer: i.customerName,
      phone: i.customerPhone,
      amount_rupees: i.totalPaise / 100,
      method: "upi",
    },
    s
  )
  assert.ok(result.ok)
  const next = result.state
  assert.equal(next.payments[0].invoiceId, i.id)
  assert.equal(invoiceDues(next.invoices, next.payments).get(i.id), 0)
  const customer = buildCustomerProfiles(
    next.invoices,
    next.payments,
    next.orders
  ).find((c) => c.name === i.customerName)!
  assert.equal(customer.purchases[0].outstandingPaise, 0)
  assert.equal(customer.outstandingPaise, 0)
  validateRetail(json(next), json(s))
  const isolated = { ...next, invoices: [i], payments: [next.payments[0]] }
  assert.match(
    planButlerTurn("How much udhaar did I give today", isolated)?.message ?? "",
    /0\.00/
  )
})
test("customer payments allocate oldest first and reject duplicate references or edited history", () => {
  const s = createSeedState()
  const i = s.invoices[1]
  const second = {
    ...i,
    id: "another",
    orderId: "anotherOrder",
    createdAt: "2099-01-01T00:00:00Z",
  }
  s.invoices.unshift(second)
  const key = customerKey(i.customerName, i.customerPhone)
  const next = collect(s, key, [
    { method: "upi", amountPaise: 25000, reference: "UTR9" },
  ])
  assert.deepEqual(
    next.payments.slice(0, 2).map((p) => p.amountPaise),
    [23050, 1950]
  )
  assert.throws(() =>
    collect(next, key, [{ method: "upi", amountPaise: 10, reference: "utr9" }])
  )
  assert.throws(() =>
    collect(next, key, [{ method: "cash", amountPaise: 1 }], i.id)
  )
  const edited = json(next)
  edited.payments[0].amountPaise--
  assert.throws(() => validateRetail(edited, json(next)))
})
test("mixed language import checks stock, duplicates, ambiguous names, and unit conversion", () => {
  const s = createSeedState()
  const parse = (t: string) =>
    messageOrder(s, "Rahul", "9787654321", t, "ORD-2070")
  assert.deepEqual(
    parse("दो किलो चावल और एक किलो चीनी").items.map((i) => i.quantity),
    [2, 1]
  )
  const cart = parse("500 g sugar, 1 kg sugar")
  const sold = allocate(s, cart.items, "test", new Date().toISOString())
  assert.equal(sold.state.products.find((p) => p.name === "Sugar")?.stock, 38.5)
  for (const t of [
    "1 Amul",
    "2 kg rice, 999 kg sugar",
    "2 kg rice, 1 unknown",
    "2 kg sugar 1 kg rice",
  ])
    assert.throws(() => parse(t))
})
test("reorder forecast uses completed periods, seasonal factor and per-product minimum", () => {
  const s = createSeedState()
  const p = milk(s)
  p.minimumStock = 60
  p.seasonalPercent = 200
  const { state } = createInvoiceFor(s, orderId, [], "2026-06-02T08:00:00Z")
  const r = intelligence(state, "2026-06-03")
  const f = r.forecast.find((f) => f.p.id === p.id)!
  assert.equal(f.daily, 4 / 7)
  assert.equal(f.month, 4 / 30)
  assert.equal(f.buy, 18)
  assert.ok(
    businessAnswer(
      "Why should I reorder Amul Taaza Milk?",
      state
    )?.text.includes("Lead")
  )
  const result = runReadTool(
    "get_low_stock_items",
    {},
    { state, deliveries: [] }
  )
  assert.ok((result.items as { name: string }[]).some((i) => i.name === p.name))
})
test("split checkout is customer scoped and rejects invalid or ambiguous inputs", () => {
  const s = createSeedState()
  const valid = splitRequest(
    "Kavita ne ₹100 UPI diya, ₹20 cash diya, baaki udhaar likh do",
    s
  )!
  assert.equal(valid.order.id, orderId)
  assert.deepEqual(
    valid.tenders.map((t) => t.amountPaise),
    [10000, 2000]
  )
  for (const t of [
    "Raj ne ₹100 UPI baaki udhaar",
    "Kavita ₹500 cash rest credit",
    "Kavita ₹10 cash ₹12 cash rest credit",
    "Kavita ₹10 cash ₹20 upi 30 rest credit",
  ])
    assert.throws(() => splitRequest(t, s))
})

test("assign undated inventory without adding stock, expire and report it", () => {
  const s = createSeedState()
  const next = batchChange(s, "p-milk", batch, 0, "", true)
  assert.equal(milk(next).stock, milk(s).stock)
  assert.equal(available(milk(next), batch.expiry), 51)
  const report = planButlerTurn(
    "Show products expiring soon",
    next,
    undefined,
    Date.parse("2098-12-31T10:00:00Z")
  )
  assert.ok(
    report?.entries?.some((e) => e.includes("Milk") && e.includes("2099-01-01"))
  )
  assert.throws(() =>
    batchChange(s, "p-milk", { ...batch, quantity: 55 }, 0, "", true)
  )
})
test("cash closing protects the counted balance while digital receipts remain available", () => {
  const s = createSeedState()
  s.closings = [
    {
      date: today(),
      at: new Date().toISOString(),
      openingPaise: 0,
      receivedPaise: 20000,
      payoutsPaise: 0,
      countedPaise: 20000,
    },
  ]
  assert.match(
    createInvoiceFor(s, orderId, [{ method: "cash", amountPaise: 100 }]).error!,
    /closed/
  )
  const result = createInvoiceFor(s, orderId, [
    { method: "upi", amountPaise: 28770 },
  ])
  assert.ok(result.invoice)
  assert.throws(() =>
    returnLines(
      result.state,
      result.invoice!.id,
      [result.invoice!.items[0].id],
      "adjustment",
      "cash"
    )
  )
})
test("workspace rejects missing stock movement, forged overpayments and deleted receipts", () => {
  const s = createSeedState()
  const { state } = createInvoiceFor(s, orderId, [
    { method: "cash", amountPaise: 500 },
  ])
  const stale = json(state)
  milk(stale).stock++
  assert.throws(() => validateRetail(stale, json(s)))
  const over = json(state)
  over.payments[0].amountPaise = 999999
  assert.throws(() => validateRetail(over, json(s)))
  assert.throws(() =>
    validateRetail(json({ ...state, payments: [] }), json(state))
  )
})

test("invoice history resolves linked and legacy payments consistently without guessing between namesakes", () => {
  const { invoices, payments } = createSeedState()
  const bill = invoices[0]
  const receipt = { ...payments[0], customerPhone: undefined, invoiceId: undefined, orderId: undefined }
  for (const payment of [
    receipt,
    { ...receipt, customerName: "Old name", invoiceId: bill.id },
    { ...receipt, invoiceId: "stale-id", orderId: bill.orderId },
  ]) {
    assert.equal(invoiceDues([bill], [payment]).get(bill.id), 0)
    const [profile] = buildCustomerProfiles([bill], [payment], [])
    assert.equal(profile.purchases[0].outstandingPaise, 0)
    assert.equal(profile.outstandingPaise, 0)
    assert.equal(customerBalances([bill], [payment])[0].outstandingPaise, 0)
  }
  const twin = { ...bill, id: "second", orderId: "another", customerPhone: "9876543210" }
  const dues = invoiceDues([bill, twin], [receipt])
  assert.equal(dues.get(bill.id), bill.totalPaise)
  assert.equal(dues.get(twin.id), twin.totalPaise)
  const partial = { ...receipt, amountPaise: 100 }
  assert.equal(invoiceDues([bill], [partial]).get(bill.id), bill.totalPaise - 100)
})
