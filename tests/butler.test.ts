import assert from "node:assert/strict"
import test from "node:test"
import {
  BUTLER_KNOWLEDGE,
  recognizeButler,
} from "../lib/digi-ai/butler-knowledge"
import { planButlerTurn } from "../lib/digi-ai/butler-turn"
import { BUTLER_CONTEXT_TTL_MS } from "../lib/digi-ai/butler-context"
import { butlerIssue, toolResult } from "../lib/digi-ai/butler-responses"
import { emptyState, applyWriteTool } from "../lib/digi-ai/tool-executor"
import { computeBill, recalculateOrder } from "../lib/digivoice/billing"
import { applyDiscountAction } from "../lib/digivoice/discounts"
import { parseCommand, parseProductCreation } from "../lib/digivoice/parser"
import { wasteStock } from "../lib/digivoice/transactions"
import { createSeedState } from "../lib/digivoice/seed"
import type {
  AppState,
  Order,
  OrderItem,
  Invoice,
} from "../lib/digivoice/types"
import prompts from "./butler-utterances.json"

const now = Date.parse("2026-12-12T09:30:00+05:30")
const at = new Date(now).toISOString()
const products = createSeedState().products
const rice: OrderItem = {
  id: "line-rice",
  productId: "p-basmati",
  name: "Basmati Rice",
  quantity: 2,
  unit: "kg",
  productUnit: "kg",
  unitPricePaise: 10_000,
  costPaise: 6_000,
  discountPercent: 0,
  taxPercent: 5,
  lineTotalPaise: 20_000,
}
const order = (
  id: string,
  name: string,
  status: Order["status"],
  items = [rice]
) =>
  recalculateOrder(
    {
      id,
      code: id.toUpperCase(),
      customerName: name,
      customerEmail: name.toLowerCase() + "@example.test",
      status,
      items,
      history: [],
      createdAt: at,
      updatedAt: at,
      priority: "NORMAL",
      ...(status === "FINALIZED" && { finalizedAt: at }),
      totalPaise: 0,
      subtotalPaise: 0,
      discountPaise: 0,
      taxPaise: 0,
    },
    5
  )
const cart = order("ORD-101", "Rahul", "DRAFT")
const sold = order("ORD-102", "Rahul", "FINALIZED", [{ ...rice, quantity: 10 }])
const invoice: Invoice = {
  id: "invoice-105",
  number: "INV-20261212-105",
  orderId: sold.id,
  customerName: sold.customerName,
  customerEmail: sold.customerEmail,
  subtotalPaise: sold.subtotalPaise,
  discountPaise: sold.discountPaise,
  totalPaise: sold.totalPaise,
  taxPaise: sold.taxPaise,
  taxPercent: 5,
  taxLabel: "GST",
  createdAt: at,
  items: sold.items,
  emailStatus: "NOT_SENT",
}
const shop: AppState = {
  ...emptyState(),
  products,
  orders: [cart, sold, order("ORD-103", "Amit", "READY")],
  invoices: [invoice],
  activeOrderId: cart.id,
}

for (const [utterance, expected] of prompts) {
  test(`Brief: ${utterance}`, () => {
    assert.equal(recognizeButler(utterance)?.intent, expected)
    assert.equal(
      planButlerTurn(utterance, shop, undefined, now)?.request.intent,
      expected
    )
  })
}

const entities: Record<string, string> = {
  customer: "Rahul",
  product: "rice",
  quantity: "3 kg",
  items: "2 kg rice",
  percent: "10",
  amount: "250",
  invoice: "105",
  order: "ORD-101",
  method: "cash",
  limit: "10",
  brand: "Amul",
  barcode: "1234567890123",
  expense: "delivery",
  opening: "1000",
  payouts: "200",
  counted: "800",
  section: "invoices",
  theme: "dark",
  phone: "9876543210",
  email: "rahul@example.test",
  category: "groceries",
  alias: "basmati",
  newName: "Premium Rice",
}
for (const [category, definitions] of Object.entries(BUTLER_KNOWLEDGE)) {
  test(`All ${category} examples select their own intent and capture their slots`, () => {
    for (const [intent, examples] of Object.entries(definitions)) {
      for (const example of examples as string[]) {
        const expected: Record<string, string> = {}
        const phrase = example.replace(/\{(\w+)\}/g, (_, slot: string) => {
          expected[slot] = entities[slot]
          return expected[slot]
        })
        const parsed = recognizeButler(phrase)
        assert.equal(parsed?.intent, intent, phrase)
        assert.deepEqual({ ...parsed?.entities }, expected, phrase)
      }
    }
  })
}

