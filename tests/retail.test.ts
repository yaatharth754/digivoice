import { strict as assert } from "node:assert"
import test from "node:test"
import {
  billedLine,
  buildInvoiceNumber,
  computeBill,
  customerBalances,
  dailyLedger,
  findCustomerBalances,
  lineCogsPaise,
  lineTotalPaise,
  orderCogsPaise,
  profitForOrders,
  profitInPeriod,
  topProducts,
} from "../lib/digivoice/billing"
import { matchDeliveryReport } from "../lib/digivoice/delivery"
import { normalizeAppState } from "../lib/digivoice/normalize"
import { parseCommand } from "../lib/digivoice/parser"
import { createSeedState } from "../lib/digivoice/seed"
import type { AppState, EmailEvent, Payment } from "../lib/digivoice/types"
import {
  applyDiscountAction,
  requiresDiscountConfirmation,
  validateDiscountPercent,
} from "../lib/digivoice/discounts"
import {
  buildCustomerProfiles,
  buildRepeatLines,
  findCustomerProfiles,
} from "../lib/digivoice/customer-360"

const seed = createSeedState()
const parse = (text: string) => parseCommand(text, seed)

test("English, Hindi and Hinglish use the same catalogue and units", () => {
  for (const phrase of [
    "add 2 kg basmati rice",
    "दो किलो चावल जोड़ो",
    "do kilo chawal add karo",
  ]) {
    const result = parse(phrase)
    assert.equal(result.intent, "ADD_ITEM")
    assert.equal(result.productId, "p-basmati")
    assert.equal(result.quantity, 2)
    assert.equal(result.unit, "kg")
  }
  assert.equal(parse("add 500 g sugar at 46 rupees").unitPricePaise, 4600)
  assert.equal(parse("add rice").intent, "NEEDS_CLARIFICATION")
  assert.equal(parse("add -2 kg sugar").intent, "NEEDS_CLARIFICATION")
  assert.equal(parse("").intent, "NEEDS_CLARIFICATION")
})
test("cart switching, named priority and queries resolve their intended targets", () => {
  assert.equal(parse("switch to Sunita").orderId, "ord-sunita")
  assert.equal(parse("mark Imran urgent").orderId, "ord-imran")
  assert.equal(parse("आज कितना बेचा").intent, "QUERY_SALES")
  assert.equal(parse("show products").intent, "LIST_PRODUCTS")
  assert.deepEqual(parse("sales from 2026-01-01 to 2026-01-31").customRange, [
    "2026-01-01",
    "2026-01-31",
  ])
  assert.equal(parse("sales from 2026-02-31").intent, "NEEDS_CLARIFICATION")
})
test("priority commands survive possessives, filler words and misheard speech", () => {
  for (const phrase of [
    "Mark Rameshwar's order is urgent.",
    "Mark Rameshwar order urgent",
    "Mark Ramesh Verma's order urgent",
    "make ramesh's order urgent",
    "set Ramesh Verma to urgent",
  ]) {
    const result = parse(phrase)
    assert.equal(result.intent, "SET_PRIORITY", phrase)
    assert.equal(result.orderId, "ord-ramesh", phrase)
    assert.equal(result.priority, "URGENT", phrase)
  }
  for (const phrase of ["mark it urgent", "market is urgent", "mark order urgent"]) {
    const result = parse(phrase)
    assert.equal(result.intent, "SET_PRIORITY", phrase)
    assert.equal(result.orderId, "ord-ramesh", phrase)
  }
  const ask = parse("mark an order as urgent")
  assert.equal(ask.intent, "NEEDS_CLARIFICATION")
  assert.match(ask.message ?? "", /which order/i)
  assert.equal(parse("show urgent orders").intent, "QUERY_SALES")
})
test("named order commands understand possessive and Hinglish phrasing", () => {
  const base = createSeedState()
  const context = {
    products: base.products,
    orders: base.orders,
    activeOrderId: "ord-sunita",
  }
  const named = (text: string) => parseCommand(text, context)

  const priorities: [string, string][] = [
    ["ramesh ko urgent karo", "URGENT"],
    ["ramesh ka order urgent kar do", "URGENT"],
    ["ramesh order ko urgent karo", "URGENT"],
    ["urgent karo ramesh ka order", "URGENT"],
    ["ramesh order urgent please", "URGENT"],
    ["ramesh verma order jaldi", "URGENT"],
    ["ramesh's order high priority", "HIGH"],
    ["normal karo ramesh order", "NORMAL"],
    ["ramesh order low priority", "LOW"],
    ["mark rameshwars order as urgent", "URGENT"],
    ["sunita ko urgent karo", "URGENT"],
  ]
  for (const [phrase, priority] of priorities) {
    const result = named(phrase)
    assert.equal(result.intent, "SET_PRIORITY", phrase)
    assert.equal(result.priority, priority, phrase)
    assert.equal(
      result.orderId,
      phrase.startsWith("sunita") ? "ord-sunita" : "ord-ramesh",
      phrase
    )
  }

  for (const phrase of [
    "isko urgent karo",
    "is order ko urgent karo",
    "yeh order urgent",
  ]) {
    const result = named(phrase)
    assert.equal(result.intent, "SET_PRIORITY", phrase)
    assert.equal(result.orderId, "ord-sunita", phrase)
  }

  const intents: [string, string][] = [
    ["hold ramesh's order", "HOLD_ORDER"],
    ["ramesh order rok do", "HOLD_ORDER"],
    ["ramesh ready karo", "MARK_READY"],
    ["ramesh order taiyar", "MARK_READY"],
    ["ramesh order pending", "MARK_PENDING"],
    ["mark rameshwars order pending", "MARK_PENDING"],
    ["resume ramesh order", "RESUME_ORDER"],
    ["cancel ramesh's order", "CANCEL_ORDER"],
    ["ramesh order radd", "CANCEL_ORDER"],
    ["finalize ramesh order", "FINALIZE_ORDER"],
    ["ramesh order pakka karo", "FINALIZE_ORDER"],
    ["switch to rameshwar", "SWITCH_ORDER"],
  ]
  for (const [phrase, intent] of intents) {
    const result = named(phrase)
    assert.equal(result.intent, intent, phrase)
    assert.equal(result.orderId, "ord-ramesh", phrase)
  }

  assert.equal(named("show urgent orders").intent, "QUERY_SALES")
  assert.equal(named("pending orders").intent, "QUERY_SALES")
  assert.notEqual(named("high price").intent, "SET_PRIORITY")

  const byCode: [string, string, string][] = [
    ["mark ORD-1049 urgent", "SET_PRIORITY", "ord-sunita"],
    ["hold order 1048", "HOLD_ORDER", "ord-ramesh"],
    ["switch to ORD-1050", "SWITCH_ORDER", "ord-imran"],
  ]
  for (const [phrase, intent, orderId] of byCode) {
    const result = named(phrase)
    assert.equal(result.intent, intent, phrase)
    assert.equal(result.orderId, orderId, phrase)
  }
})
test("new cart commands accept cart wording and keep the customer name", () => {
  for (const phrase of [
    "create a new cart for Rahul",
    "create a new cart named Rahul",
    "creates an empty cart named Rahul",
    "new cart for Rahul",
    "naya cart for Rahul",
    "empty cart for Rahul",
    "start an empty cart for Rahul",
    "open a cart for Rahul",
  ]) {
    const result = parse(phrase)
    assert.equal(result.intent, "CREATE_ORDER", phrase)
    assert.equal(result.customerName?.toLowerCase(), "rahul", phrase)
    assert.equal(result.productName, undefined, phrase)
    assert.equal(result.addItem, undefined, phrase)
  }
  const combined = parse("create a new cart for Rahul and add 2 Amul curd")
  assert.equal(combined.intent, "CREATE_ORDER")
  assert.equal(combined.customerName, "Rahul")
  assert.equal(combined.addItem?.productId, "p-curd")
  assert.equal(combined.addItem?.quantity, 2)
  assert.equal(parse("add 1 packet Amul curd").intent, "ADD_ITEM")
  assert.equal(parse("add 1 packet Amul curd").productId, "p-curd")
  assert.equal(parse("open Sunita order").intent, "SWITCH_ORDER")
  assert.equal(
    parse("add 2 kg rice to Sunita ka cart").orderId,
    "ord-sunita"
  )
  assert.equal(
    parse("remove Amul Curd from Sunita cart").orderId,
    "ord-sunita"
  )
})

