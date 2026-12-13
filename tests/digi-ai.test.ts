import assert from "node:assert/strict"
import test from "node:test"

import { customerBalances } from "../lib/digivoice/billing"
import { createSeedState } from "../lib/digivoice/seed"
import type { Order } from "../lib/digivoice/types"
import { describeProposal } from "../lib/digi-ai/confirmation"
import { guardBrowserReply, parseBrowserReply, browserTurn, setupMessage } from "../lib/digi-ai/browser-brain"
import { resolveBrowserWrite } from "../lib/digi-ai/browser-writes"
import { resolveBrowserRead } from "../lib/digi-ai/browser-reads"
import { periodBounds, salesForPeriod } from "../lib/digi-ai/periods"
import {
  applyWriteTool,
  runReadTool,
} from "../lib/digi-ai/tool-executor"
import {
  TOOL_NAMES,
  isToolName,
  isWriteTool,
  parseToolArguments,
} from "../lib/digi-ai/tool-schemas"
import {
  answerShopQuestion,
  buildRagDocuments,
  isAnswerGrounded,
  RagError,
  ragStateFromSnapshot,
  retrieveDocuments,
} from "../lib/digi-ai/rag"
import {
  chooseSpeechVoice,
  isDevanagari,
  speechText,
  speaksHindi,
} from "../lib/digi-ai/speech"

const seed = createSeedState()

function finalizedOrder(id: string, at: string): Order {
  return {
    id,
    code: id.toUpperCase(),
    customerName: "Test Customer",
    status: "FINALIZED",
    priority: "NORMAL",
    items: [],
    subtotalPaise: 10000,
    discountPaise: 0,
    taxPaise: 500,
    totalPaise: 10500,
    createdAt: at,
    updatedAt: at,
    finalizedAt: at,
    history: [],
  }
}

test("the tool allowlist contains no delete, SQL, shell or HTTP tools", () => {
  assert.equal(TOOL_NAMES.length, 16)
  for (const name of TOOL_NAMES) {
    assert.doesNotMatch(name, /delete|sql|shell|exec|http|fetch|file/i)
    assert.equal(isToolName(name), true)
  }
  assert.equal(isToolName("delete_record"), false)
  assert.equal(isToolName("run_sql"), false)
  assert.equal(isWriteTool("get_today_sales"), false)
  for (const name of [
    "add_priority_item",
    "update_inventory",
    "generate_bill",
    "create_delivery",
    "update_delivery_status",
    "record_customer_payment",
  ]) {
    assert.equal(isWriteTool(name as never), true)
  }
})

test("tool arguments are normalised and unknown payment fields are rejected", () => {
  const parsed = parseToolArguments("record_customer_payment", {
    customer: "  Anil Gupta ",
    amount_rupees: "500.50",
    method: "",
    note: "   ",
  })
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.data.customer, "Anil Gupta")
  assert.equal(parsed.data.amount_rupees, 500.5)
  assert.equal(parsed.data.method, "cash")
  assert.equal(parsed.data.note, undefined)

  const paise = parseToolArguments("record_customer_payment", {
    customer: "Anil Gupta",
    amount_rupees: 500,
    amount_paise: 50000,
  })
  assert.equal(paise.ok, false)

  const empty = parseToolArguments("get_today_sales", {})
  assert.equal(empty.ok, true)
  if (empty.ok) assert.equal(empty.data.period, "today")
})

test("inventory changes add, remove and refuse to go negative", () => {
  const before = seed.products.find((product) => product.id === "p-basmati")!
  const added = applyWriteTool(
    "update_inventory",
    { product: "chawal", quantity: 2, mode: "add" },
    seed
  )
  assert.equal(added.ok, true)
  if (!added.ok) return
  const afterAdd = added.state.products.find(
    (product) => product.id === "p-basmati"
  )!
  assert.equal(afterAdd.stock, before.stock + 2)

  const removed = applyWriteTool(
    "update_inventory",
    { product: "basmati", quantity: 1.5, mode: "remove" },
    added.state
  )
  assert.equal(removed.ok, true)
  if (removed.ok) {
    assert.equal(
      removed.state.products.find((product) => product.id === "p-basmati")!.stock,
      before.stock + 0.5
    )
  }

  const impossible = applyWriteTool(
    "update_inventory",
    { product: "basmati", quantity: 9999, mode: "remove" },
    seed
  )
  assert.equal(impossible.ok, false)
})