test("Customer follow-ups resolve the same record, detect duplicates and expire", () => {
  const turn = planButlerTurn("Find customer Rahul", shop, undefined, now)!
  assert.equal(turn.entries?.[0], "rahul@example.test")
  const due = planButlerTurn(
    "How much does he owe me",
    shop,
    turn.context,
    now + 1
  )
  assert.match(due?.message ?? "", /Rahul.*₹1,050\.00/)
  const followUp = planButlerTurn(
    "How much does that customer owe me",
    shop,
    turn.context,
    now + 10
  )!
  assert.match(followUp.message, /Rahul.*₹1,050\.00/)
  assert.match(
    planButlerTurn(
      "How much does that customer owe me",
      shop,
      turn.context,
      now + BUTLER_CONTEXT_TTL_MS
    )!.message,
    /expired/
  )
  const second = { ...invoice, id: "other", customerPhone: "9999999999" }
  const ambiguous = planButlerTurn(
    "Find customer Rahul",
    { ...shop, invoices: [invoice, second] },
    undefined,
    now
  )!
  assert.match(ambiguous.message, /more than one customer/)
  assert.equal(ambiguous.entries?.length, 2)
})

test("Cart additions, bulk entities, partial removal and repeat stay scoped to the cart", () => {
  const add = planButlerTurn(
    "Add 2 kg sugar and 1 kg rice",
    shop,
    undefined,
    now
  )!
  assert.equal(add.action?.type, "command")
  if (add.action?.type !== "command") throw new Error("No cart command")
  const parsed = parseCommand(add.action.command, { ...shop })
  assert.deepEqual(
    parsed.items?.map((item) => [item.productName, item.quantity, item.unit]),
    [
      ["Sugar", 2, "kg"],
      ["Basmati Rice", 1, "kg"],
    ]
  )
  const remove = planButlerTurn("Remove 500 g rice", shop, undefined, now)!
  assert.deepEqual(remove.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 1.5,
  })
  assert.equal(
    planButlerTurn("Remove 3 kg rice", shop, undefined, now)?.action,
    undefined
  )
  const focus = {
    ...remove.context,
    lastAdd: { cartId: cart.id, command: "add 2 kg rice" },
  }
  const correction = planButlerTurn(
    "Actually make it ३ किलो",
    shop,
    focus,
    now + 1
  )!
  assert.equal(correction.context.language, "hi")
  assert.deepEqual(correction.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 3,
  })
  const repeat = planButlerTurn(
    "Add the same items again",
    shop,
    focus,
    now + 1
  )!
  assert.equal(repeat.action?.type, "discount")
  const pricedShop = {
    ...shop,
    products: products.map((product) =>
      product.id === rice.productId
        ? { ...product, pricePaise: rice.unitPricePaise }
        : product
    ),
  }
  if (repeat.action?.type !== "discount") throw new Error("No repeat")
  const result = applyDiscountAction(pricedShop, repeat.action.discount, at)
  assert.equal(result.ok, true)
  assert.equal(
    result.state.orders.find((order) => order.id === cart.id)?.items[0]
      .quantity,
    4
  )
  const switched = { ...shop, activeOrderId: "ORD-103" }
  assert.equal(
    planButlerTurn("Add the same items again", switched, focus, now + 1)
      ?.action,
    undefined
  )
})

test("Fixed and bill-wide discounts use the same calculations for cart and invoice", () => {
  const flat = planButlerTurn(
    "Give ₹20 off on this item",
    shop,
    undefined,
    now
  )!
  assert.ok(flat.confirmation)
  assert.equal(flat.action?.type, "discount")
  if (flat.action?.type !== "discount") throw new Error("No fixed discount")
  const discounted = applyDiscountAction(shop, flat.action.discount, at)
  assert.equal(discounted.ok, true)
  assert.equal(discounted.state.orders[0].discountPaise, 2_000)
  const whole = planButlerTurn(
    "Give 5% discount on the whole bill",
    discounted.state,
    flat.context,
    now
  )!
  assert.ok(whole.confirmation)
  if (whole.action?.type !== "discount") throw new Error("No bill discount")
  const result = applyDiscountAction(
    discounted.state,
    whole.action.discount,
    at
  )
  assert.equal(result.state.orders[0].discountPaise, 2_900)
  assert.equal(computeBill(result.state.orders[0].items, 5).totalPaise, 17_955)
  assert.equal(result.state.orders[0].history.length, 2)
  assert.equal(
    planButlerTurn("Give ₹500 off on this item", shop, undefined, now)?.action,
    undefined
  )
})