test("order-level commands target a named cart instead of the active one", () => {
  const base = createSeedState()
  const rahul = {
    ...base.orders[0],
    id: "ord-rahul",
    customerName: "Rahul",
    items: [],
    history: [],
    totalPaise: 0,
    status: "DRAFT" as const,
  }
  const context = {
    products: base.products,
    orders: [...base.orders, rahul],
    activeOrderId: "ord-ramesh",
  }
  const named = (text: string) => parseCommand(text, context)
  for (const phrase of [
    "cancel rahul cart",
    "hold rahul order",
    "resume rahul order",
    "mark rahul ready",
    "mark rahul pending",
    "add 2 kg rice to rahul cart",
    "remove rice from rahul cart",
  ]) {
    assert.equal(named(phrase).orderId, "ord-rahul", phrase)
  }
  assert.equal(named("cancel rahul cart").intent, "CANCEL_ORDER")
  assert.equal(named("hold rahul order").intent, "HOLD_ORDER")
  assert.equal(named("resume rahul order").intent, "RESUME_ORDER")
  assert.equal(named("mark rahul ready").intent, "MARK_READY")
  assert.equal(named("mark rahul pending").intent, "MARK_PENDING")
  assert.equal(named("cancel sunita cart").orderId, "ord-sunita")
})