test("a generated bill matches its order and is idempotent", () => {
  const order = seed.orders.find((entry) => entry.id === "ord-kavita")!
  const outcome = applyWriteTool(
    "generate_bill",
    { order: order.code },
    seed,
    "2026-01-10T04:00:00.000Z"
  )
  assert.equal(outcome.ok, true)
  if (!outcome.ok) return
  const sold = outcome.state.orders.find((entry) => entry.id === order.id)!
  const invoice = outcome.state.invoices.find(
    (entry) => entry.orderId === order.id
  )!
  assert.equal(sold.status, "FINALIZED")
  assert.equal(sold.invoiceId, invoice.id)
  assert.equal(invoice.totalPaise, order.totalPaise)
  assert.deepEqual(invoice.items, sold.items)
  assert.equal(invoice.items.length, order.items.length)

  const again = applyWriteTool("generate_bill", { order: order.id }, outcome.state)
  assert.equal(again.ok, true)
  if (!again.ok) return
  assert.equal(again.result.alreadyBilled, true)
  assert.equal(again.state.invoices.length, outcome.state.invoices.length)
})

test("voice payments use rupees and cannot exceed the customer's outstanding", () => {
  const meena = customerBalances(seed.invoices, seed.payments).find(
    (customer) => customer.name === "Meena Kumari"
  )!
  assert.ok(meena.outstandingPaise > 10_000)

  const paid = applyWriteTool(
    "record_customer_payment",
    { customer: "Meena", amount_rupees: 100, method: "upi" },
    seed,
    "2026-01-10T04:00:00.000Z"
  )
  assert.equal(paid.ok, true)
  if (!paid.ok) return
  const payment = paid.state.payments[0]
  assert.equal(payment.amountPaise, 10_000)
  assert.equal(payment.method, "upi")
  assert.equal(payment.customerName, "Meena Kumari")
  assert.equal(
    paid.result.outstandingAfterPaise,
    meena.outstandingPaise - 10_000
  )

  const overpay = applyWriteTool(
    "record_customer_payment",
    { customer: "Meena", amount_rupees: 1_000_000 },
    seed
  )
  assert.equal(overpay.ok, false)
})

test("confirmation previews show the money and block unsafe payments", () => {
  const preview = describeProposal(
    {
      id: "proposal",
      name: "record_customer_payment",
      arguments: { customer: "Meena", amount_rupees: 50, method: "cash" },
    },
    seed
  )
  assert.match(preview.title, /50/)
  assert.equal(preview.problem, undefined)
  assert.ok(preview.details.some((detail) => detail.label === "Outstanding"))

  const tooMuch = describeProposal(
    {
      id: "proposal",
      name: "record_customer_payment",
      arguments: { customer: "Meena", amount_rupees: 1_000_000 },
    },
    seed
  )
  assert.match(tooMuch.problem ?? "", /more than/i)

  const missing = describeProposal(
    { id: "proposal", name: "update_inventory", arguments: { product: "" } },
    seed
  )
  assert.ok(missing.problem)
})

test("reporting periods use Asia/Kolkata day boundaries, not UTC", () => {
  const now = Date.parse("2026-01-02T10:00:00+05:30")
  const today = periodBounds("today", now)
  assert.equal(
    new Date(today.startMs!).toISOString(),
    "2026-01-01T18:30:00.000Z"
  )

  const orders = [
    finalizedOrder("today-ist", "2026-01-02T00:30:00+05:30"),
    finalizedOrder("yesterday-ist", "2026-01-01T23:30:00+05:30"),
    finalizedOrder("today-from-utc", "2026-01-02T00:30:00Z"),
    finalizedOrder("yesterday-from-utc", "2026-01-01T00:30:00Z"),
  ]
  assert.deepEqual(
    salesForPeriod(orders, "today", now).map((order) => order.id).sort(),
    ["today-from-utc", "today-ist"]
  )
  assert.deepEqual(
    salesForPeriod(orders, "yesterday", now).map((order) => order.id).sort(),
    ["yesterday-from-utc", "yesterday-ist"]
  )
})

test("read tools report sales, stock and outstanding from the saved snapshot", () => {
  const sales = runReadTool("get_today_sales", { period: "today" }, {
    state: seed,
    deliveries: [],
    now: Date.now(),
  })
  assert.equal(typeof sales.revenuePaise, "number")
  assert.match(String(sales.revenue), /₹/)

  const low = runReadTool("get_low_stock_items", { threshold: 10 }, {
    state: seed,
    deliveries: [],
  })
  assert.ok(Array.isArray(low.items))
  assert.ok((low.items as unknown[]).length > 0)

  const dues = runReadTool("get_customer_outstanding", { query: "Meena" }, {
    state: seed,
    deliveries: [],
  })
  assert.equal(dues.ambiguous, false)
  const matches = dues.matches as Record<string, unknown>[]
  assert.equal(matches[0]?.name, "Meena Kumari")
  assert.equal(
    matches[0]?.outstandingPaise,
    customerBalances(seed.invoices, seed.payments).find(
      (customer) => customer.name === "Meena Kumari"
    )!.outstandingPaise
  )
})