test("Payments ask for missing slots, use the ledger, and format only a successful result", () => {
  const initial = planButlerTurn(
    "Rahul paid through UPI",
    shop,
    undefined,
    now
  )!
  assert.match(initial.message, /How much/)
  assert.equal(initial.proposal, undefined)
  const next = planButlerTurn("₹500", shop, initial.context, now + 1)!
  assert.equal(next.proposal?.name, "record_customer_payment")
  assert.equal(next.proposal?.arguments.amount_rupees, 500)
  assert.equal(shop.payments.length, 0)
  const saved = applyWriteTool(
    next.proposal!.name,
    next.proposal!.arguments,
    shop,
    at
  )
  assert.equal(saved.ok, true)
  assert.match(
    toolResult("en", "record_customer_payment", saved.result)!,
    /₹500\.00.*₹550\.00/
  )
  assert.match(
    toolResult("hi", "record_customer_payment", saved.result)!,
    /भुगतान/
  )
  const rejected = planButlerTurn(
    "Rahul paid ₹5000 through UPI",
    shop,
    undefined,
    now
  )!
  assert.equal(rejected.proposal, undefined)
  assert.doesNotMatch(rejected.message, /recorded|confirmed/)
})

test("Stock conversion records real adjustments and protects against negatives", () => {
  const turn = planButlerTurn(
    "५०० ग्राम चावल स्टॉक में जोड़ो",
    shop,
    undefined,
    now
  )!
  assert.equal(turn.context.language, "hi")
  assert.equal(turn.proposal?.arguments.quantity, 0.5)
  const applied = applyWriteTool(
    "update_inventory",
    turn.proposal!.arguments,
    shop,
    at
  )
  assert.equal(applied.ok, true)
  assert.equal(applied.state.stockChanges?.length, 1)
  const report = planButlerTurn(
    "Show today's stock changes",
    applied.state,
    undefined,
    now
  )!
  assert.match(report.entries?.[0] ?? "", /Basmati Rice/)
  assert.equal(
    planButlerTurn("Reduce 999999 kg rice", shop, undefined, now)?.proposal,
    undefined
  )
})

test("Invoices remain immutable and send or print requests use a selected invoice", () => {
  const found = planButlerTurn("Find invoice number 105", shop, undefined, now)!
  assert.equal(found.context.invoiceId, invoice.id)
  assert.match(found.message, /INV-20261212-105/)
  assert.equal(
    planButlerTurn("Print this bill", shop, found.context, now + 1)?.action
      ?.type,
    "invoiceFile"
  )
  assert.equal(
    planButlerTurn("Cancel this bill", shop, found.context, now + 1)?.action,
    undefined
  )
  assert.equal(
    planButlerTurn("Send him his bill", shop, found.context, now + 1)?.action
      ?.type,
    "sendBill"
  )
  const draft = planButlerTurn(
    "Send Rahul his bill",
    shop,
    found.context,
    now + 1
  )!
  assert.equal(draft.action?.type, "sendBill")
  assert.ok(draft.confirmation)
  assert.equal(
    planButlerTurn("Generate the bill", shop, undefined, now)?.proposal,
    undefined
  )
  const ready = planButlerTurn(
    "Generate the bill for Amit",
    shop,
    undefined,
    now
  )!
  assert.equal(ready.proposal?.arguments.order, "ORD-103")
})