test("spoken numbers and a trailing full stop still resolve the product", () => {
  const spoken = parse("Create a new cart for Rahul and add two packets of amul curd.")
  assert.equal(spoken.intent, "CREATE_ORDER")
  assert.equal(spoken.customerName, "Rahul")
  assert.equal(spoken.addItem?.productId, "p-curd")
  assert.equal(spoken.addItem?.quantity, 2)
  assert.equal(parse("add two packets of Amul curd").quantity, 2)
  assert.equal(parse("add twenty five packets of Amul curd").quantity, 25)
  assert.equal(parse("add a packet of Amul curd").quantity, 1)
  assert.equal(parse("add half kilo onion").quantity, 0.5)
  assert.equal(parse("add 2 kg basmati rice").quantity, 2)
})
test("billing converts units before rounding, discounts before tax", () => {
  assert.equal(lineTotalPaise(1, "piece", 1200, "dozen"), 100)
  const item = {
    ...seed.orders[0].items[0],
    quantity: 500,
    unit: "g" as const,
    productUnit: "kg" as const,
    unitPricePaise: 9500,
    lineTotalPaise: 4750,
    discountPercent: 10,
    taxPercent: 5,
  }
  assert.deepEqual(computeBill([item], 5), {
    subtotalPaise: 4750,
    discountPaise: 475,
    taxPaise: 214,
    totalPaise: 4489,
  })
  assert.equal(billedLine(item), 4489)
  assert.equal(
    buildInvoiceNumber("INV", [], new Date(2026, 0, 10)),
    "INV-20260110-0001"
  )
})
test("charts and product volumes use only finalized sales and convert mixed quantities", () => {
  const item = {
    ...seed.orders[0].items[0],
    quantity: 500,
    unit: "g" as const,
    productUnit: "kg" as const,
  }
  const sale = {
    ...seed.orders[0],
    status: "FINALIZED" as const,
    finalizedAt: new Date().toISOString(),
    items: [item],
  }
  const orders = [sale, seed.orders[0]]
  assert.equal(topProducts(orders, "today")[0].quantity, 0.5)
  assert.equal(dailyLedger(orders, seed.products).at(-1)?.orders, 1)
})
test("cost snapshots produce stable gross profit and flag missing costs", () => {
  const item = {
    ...seed.orders[0].items[0],
    quantity: 500,
    unit: "g" as const,
    productUnit: "kg" as const,
    unitPricePaise: 9500,
    costPaise: 7000,
    lineTotalPaise: 4750,
    discountPercent: 10,
    taxPercent: 5,
  }
  assert.equal(lineCogsPaise(item), 3500)
  const order = {
    ...seed.orders[0],
    status: "FINALIZED" as const,
    finalizedAt: new Date().toISOString(),
    items: [item],
    subtotalPaise: 4750,
    discountPaise: 475,
    taxPaise: 214,
    totalPaise: 4489,
  }
  assert.deepEqual(orderCogsPaise(order), { cogsPaise: 3500, missing: [] })
  const profit = profitForOrders([order])
  assert.equal(profit.salesPaise, 4275)
  assert.equal(profit.grossProfitPaise, 775)
  assert.equal(profit.complete, true)
  assert.equal(profitInPeriod([order], "today").orders, 1)

  const withoutCost = { ...order, items: [{ ...item, costPaise: undefined }] }
  const estimate = profitForOrders([withoutCost])
  assert.equal(estimate.complete, false)
  assert.deepEqual(estimate.missing, [item.name])
})