test("the browser brain parses replies, tool calls and bad JSON safely", () => {
  const text = parseBrowserReply('{"reply":"Aaj ₹4,250 ke 12 bill hue."}')
  assert.equal(text.type, "message")
  assert.match(text.message, /4,250/)

  const fenced = parseBrowserReply(
    '```json\n{"tool":"update_inventory","arguments":{"product":"Amul Curd","quantity":5,"mode":"add"},"say":"Curd stock badha doon?"}\n```'
  )
  assert.equal(fenced.type, "tool_call")
  assert.equal(fenced.proposal?.name, "update_inventory")
  assert.equal(fenced.proposal?.arguments.quantity, 5)
  assert.match(fenced.message, /Curd stock/)

  const payment = parseBrowserReply(
    '{"tool":"record_customer_payment","arguments":{"customer":"Meena","amount_rupees":"500","method":"cash"}}'
  )
  assert.equal(payment.type, "tool_call")
  assert.equal(payment.proposal?.arguments.amount_rupees, 500)
  assert.equal(payment.proposal?.arguments.method, "cash")

  const unknown = parseBrowserReply('{"tool":"delete_everything","arguments":{}}')
  assert.equal(unknown.type, "message")
  assert.match(unknown.message, /not one of the approved shop tools/)

  const incomplete = parseBrowserReply(
    '{"tool":"record_customer_payment","arguments":{"customer":"Meena"}}'
  )
  assert.equal(incomplete.type, "message")
  assert.match(incomplete.message, /details were missing/)

  const plain = parseBrowserReply("Aaj ki sale ₹4,250 hai.")
  assert.equal(plain.type, "message")
  assert.match(plain.message, /4,250/)
})

test("the browser brain never reports a write it did not propose", () => {
  const claimed = guardBrowserReply(
    "Amul Curd ka stock 5 packets badha do.",
    { type: "message", message: "Amul Curd ka stock badha diya: 5 packets" }
  )
  assert.match(claimed.message, /not changed anything/i)

  const question = guardBrowserReply("Amul Curd ka stock badha do.", {
    type: "message",
    message: "Kaunsa product badhana hai?",
  })
  assert.match(question.message, /Kaunsa product/)

  const tool = guardBrowserReply("Amul Curd ka stock badha do.", {
    type: "tool_call",
    message: "Amul Curd ka stock 5 packets badha doon?",
    proposal: {
      id: "p",
      name: "update_inventory",
      arguments: { product: "Amul Curd", quantity: 5, mode: "add" },
    },
  })
  assert.equal(tool.type, "tool_call")

  const query = guardBrowserReply("Aaj ki sale kitni hai?", {
    type: "message",
    message: "Aaj ki sale ₹1,750.35 hai.",
  })
  assert.match(query.message, /1,750/)
})

test("browser writes resolve stock, payments, bills and tasks deterministically", () => {
  const stock = resolveBrowserWrite("Amul Curd ka stock 5 packets badha do.", seed)
  assert.equal(stock?.type, "tool_call")
  assert.equal(stock?.proposal?.name, "update_inventory")
  assert.deepEqual(stock?.proposal?.arguments, {
    product: "Amul Curd",
    quantity: 5,
    mode: "add",
  })
  assert.match(stock?.message ?? "", /5 packet/)

  const reduce = resolveBrowserWrite(
    "Amul Curd ka stock 2 packet kam kar do",
    seed
  )
  assert.equal(reduce?.proposal?.arguments.mode, "remove")
  assert.equal(reduce?.proposal?.arguments.quantity, 2)

  const set = resolveBrowserWrite("set Amul Curd stock to 10 packets", seed)
  assert.equal(set?.proposal?.arguments.mode, "set")
  assert.equal(set?.proposal?.arguments.quantity, 10)

  const payment = resolveBrowserWrite("Meena ne 500 cash diya", seed)
  assert.equal(payment?.proposal?.name, "record_customer_payment")
  assert.equal(payment?.proposal?.arguments.customer, "Meena Kumari")
  assert.equal(payment?.proposal?.arguments.amount_rupees, 500)
  assert.equal(payment?.proposal?.arguments.method, "cash")

  const upi = resolveBrowserWrite("record ₹250 upi payment from Anil", seed)
  assert.equal(upi?.proposal?.arguments.customer, "Anil Gupta")
  assert.equal(upi?.proposal?.arguments.amount_rupees, 250)
  assert.equal(upi?.proposal?.arguments.method, "upi")

  const bill = resolveBrowserWrite("ORD-1048 ka bill banao", seed)
  assert.equal(bill?.proposal?.name, "generate_bill")
  assert.equal(bill?.proposal?.arguments.order, "ORD-1048")

  const task = resolveBrowserWrite("remind me to call Meena tomorrow", seed)
  assert.equal(task?.proposal?.name, "add_priority_item")
  assert.equal(task?.proposal?.arguments.title, "call Meena tomorrow")

  assert.equal(resolveBrowserWrite("Aaj ki sale kitni hai?", seed), null)
  assert.equal(resolveBrowserWrite("Amul Curd ka stock kitna hai?", seed), null)
  assert.equal(resolveBrowserWrite("Meena ka payment kitna hai?", seed), null)
  assert.equal(
    resolveBrowserWrite("Amul Curd ka stock 5 kam ho gaya kya?", seed),
    null
  )
})