test("Catalogue, expenses, reconciliation and reports use actual records and confirmations", () => {
  const barcode = planButlerTurn(
    "Update the barcode for rice",
    shop,
    undefined,
    now
  )!
  assert.match(barcode.message, /8- to 14-digit/)
  const update = planButlerTurn(
    "1234567890123",
    shop,
    barcode.context,
    now + 1
  )!
  assert.equal(update.action?.type, "patchProduct")
  assert.ok(update.confirmation)
  const draft = planButlerTurn(
    "Record ₹500 electricity expense",
    shop,
    undefined,
    now
  )!
  assert.ok(draft.confirmation)
  assert.deepEqual(draft.action, {
    type: "expense",
    description: "electricity",
    amountPaise: 50_000,
  })
  const report = planButlerTurn(
    "आज के खर्च दिखाओ",
    {
      ...shop,
      expenses: [
        {
          id: "expense-1",
          description: "electricity",
          amountPaise: 50_000,
          at,
        },
      ],
    },
    undefined,
    now
  )!
  assert.match(report.message, /₹500\.00.*खर्च/)
  const close = planButlerTurn(
    "Opening ₹1000, cash payouts ₹200, counted ₹750",
    shop,
    undefined,
    now
  )!
  assert.equal(close.action?.type, "close")
  assert.match(close.confirmation ?? "", /-₹50\.00/)
  const sales = planButlerTurn(
    "How much did I sell today?",
    shop,
    undefined,
    now
  )!
  assert.match(sales.message, /₹1,050\.00, sir/)
  assert.equal(
    planButlerTurn("Show it again", shop, sales.context, now + 10)?.message,
    sales.message
  )
  assert.match(
    planButlerTurn("How much did I sell today?", emptyState(), undefined, now)!
      .message,
    /₹0\.00/
  )
  assert.match(
    planButlerTurn(
      "Remind me to pay a supplier tomorrow",
      shop,
      undefined,
      now
    )!.proposal?.arguments.due_label as string,
    /2026-12-13/
  )
  assert.doesNotMatch(butlerIssue("hinglish", "network"), /successful|ho gaya/)
})

test("cart opening reuses the exact current customer and never proposes an invoice", () => {
  for (const phrase of [
    "Open a cart for Rahul.",
    "Open Rahul's cart.",
    "Create a cart for Rahul.",
    "Start billing for Rahul.",
    "Make a bill for Rahul.",
    "Select Rahul and open his cart.",
    "Rahul ke liye cart kholo.",
    "Rahul ka cart kholo.",
    "Rahul ke naam se cart banao.",
    "Rahul ki billing start karo.",
    "Rahul ka naya bill banao.",
    "Open a card for Rahul.",
    "Open a guard for Rahu.",
    "Ópán á kard for Ráhúl.",
    "Rahul ka kard kholo.",
    "Create a new cart for Rahul",
  ]) {
    const turn = planButlerTurn(phrase, shop, undefined, now)!
    assert.deepEqual(turn?.action, { type: "switchCart", id: cart.id }, phrase)
    assert.equal(turn.proposal, undefined)
    assert.equal(cart.items[0].quantity, 2)
  }
  assert.equal(recognizeButler("Rahul paid through card")?.intent, "payment")
  assert.equal(recognizeButler("Show my guard schedule"), null)
  assert.equal(
    planButlerTurn("Open a cart for Nobody", shop)?.action,
    undefined
  )
  const known = planButlerTurn("Open a cart for Rahul", {
    ...shop,
    orders: [sold],
  })!
  assert.equal(known.action?.type, "newCart")
  const duplicate = { ...invoice, id: "another", customerPhone: "9876543210" }
  assert.equal(
    planButlerTurn("Open a cart for Rahul", {
      ...shop,
      invoices: [invoice, duplicate],
    })?.action,
    undefined
  )
  const selected = planButlerTurn("Open Rahul's cart", shop, undefined, now)!
  assert.ok(
    planButlerTurn("Give him 5% discount", shop, selected.context, now + 1)
      ?.confirmation
  )
  assert.equal(
    planButlerTurn(
      "Give him 5% discount",
      { ...shop, activeOrderId: "ORD-103" },
      selected.context,
      now + 1
    )?.confirmation,
    undefined
  )
})