test("customer outstanding uses phone first, then name, and reports ambiguous matches", () => {
  const invoice = seed.invoices[0]
  const payment: Payment = {
    id: "pay-test",
    invoiceId: invoice.id,
    customerName: invoice.customerName,
    customerPhone: invoice.customerPhone,
    amountPaise: 5000,
    method: "cash",
    createdAt: new Date().toISOString(),
    createdVia: "manual",
  }
  const balances = customerBalances([invoice], [payment])
  assert.equal(balances.length, 1)
  assert.equal(balances[0].billedPaise, invoice.totalPaise)
  assert.equal(balances[0].paidPaise, 5000)
  assert.equal(balances[0].outstandingPaise, invoice.totalPaise - 5000)
  assert.equal(
    findCustomerBalances(
      balances,
      invoice.customerPhone!.replace(/\D/g, "").slice(-10)
    )[0]?.key,
    balances[0].key
  )
  assert.equal(findCustomerBalances(balances, "anil")[0]?.name, invoice.customerName)
  const twin = customerBalances(
    [
      invoice,
      {
        ...invoice,
        id: "inv-twin",
        number: "INV-TWIN",
        customerName: invoice.customerName,
        customerPhone: undefined,
      },
    ],
    []
  )
  assert.equal(findCustomerBalances(twin, "anil").length, 2)
})

test("legacy snapshots gain payments and cost snapshots without changing totals", () => {
  const { payments: _payments, ...legacyBase } = seed
  const legacy = legacyBase as AppState
  legacy.products = legacy.products.map((product) => ({
    ...product,
    costPaise: undefined,
  }))
  legacy.orders = legacy.orders.map((order) => ({
    ...order,
    items: order.items.map((item) => ({ ...item, costPaise: undefined })),
  }))
  legacy.invoices = legacy.invoices.map((invoice) => ({
    ...invoice,
    items: invoice.items.map((item) => ({ ...item, costPaise: undefined })),
  }))
  const normalized = normalizeAppState(legacy)
  assert.ok(Array.isArray(normalized.payments))
  assert.equal(normalized.invoices[0].totalPaise, seed.invoices[0].totalPaise)
  assert.equal(normalized.invoices[0].items[0].costPaise, undefined)
  assert.equal(normalized.orders[0].items[0].costPaise, undefined)
})

test("delivery and bounce receipts must match the outbound invoice and recipient", () => {
  const event: EmailEvent = {
    id: "em",
    status: "SENT",
    invoiceId: "inv",
    subject: "Invoice",
    recipient: "buyer@example.test",
    providerId: "<test@example.test>",
    at: "",
  }
  const report =
    "Content-Type: message/delivery-status\r\n\r\nOriginal-Envelope-Id: inv\r\n\r\nFinal-Recipient: rfc822; buyer@example.test\r\nAction: delivered\r\n"
  assert.equal(matchDeliveryReport(report, "inv", [event])?.status, "DELIVERED")
  assert.equal(
    matchDeliveryReport(report.replace("delivered", "failed"), "inv", [event])
      ?.status,
    "BOUNCED"
  )
  assert.equal(
    matchDeliveryReport(report.replace("buyer@", "other@"), "inv", [event]),
    undefined
  )
})