test("browser reads cover payments, rankings and record lookups", () => {
  const top3 = resolveBrowserRead("Top 3 products this week", seed)
  assert.match(top3?.message ?? "", /top products/i)
  assert.match(top3?.message ?? "", /Basmati Rice/)

  const upi = resolveBrowserRead("How much UPI did I receive today?", seed)
  assert.match(upi?.message ?? "", /UPI/)
  assert.match(upi?.message ?? "", /1,319\.85/)

  const paid = resolveBrowserRead("Who paid me today?", seed)
  assert.match(paid?.message ?? "", /Anil|Meena/)

  const average = resolveBrowserRead("Average bill aaj ka", seed)
  assert.match(average?.message ?? "", /average bill/i)

  const highest = resolveBrowserRead("Highest bill this week", seed)
  assert.match(highest?.message ?? "", /ORD-/)

  const value = resolveBrowserRead("Stock value kitni hai?", seed)
  assert.match(value?.message ?? "", /Stock value/i)
  assert.match(value?.message ?? "", /retail/i)

  const stock = resolveBrowserRead("Most stock kaun sa product hai?", seed)
  assert.match(stock?.message ?? "", /Parle-G/)

  const dues = resolveBrowserRead("Kitne customers ka paisa baaki hai?", seed)
  assert.match(dues?.message ?? "", /7 customers/)

  const order = resolveBrowserRead("Status of ORD-1042", seed)
  assert.match(order?.message ?? "", /finalized/i)
  assert.match(order?.message ?? "", /Anil/)

  const anilInvoice = seed.invoices.find(
    (entry) => entry.customerName === "Anil Gupta"
  )!
  const invoice = resolveBrowserRead(
    `${anilInvoice.number} ki details`,
    seed
  )
  assert.match(invoice?.message ?? "", /Anil/)
  assert.match(invoice?.message ?? "", /tax/)

  const margin = resolveBrowserRead("Basmati Rice ka margin", seed)
  assert.match(margin?.message ?? "", /margin/i)
  assert.match(margin?.message ?? "", /22%/)

  const paidCustomer = resolveBrowserRead("Anil ka last payment", seed)
  assert.match(paidCustomer?.message ?? "", /1,319\.85/)

  const total = resolveBrowserRead("Anil ka total business", seed)
  assert.match(total?.message ?? "", /1,319\.85/)
  assert.match(total?.message ?? "", /bill/i)

  const tasks = resolveBrowserRead("Show my open tasks", seed)
  assert.match(tasks?.message ?? "", /open tasks/i)

  const empty = resolveBrowserRead("Out of stock products", seed)
  assert.match(empty?.message ?? "", /fully out of stock/i)

  const gstin = resolveBrowserRead("GSTIN kya hai?", seed)
  assert.match(gstin?.message ?? "", /08ABCDE1234F1Z5/)

  const pending = resolveBrowserRead(
    "Aaj ka pending kaam aur urgent orders",
    seed
  )
  assert.match(pending?.message ?? "", /pending order/i)
  assert.match(pending?.message ?? "", /Open tasks/i)

  const priceStock = resolveBrowserRead("Amul Curd ka price aur stock", seed)
  assert.match(priceStock?.message ?? "", /Amul Curd/)
  assert.match(priceStock?.message ?? "", /stock/i)

  const bestMargin = resolveBrowserRead(
    "Which product has the best margin?",
    seed
  )
  assert.match(bestMargin?.message ?? "", /Best product margins/i)
  assert.match(bestMargin?.message ?? "", /%/)
})