test("removing or cancelling a named or active cart asks confirmation without confusing item removal", () => {
  for (const phrase of [
    "Remove Rahul's cart.",
    "Delete Rahul's cart.",
    "Cancel Rahul's cart.",
    "Rahul ka cart hatao.",
    "Remove cart for Rahul.",
    "Cancel order ORD-101.",
  ]) {
    const turn = planButlerTurn(phrase, shop, undefined, now)!
    assert.deepEqual(turn.action, { type: "cancelCart", id: cart.id }, phrase)
    assert.match(turn.confirmation ?? "", /Rahul/i, phrase)
  }

  for (const phrase of ["Remove the cart.", "Delete this cart.", "Cart hatao."]) {
    const turn = planButlerTurn(phrase, shop, undefined, now)!
    assert.deepEqual(turn.action, { type: "cancelCart", id: cart.id }, phrase)
  }

  const missing = planButlerTurn("Remove Aditya's cart.", shop, undefined, now)!
  assert.equal(missing.action, undefined)
  assert.match(missing.message, /open cart for Aditya/i)

  const invoiced = planButlerTurn("Cancel order ORD-102.", shop, undefined, now)!
  assert.equal(invoiced.action, undefined)
  assert.match(invoiced.message, /already has an invoice/i)

  assert.notEqual(
    recognizeButler("Remove Basmati Rice from Rahul's cart.")?.intent,
    "cancelCart"
  )
})

test("quantity ops distinguish add, set, reduce, full remove, double, halve and undo/redo", () => {
  for (const phrase of [
    "Add 5 kg rice.",
    "Add another 5 kg rice.",
    "Increase rice by 5 kg.",
  ]) {
    const turn = planButlerTurn(phrase, shop, undefined, now)!
    assert.equal(turn.action?.type, "command", phrase)
  }

  const reduced = planButlerTurn("Reduce rice by 500 grams.", shop, undefined, now)!
  assert.deepEqual(reduced.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 1.5,
  })

  const partialRemove = planButlerTurn("Remove 1 kg rice.", shop, undefined, now)!
  assert.deepEqual(partialRemove.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 1,
  })

  const fullRemove = planButlerTurn("Delete rice from the cart.", shop, undefined, now)!
  assert.deepEqual(fullRemove.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 0,
  })

  const doubled = planButlerTurn("Double the rice quantity.", shop, undefined, now)!
  assert.deepEqual(doubled.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 4,
  })

  const halved = planButlerTurn("Make it half.", shop, undefined, now)!
  assert.deepEqual(halved.action, {
    type: "quantity",
    orderId: cart.id,
    itemId: rice.id,
    quantity: 1,
  })

  // Named-cart item add/remove targets Amit even when Rahul's cart is active.
  const amitCart = shop.orders.find((o) => o.customerName === "Amit")!
  const amitDraft = {
    ...shop,
    orders: shop.orders.map((o) =>
      o.id === amitCart.id ? { ...o, status: "DRAFT" as const } : o
    ),
  }
  const removeFromAmit = planButlerTurn(
    "Remove Basmati Rice from Amit's cart.",
    amitDraft,
    undefined,
    now
  )!
  assert.deepEqual(removeFromAmit.action, {
    type: "quantity",
    orderId: amitCart.id,
    itemId: rice.id,
    quantity: 0,
  })
  const addToAmit = planButlerTurn(
    "Add 1 kg sugar to Amit's cart.",
    amitDraft,
    undefined,
    now
  )!
  assert.equal(addToAmit.action?.type, "command")
})

test("rich product creation, modification, waste, nav and theme work cleanly", () => {
  const rich = parseProductCreation(
    "Add a new product named Organic Honey, selling price 350 rupees per unit, purchase price 250 rupees, available stock 20 units, category groceries"
  )!
  assert.equal(rich.name, "Organic Honey")
  assert.equal(rich.pricePaise, 35_000)
  assert.equal(rich.costPaise, 25_000)
  assert.equal(rich.stock, 20)
  assert.equal(rich.unit, "piece")
  assert.equal(rich.category, "groceries")

  const priceFollow = planButlerTurn("Change the selling price of rice.", shop, undefined, now)!
  assert.match(priceFollow.message, /new selling price/i)
  const priceDone = planButlerTurn("₹95", shop, priceFollow.context, now + 1)!
  assert.deepEqual(priceDone.action, {
    type: "patchProduct",
    id: "p-basmati",
    patch: { pricePaise: 9500 },
  })

  const wasted = wasteStock(shop, "p-milk", 2, "Damaged")
  const milk = wasted.products.find((p) => p.id === "p-milk")!
  assert.equal(milk.stock, shop.products.find((p) => p.id === "p-milk")!.stock - 2)

  assert.deepEqual(planButlerTurn("Navigate to the dashboard.", shop, undefined, now)?.action, {
    type: "view",
    view: "dashboard",
  })
  assert.deepEqual(planButlerTurn("Switch to dark mode.", shop, undefined, now)?.action, {
    type: "shopTheme",
    theme: "dark",
  })
})