test("discount commands never turn percentages into prices", () => {
  const percentage = parse("add 2kg rice at 10% discount")
  assert.equal(percentage.intent, "ADD_ITEM_WITH_DISCOUNT")
  assert.equal(percentage.discountPercent, 10)
  assert.equal(percentage.unitPricePaise, undefined)
  assert.equal(percentage.productId, "p-basmati")

  const rupees = parse("add 2kg rice at 10 rupees")
  assert.equal(rupees.intent, "ADD_ITEM")
  assert.equal(rupees.unitPricePaise, 1000)
  assert.equal(rupees.discountPercent, undefined)

  assert.equal(parse("give 5% discount on rice").intent, "SET_ITEM_DISCOUNT")
  assert.equal(parse("rice pe 5% discount lagao").intent, "SET_ITEM_DISCOUNT")
  assert.equal(parse("remove discount from rice").intent, "CLEAR_ITEM_DISCOUNT")
  assert.equal(parse("change rice discount to 12%").intent, "SET_ITEM_DISCOUNT")
  assert.equal(parse("add 1kg rice -5% discount").intent, "NEEDS_CLARIFICATION")
  assert.equal(parse("add 1kg rice 101% discount").intent, "NEEDS_CLARIFICATION")
})

test("multi-item discount commands map each percentage to the right product", () => {
  const parsed = parse("add 2kg rice 5% and 2kg sugar 10%")
  assert.equal(parsed.intent, "ADD_ITEM_WITH_DISCOUNT")
  assert.deepEqual(
    parsed.items?.map((line) => [
      line.productId,
      line.quantity,
      line.discountPercent,
    ]),
    [
      ["p-basmati", 2, 5],
      ["p-sugar", 2, 10],
    ]
  )
})

test("discount validation rejects unsafe values and confirms above 20%", () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, -1, 101]) {
    assert.equal(validateDiscountPercent(value).ok, false)
  }
  assert.equal(validateDiscountPercent(0).ok, false)
  assert.equal(validateDiscountPercent(0, { allowZero: true }).ok, true)
  assert.equal(requiresDiscountConfirmation(20), false)
  assert.equal(requiresDiscountConfirmation(20.01), true)
})

test("discount writes are deterministic and atomic", () => {
  const state = createSeedState()
  const before = state.orders.find((order) => order.id === "ord-ramesh")!
  const applied = applyDiscountAction(state, {
    kind: "ADD_ITEMS",
    orderId: "ord-ramesh",
    items: [
      { productId: "p-sugar", quantity: 1, unit: "kg", discountPercent: 10 },
    ],
  })
  assert.equal(applied.ok, true)
  const after = applied.state.orders.find((order) => order.id === "ord-ramesh")!
  const added = after.items.find((item) => item.productId === "p-sugar")
  assert.equal(added?.discountPercent, 10)
  assert.equal(after.items.length, before.items.length + 1)
  assert.equal(
    after.discountPaise,
    state.orders.find((order) => order.id === "ord-ramesh")!.discountPaise +
      Math.round((added!.lineTotalPaise * 10) / 100)
  )

  const atomic = applyDiscountAction(state, {
    kind: "ADD_ITEMS",
    orderId: "ord-ramesh",
    items: [
      { productId: "p-sugar", quantity: 1, unit: "kg", discountPercent: 5 },
      { productId: "missing", quantity: 1, unit: "kg", discountPercent: 5 },
    ],
  })
  assert.equal(atomic.ok, false)
  assert.equal(atomic.state, state)

  const basmati = before.items.find((item) => item.productId === "p-basmati")!
  const set = applyDiscountAction(state, {
    kind: "SET_ITEM",
    orderId: "ord-ramesh",
    itemId: basmati.id,
    discountPercent: 25,
  })
  assert.equal(set.ok, true)
  assert.equal(
    set.state.orders
      .find((order) => order.id === "ord-ramesh")!
      .items.find((item) => item.id === basmati.id)?.discountPercent,
    25
  )

  const cleared = applyDiscountAction(set.state, {
    kind: "CLEAR_ITEM",
    orderId: "ord-ramesh",
    itemId: basmati.id,
  })
  assert.equal(cleared.ok, true)
  assert.equal(
    cleared.state.orders
      .find((order) => order.id === "ord-ramesh")!
      .items.find((item) => item.id === basmati.id)?.discountPercent,
    0
  )
})