test("customer reads use invoice snapshots for purchase and discount history", () => {
  const state = createSeedState()
  const invoice = state.invoices.find(
    (entry) => entry.customerName === "Anil Gupta"
  )!
  const first = invoice.items[0]
  first.discountPercent = 10
  invoice.discountPaise = Math.round(first.lineTotalPaise * 0.1)
  invoice.totalPaise =
    invoice.subtotalPaise - invoice.discountPaise + invoice.taxPaise

  const history = resolveBrowserRead("Anil ki purchase history", state)
  assert.match(history?.message ?? "", /completed purchases/i)
  assert.match(history?.message ?? "", new RegExp(invoice.number))
  assert.match(history?.message ?? "", /-10%/, "line discount must be shown")

  const discounts = resolveBrowserRead("Anil ko kitna discount diya", state)
  assert.match(discounts?.message ?? "", /discount/i)
  assert.match(discounts?.message ?? "", /10%/)

  const last = resolveBrowserRead("Anil ki last purchase", state)
  assert.match(last?.message ?? "", new RegExp(invoice.number))

  const products = resolveBrowserRead("Anil ke frequent products", state)
  assert.match(products?.message ?? "", /frequent products/i)
  assert.match(products?.message ?? "", /Basmati|Atta|Oil|Sugar/)

  const openCartOnly = resolveBrowserRead("Ramesh Verma ki purchase history", state)
  assert.match(openCartOnly?.message ?? "", /no completed purchases|complete purchase nahi/i)
  assert.doesNotMatch(openCartOnly?.message ?? "", /ORD-1048/)
})

test("ambiguous customer names ask for clarification", () => {
  const state = createSeedState()
  const template = state.payments[0]
  state.payments = [
    ...state.payments,
    {
      ...template,
      id: "pay-ambiguous",
      customerName: "Anil Kumar",
    },
  ]
  const reply = resolveBrowserRead("Anil ka total business", state)
  assert.match(reply?.message ?? "", /more than one customer|zyada customer/i)
  assert.match(reply?.message ?? "", /Anil Gupta/)
  assert.match(reply?.message ?? "", /Anil Kumar/)
})

test("browser reads answer common questions from the snapshot", () => {
  const sales = resolveBrowserRead("Aaj ki sale kitni hui?", seed)
  assert.match(sales?.message ?? "", /1,750/)
  assert.match(sales?.message ?? "", /2 bill/)

  const saleBills = resolveBrowserRead(
    "Aaj ki total sale aur bill kitne hue?",
    seed
  )
  assert.match(saleBills?.message ?? "", /1,750/)
  assert.match(saleBills?.message ?? "", /2 bill/)

  const profit = resolveBrowserRead("Aaj ka profit", seed)
  assert.match(profit?.message ?? "", /gross profit/)

  const low = resolveBrowserRead("Low stock", seed)
  assert.match(low?.message ?? "", /Low stock:/)

  const dues = resolveBrowserRead("Customer dues", seed)
  assert.match(dues?.message ?? "", /outstanding/)

  const pending = resolveBrowserRead("Pending work", seed)
  assert.match(pending?.message ?? "", /pending/)

  const summary = resolveBrowserRead("Business summary", seed)
  assert.match(summary?.message ?? "", /Today:/)

  const named = resolveBrowserRead("Meena ka kitna baaki hai?", seed)
  assert.match(named?.message ?? "", /Meena Kumari/)

  const price = resolveBrowserRead("Amul Curd ka price kya hai?", seed)
  assert.match(price?.message ?? "", /Amul Curd/)
  assert.match(price?.message ?? "", /per/)

  const stock = resolveBrowserRead("Amul Curd ka stock kitna hai?", seed)
  assert.match(stock?.message ?? "", /Amul Curd/)
  assert.match(stock?.message ?? "", /stock/)

  const dairy = resolveBrowserRead("Dairy mein kaunse products hain?", seed)
  assert.match(dairy?.message ?? "", /Dairy mein/)
  assert.match(dairy?.message ?? "", /Amul Curd/)

  const count = resolveBrowserRead("Kitne products hain?", seed)
  assert.match(count?.message ?? "", /\d+ active products/)

  // "sale" is one edit away from "Salt"; a sales question must not be answered
  // as a product stock question by the fuzzy spoken matcher.
  const todaySale = resolveBrowserRead("Aaj ki sale kitni hai?", seed)
  assert.match(todaySale?.message ?? "", /sale/i)
  assert.doesNotMatch(todaySale?.message ?? "", /Salt/i)

  const weekSale = resolveBrowserRead("Is hafte ki sale kitni hai?", seed)
  assert.match(weekSale?.message ?? "", /sale/i)
  assert.doesNotMatch(weekSale?.message ?? "", /Salt/i)

  // A customer history question mentions "order" but must not be answered as
  // the pending queue; it now answers from that customer's own records.
  const history = resolveBrowserRead(
    "What did Anil buy in his last order?",
    seed
  )
  assert.match(history?.message ?? "", /Anil/i)
  assert.match(history?.message ?? "", /INV-|ORD-/)
  const hindiHistory = resolveBrowserRead(
    "Anil ne apne last order mein kya khareeda?",
    seed
  )
  assert.match(hindiHistory?.message ?? "", /Anil/i)

  const top = resolveBrowserRead("Which product sold the most this week?", seed)
  assert.match(top?.message ?? "", /top product/i)

  const bills = resolveBrowserRead("Kitne bills bane aaj?", seed)
  assert.match(bills?.message ?? "", /bill/i)

  assert.equal(resolveBrowserRead("Namaste, kaise ho?", seed), null)
})

test("browser turn answers unknown questions without downloading the model", async () => {
  const reply = await browserTurn({
    transcript: "Tum kya kar sakte ho?",
    state: seed,
    shared: false,
  })
  assert.equal(reply.type, "message")
  assert.match(reply.message, /sale|stock/i)
  assert.doesNotMatch(reply.message, /Tum kya kar sakte ho/)
})

test("unrelated questions get an honest reason and news is not answered as dues", async () => {
  const news = await browserTurn({
    transcript: "aaj ki news kya hai?",
    state: seed,
    shared: false,
  })
  assert.match(news.message, /news|shop records/i)
  assert.doesNotMatch(news.message, /outstanding|dues/i)

  const setup = setupMessage("aaj ki khabar batao")
  assert.match(setup, /news|records/i)
  assert.doesNotMatch(setup, /udhaar|dues|outstanding/i)

  const hui = setupMessage("hello, how are you?")
  assert.match(hui, /not enabled|GROQ|shop records/i)
})

test("RAG documents and BM25 retrieval find products, customers and period summaries", () => {
  const ragSeed = ragStateFromSnapshot(seed)
  assert.ok(ragSeed)
  const documents = buildRagDocuments(ragSeed, Date.now())
  assert.ok(documents.some((document) => document.kind === "product"))
  assert.ok(documents.some((document) => document.kind === "customer"))
  assert.ok(documents.some((document) => document.kind === "summary"))
  assert.ok(documents.some((document) => document.kind === "inventory"))
  assert.ok(documents.some((document) => document.kind === "insight"))

  const basmati = documents.find(
    (document) => document.id === "product:p-basmati"
  )
  assert.match(basmati?.text ?? "", /margin/)
  assert.match(basmati?.text ?? "", /22%/)

  const bills = documents.find((document) => document.id === "insight:bills")
  assert.match(bills?.text ?? "", /highest/i)
  assert.match(bills?.text ?? "", /average/i)

  const dues = retrieveDocuments(documents, "Who is my biggest debtor?")
  assert.ok(dues.slice(0, 2).some((entry) => entry.doc.id === "insight:dues"))

  const payments = retrieveDocuments(
    documents,
    "How much cash and UPI did I receive today?"
  )
  assert.ok(
    payments.slice(0, 3).some((entry) => entry.doc.id === "insight:payments")
  )

  const ranking = retrieveDocuments(documents, "Top 3 customers by purchases")
  assert.ok(
    ranking.slice(0, 3).some((entry) => entry.doc.id === "insight:customers")
  )

  const tasks = retrieveDocuments(documents, "Show my open tasks")
  assert.ok(tasks.slice(0, 3).some((entry) => entry.doc.id === "insight:tasks"))

  const product = retrieveDocuments(documents, "Amul Curd ka price aur stock")
  assert.ok(product.slice(0, 3).some((entry) => /Amul Curd/i.test(entry.doc.title)))

  const customer = retrieveDocuments(documents, "Meena ka kitna baaki hai")
  assert.ok(customer.slice(0, 3).some((entry) => /Meena/i.test(entry.doc.title)))

  const summary = retrieveDocuments(documents, "Which product sold the most this week?")
  assert.ok(summary.slice(0, 3).some((entry) => entry.doc.kind === "summary"))

  const newestInvoice = seed.invoices[0]
  const invoice = retrieveDocuments(documents, `invoice ${newestInvoice.number}`)
  assert.ok(invoice.some((entry) => entry.doc.kind === "invoice"))
  const invoiceDoc = documents.find(
    (entry) => entry.id === `invoice:${newestInvoice.id}`
  )
  assert.match(invoiceDoc?.text ?? "", /subtotal/)
  assert.match(invoiceDoc?.text ?? "", /discount/)
  assert.match(invoiceDoc?.text ?? "", /net/)

  const history = retrieveDocuments(documents, "What did Anil buy in his last order?")
  assert.ok(history.some((entry) => /Anil/i.test(entry.doc.title)))
  assert.ok(
    documents.some(
      (entry) =>
        entry.kind === "customer" &&
        /completed purchases/i.test(entry.text) &&
        /Anil/i.test(entry.title)
    )
  )
})