test("Customer 360 reads completed invoices and ignores open carts", () => {
  const state = createSeedState()
  const profiles = buildCustomerProfiles(state.invoices, state.payments, state.orders)
  const ramesh = profiles.find((profile) => profile.name === "Ramesh Verma")
  assert.ok(ramesh)
  assert.equal(ramesh.invoiceCount, 0)
  assert.equal(ramesh.billedPaise, 0)
  assert.ok(ramesh.openOrders.length > 0)

  const anil = profiles.find((profile) => profile.name === "Anil Gupta")
  assert.ok(anil)
  assert.equal(anil.invoiceCount, 1)
  const invoice = state.invoices.find(
    (entry) => entry.customerName === "Anil Gupta"
  )!
  const purchase = anil.purchases[0]
  assert.equal(purchase.invoiceId, invoice.id)
  assert.equal(purchase.totalPaise, invoice.totalPaise)
  assert.equal(
    purchase.items.reduce((sum, item) => sum + item.billedPaise, 0),
    anil.purchases[0].items.reduce((sum, item) => sum + item.billedPaise, 0)
  )
  assert.ok(anil.products.length > 0)

  assert.deepEqual(
    findCustomerProfiles(profiles, "Anil").map((profile) => profile.name),
    ["Anil Gupta"]
  )
  assert.deepEqual(
    findCustomerProfiles(profiles, "98790").map((profile) => profile.name),
    ["Suresh Patel"]
  )
  assert.deepEqual(
    findCustomerProfiles(profiles, "anil.gupta@example.com").map((profile) => profile.name),
    ["Anil Gupta"]
  )
  assert.equal(findCustomerProfiles(profiles, "   ").length, profiles.length)
})

test("repeat last order prices from the current catalogue and reports missing items", () => {
  const state = createSeedState()
  const profiles = buildCustomerProfiles(state.invoices, state.payments, state.orders)
  const anil = profiles.find((profile) => profile.name === "Anil Gupta")!
  const purchase = anil.purchases[0]
  const current = state.products.map((product) =>
    product.id === "p-basmati" ? { ...product, pricePaise: 9999 } : product
  )
  const preview = buildRepeatLines(purchase, current, state.shop.taxPercent)
  assert.equal(preview.missing.length, 0)
  const basmati = preview.lines.find((line) => line.productId === "p-basmati")
  assert.equal(basmati?.unitPricePaise, 9999)

  const removed = current.map((product) =>
    product.id === "p-basmati" ? { ...product, active: false } : product
  )
  const blocked = buildRepeatLines(purchase, removed, state.shop.taxPercent)
  assert.ok(blocked.missing.includes("Basmati Rice"))
  assert.equal(
    blocked.lines.some((line) => line.productId === "p-basmati"),
    false
  )
})

test("parser handles fractions, reduce, double, halve, redo, and guards inventory/waste", () => {
  const state = createSeedState()
  const active = state.orders.find((o) => o.id === state.activeOrderId)!
  const context = {
    products: state.products,
    orders: [
      {
        ...active,
        items: [
          {
            id: "i-1",
            productId: "p-basmati",
            name: "Basmati Rice",
            quantity: 2,
            unit: "kg" as const,
            productUnit: "kg" as const,
            unitPricePaise: 9500,
            discountPercent: 0,
            taxPercent: 5,
            lineTotalPaise: 19000,
          },
        ],
      },
    ],
    activeOrderId: active.id,
  }
  const frac = parseCommand("Add 1/2 kg sugar.", context)
  assert.equal(frac.intent, "ADD_ITEM")
  assert.equal(frac.quantity, 0.5)
  assert.equal(frac.unit, "kg")

  const inc = parseCommand("Increase Basmati Rice by 5 kg.", context)
  assert.equal(inc.intent, "ADD_ITEM")
  assert.equal(inc.quantity, 5)

  const red = parseCommand("Reduce rice by 500 grams.", context)
  assert.equal(red.intent, "REMOVE_ITEM")
  assert.equal(red.quantity, 500)
  assert.equal(red.unit, "g")

  const dbl = parseCommand("Double the rice quantity.", context)
  assert.equal(dbl.intent, "UPDATE_ITEM")
  assert.equal(dbl.quantity, 4)

  const half = parseCommand("Make it half.", context)
  assert.equal(half.intent, "UPDATE_ITEM")
  assert.equal(half.quantity, 1)

  const redo = parseCommand("Redo last action.", context)
  assert.equal(redo.intent, "REDO_ACTION")

  assert.equal(parseCommand("2 packets of milk got damaged.", context).intent, "NEEDS_CLARIFICATION")
  assert.equal(parseCommand("Change rice selling price to 99.", context).intent, "NEEDS_CLARIFICATION")
})