test("RAG snapshot validation rejects unreadable public payloads", () => {
  assert.equal(ragStateFromSnapshot(null), null)
  assert.equal(ragStateFromSnapshot({}), null)
  assert.equal(
    ragStateFromSnapshot({ shop: { id: "s", name: "Shop" }, products: [] }),
    null
  )
  assert.ok(ragStateFromSnapshot(seed))
})

test("RAG grounding rejects invented money and record codes", () => {
  const context =
    "[product:p-curd] PRODUCT Amul Curd | price ₹45.00 per packet | stock 16 packet\n[order:ord-ramesh] ORDER ORD-1048 | total ₹180.00"
  assert.equal(
    isAnswerGrounded("Amul Curd ₹45.00 hai, order ORD-1048.", context).ok,
    true
  )
  assert.deepEqual(isAnswerGrounded("Amul Curd ₹99.00 hai.", context), {
    ok: false,
    reason: "amount",
  })
  assert.deepEqual(isAnswerGrounded("Order ORD-9999 delivered.", context), {
    ok: false,
    reason: "identifier",
  })
})

test("RAG sends retrieved records to Groq and accepts only grounded text", async () => {
  const ragSeed = ragStateFromSnapshot(seed)
  assert.ok(ragSeed)
  const previousKey = process.env.GROQ_API_KEY
  const previousModel = process.env.GROQ_MODEL
  process.env.GROQ_API_KEY = "test-groq-key"
  process.env.GROQ_MODEL = "openai/gpt-oss-20b"
  try {
    let body: {
      model?: string
      max_tokens?: number
      messages?: Array<{ role?: string; content?: string }>
    } = {}
    const fetcher: typeof fetch = async (_input, init) => {
      body = JSON.parse(String(init?.body ?? "{}"))
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        "Bearer test-groq-key"
      )
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Amul Curd ₹45.00 per packet hai, stock 16 packet.",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    }

    const result = await answerShopQuestion({
      state: ragSeed,
      transcript: "Amul Curd ka price aur stock batao",
      fetchImpl: fetcher,
    })
    assert.match(result.message, /₹45\.00/)
    assert.equal(result.model, "openai/gpt-oss-20b")
    assert.ok(result.sources.some((source) => /Amul Curd/i.test(source)))
    assert.match(body.messages?.[1]?.content ?? "", /Amul Curd/)
    assert.doesNotMatch(body.messages?.[0]?.content ?? "", /test-groq-key/)
    assert.equal(body.max_tokens, 700)

    const ungrounded: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Aaj ki sale ₹9,99,999.00 hai." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    await assert.rejects(
      () =>
        answerShopQuestion({
          state: ragSeed,
          transcript: "Aaj ki sale kitni hai?",
          fetchImpl: ungrounded,
        }),
      (error) => error instanceof RagError && error.code === "ungrounded"
    )
  } finally {
    if (previousKey === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = previousKey
    if (previousModel === undefined) delete process.env.GROQ_MODEL
    else process.env.GROQ_MODEL = previousModel
  }
})

test("RAG declines news questions without spending a request", async () => {
  const ragSeed = ragStateFromSnapshot(seed)
  assert.ok(ragSeed)
  const previousKey = process.env.GROQ_API_KEY
  process.env.GROQ_API_KEY = "test-groq-key"
  let called = false
  try {
    const fetcher: typeof fetch = async () => {
      called = true
      return new Response("{}", { status: 200 })
    }
    const result = await answerShopQuestion({
      state: ragSeed,
      transcript: "Aaj ki news kya hai?",
      fetchImpl: fetcher,
    })
    assert.equal(called, false)
    assert.match(result.message, /news|shop records/i)
    assert.doesNotMatch(result.message, /dues|outstanding|₹/i)
    assert.deepEqual(result.sources, [])
  } finally {
    if (previousKey === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = previousKey
  }
})

test("RAG reports an unconfigured key without spending a request", async () => {
  const ragSeed = ragStateFromSnapshot(seed)
  assert.ok(ragSeed)
  const previousKey = process.env.GROQ_API_KEY
  delete process.env.GROQ_API_KEY
  let called = false
  try {
    const fetcher: typeof fetch = async () => {
      called = true
      return new Response("{}", { status: 200 })
    }
    await assert.rejects(
      () =>
        answerShopQuestion({
          state: ragSeed,
          transcript: "Aaj ki sale kitni hai?",
          fetchImpl: fetcher,
        }),
      (error) => error instanceof RagError && error.code === "unconfigured"
    )
    assert.equal(called, false)
  } finally {
    if (previousKey !== undefined) process.env.GROQ_API_KEY = previousKey
  }
})

test("the RAG route fails closed with an honest 503 when the free key is missing", async () => {
  const previous = process.env.GROQ_API_KEY
  delete process.env.GROQ_API_KEY
  try {
    const { GET, POST } = await import("../app/api/digi-ai/ask/route")
    const status = await GET()
    assert.deepEqual(await status.json(), {
      configured: false,
      model: null,
      provider: "groq",
      mode: "bm25-over-shop-records",
    })

    const response = await POST(
      new Request("http://localhost/api/digi-ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: "Aaj ki sale kitni hai?",
          shared: false,
          snapshot: seed,
        }),
      })
    )
    assert.equal(response.status, 503)
    const data = (await response.json()) as { type?: string; detail?: string }
    assert.equal(data.type, "error")
    assert.equal(data.detail, "rag_unconfigured")
  } finally {
    if (previous !== undefined) process.env.GROQ_API_KEY = previous
  }
})

test("the RAG route returns a grounded answer from a mocked free model", async () => {
  const previousKey = process.env.GROQ_API_KEY
  const previousModel = process.env.GROQ_MODEL
  const originalFetch = globalThis.fetch
  process.env.GROQ_API_KEY = "test-groq-key"
  process.env.GROQ_MODEL = "openai/gpt-oss-20b"

  let sent: { messages?: Array<{ role?: string; content?: string }> } = {}
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent = JSON.parse(String(init?.body ?? "{}"))
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: "Amul Curd ₹45.00 per packet hai, stock 16 packet.",
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  }) as typeof fetch

  try {
    const { POST } = await import("../app/api/digi-ai/ask/route")
    const response = await POST(
      new Request("http://localhost/api/digi-ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: "Amul Curd ka price aur stock batao",
          shared: false,
          snapshot: seed,
        }),
      })
    )
    assert.equal(response.status, 200)
    const data = (await response.json()) as {
      type?: string
      message?: string
      model?: string
      sources?: string[]
    }
    assert.equal(data.type, "message")
    assert.match(data.message ?? "", /₹45\.00/)
    assert.equal(data.model, "openai/gpt-oss-20b")
    assert.ok(data.sources?.some((source) => /Amul Curd/i.test(source)))
    assert.match(sent.messages?.[1]?.content ?? "", /Amul Curd/)
    assert.doesNotMatch(sent.messages?.[0]?.content ?? "", /test-groq-key/)
  } finally {
    globalThis.fetch = originalFetch
    if (previousKey === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = previousKey
    if (previousModel === undefined) delete process.env.GROQ_MODEL
    else process.env.GROQ_MODEL = previousModel
  }
})

test("speech helpers detect Hindi and clean symbols", () => {
  assert.equal(isDevanagari("आज की बिक्री"), true)
  assert.equal(isDevanagari("Aaj ki sale"), false)
  assert.equal(speaksHindi("आज की बिक्री बताओ"), true)
  assert.equal(speaksHindi("Aaj ki sale kitni hai batao"), true)
  assert.equal(speaksHindi("What is today's sale?"), false)
  assert.equal(
    speechText("Aaj ki sale ₹1,750.35 hai (2 bill)."),
    "Aaj ki sale rupees 1,750.35 hai (2 bill)."
  )
  assert.equal(
    speechText("Stock is 12% low for ORD-27."),
    "Stock is 12 percent low for order 27."
  )
})

test("online speech picks a male Hindi or British English voice", () => {
  assert.equal(chooseSpeechVoice("Aaj ki sale kitni hai"), "hi")
  assert.equal(chooseSpeechVoice("Today's sale is fine"), "en")
  assert.equal(chooseSpeechVoice("Anything", "hi"), "hi")
  assert.equal(chooseSpeechVoice("आज की बिक्री", "auto"), "hi")
  assert.equal(chooseSpeechVoice("कुछ भी", "en"), "en")
})
