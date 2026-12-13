import test from "node:test"
import assert from "node:assert/strict"
import { createSeedState } from "../lib/digivoice/seed"
import { preparePlan } from "../lib/digi-ai/voice-executor"
import { confirmationWord, localPlan, needsPlanning } from "../lib/digi-ai/voice-routing"
import { isWakeOnly, stripWakePhrase } from "../lib/digi-ai/wake"
import { planButlerTurn } from "../lib/digi-ai/butler-turn"
import { planSchema } from "../lib/digi-ai/voice-tools"
import { relevantTools, voiceRecords } from "../lib/digi-ai/voice-retrieval"
import { providers, requestPlan } from "../lib/server/voice-provider"
import { parseCommand } from "../lib/digivoice/parser"
import { validateRetail } from "../lib/server/retail-validation"
import { invoiceDues } from "../lib/digivoice/billing"
import { applyDiscountAction } from "../lib/digivoice/discounts"

test("atomic cart to invoice with discounts, split payment and partial credit", () => {
  const base = createSeedState()
  const original = structuredClone(base)
  const steps = planSchema.parse([
    { tool: "open_cart", customer: "Maya", create: true },
    {
      tool: "cart_item",
      mode: "add",
      product: "Basmati Rice",
      quantity: 2,
      unit: "kg",
    },
    {
      tool: "cart_item",
      mode: "add",
      product: "Basmati Rice",
      quantity: 5,
      unit: "kg",
    },
    { tool: "discount", percent: 5 },
    {
      tool: "checkout",
      payments: [
        { method: "cash", amount: 20 },
        { method: "upi", amount: 30 },
      ],
    },
    { tool: "invoice_file", mode: "pdf", invoice: "current" },
  ])
  const { state, effects } = preparePlan(base, steps)
  const bill = state.invoices[0]
  assert.equal(bill.customerName, "Maya")
  assert.equal(bill.items[0].quantity, 7)
  assert.equal(bill.items[0].billDiscountPercent, 5)
  assert.equal(
    invoiceDues(state.invoices, state.payments).get(bill.id),
    bill.totalPaise - 5000
  )
  assert.deepEqual(effects, [
    { tool: "invoice_file", mode: "pdf", invoice: bill.number },
  ])
  validateRetail(
    JSON.parse(JSON.stringify(state)),
    JSON.parse(JSON.stringify(base))
  )
  assert.throws(() =>
    preparePlan(base, [
      ...steps,
      {
        tool: "stock",
        product: "unknown",
        mode: "remove",
        quantity: 1,
        unit: "kg",
      },
    ])
  )
  assert.deepEqual(base, original)
})

test("validated inventory, batches, shop edits and action boundaries", () => {
  const base = createSeedState()
  const { state } = preparePlan(base, [
    {
      tool: "create_product",
      name: "Quinoa",
      stock: 2,
      unit: "kg",
      price: 120,
      cost: 80,
    },
    { tool: "stock", product: "Quinoa", mode: "add", quantity: 500, unit: "g" },
    {
      tool: "receive_batch",
      product: "Quinoa",
      code: "Q",
      quantity: 4,
      cost: 70,
      made: "2020-01-01",
      expiry: "2099-01-01",
    },
    {
      tool: "waste",
      product: "Quinoa",
      code: "Q",
      quantity: 1,
      reason: "Damaged",
    },
    { tool: "edit_product", product: "Quinoa", price: 130 },
    { tool: "shop_settings", ownerName: "Maya" },
    { tool: "customer", name: "Mira" },
    { tool: "task", mode: "add", title: "Count boxes" },
    { tool: "expense", amount: 42, description: "Power" },
  ])
  assert.equal(state.products[0].stock, 5.5)
  assert.equal(state.products[0].pricePaise, 13000)
  assert.equal(state.shop.ownerName, "Maya")
  assert.equal(state.expenses?.[0].amountPaise, 4200)
  assert.equal(state.tasks[0].title, "Count boxes")
  validateRetail(
    JSON.parse(JSON.stringify(state)),
    JSON.parse(JSON.stringify(base))
  )
  for (const bad of [
    { tool: "http" },
    { tool: "shop_settings", id: "different" },
    { tool: "checkout", payments: [], confirmed: true },
    { tool: "payment", customer: "Meena", method: "cash", amount: -1 },
  ]) {
    assert.equal(planSchema.safeParse([bad]).success, false)
  }
  assert.equal(confirmationWord("हाँ"), true)
  assert.equal(confirmationWord("nahi"), false)
  assert.equal(confirmationWord("yes but change the price"), undefined)
  assert.deepEqual(localPlan("Switch to dark mode"), [
    { tool: "set_theme", theme: "dark" },
  ])
})

test("provider adapters validate function calls and discard incomplete plans", async () => {
  const saved = { ...process.env }
  const original = globalThis.fetch
  try {
    process.env.GEMINI_API_KEY = "test"
    process.env.AWS_BEARER_TOKEN_BEDROCK = "test"
    process.env.AWS_REGION = "us-east-1"
    process.env.BEDROCK_MODEL_ID = "test"
    for (const provider of ["gemini", "bedrock"] as const) {
      const tools = relevantTools("नया सामान add karo")
      assert.ok(tools.some((s) => s.shape.tool.value === "create_product"))
      const args = { name: "Quinoa", price: 120, stock: 2, unit: "kg" }
      globalThis.fetch = async (_url, init) => {
        const body = JSON.parse(String(init?.body))
        assert.ok(body.tools || body.toolConfig.tools)
        return Response.json(
          provider === "gemini"
            ? {
              candidates: [
                {
                  finishReason: "STOP",
                  content: {
                    parts: [
                      { functionCall: { name: "create_product", args } },
                    ],
                  },
                },
              ],
            }
            : {
              stopReason: "tool_use",
              output: {
                message: {
                  content: [
                    { toolUse: { name: "create_product", input: args } },
                  ],
                },
              },
            }
        )
      }
      const result = await requestPlan(
        provider,
        "नया सामान add karo",
        tools,
        new AbortController().signal
      )
      assert.deepEqual(result.plan, [{ tool: "create_product", ...args }])
      globalThis.fetch = async () =>
        Response.json(
          provider === "gemini"
            ? {
              candidates: [
                {
                  finishReason: "STOP",
                  content: {
                    parts: [
                      {
                        functionCall: {
                          name: "payment",
                          args: {
                            customer: "Meena Kumari",
                            amount: 200,
                            method: "cash",
                            reference: "",
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            }
            : {
              stopReason: "tool_use",
              output: {
                message: {
                  content: [
                    {
                      toolUse: {
                        name: "payment",
                        input: {
                          customer: "Meena Kumari",
                          amount: 200,
                          method: "cash",
                          reference: "",
                        },
                      },
                    },
                  ],
                },
              },
            }
        )
      const cleaned = await requestPlan(
        provider,
        "Meena paid 200 cash",
        tools,
        new AbortController().signal
      )
      assert.deepEqual(cleaned.plan, [
        { tool: "payment", customer: "Meena Kumari", amount: 200, method: "cash" },
      ])
      globalThis.fetch = async () => Response.json({})
      await assert.rejects(
        requestPlan(provider, "more", tools, new AbortController().signal)
      )
    }
    const records = voiceRecords(createSeedState(), "Basmati Rice")
    assert.ok(records.some((entry) => entry.includes("Basmati Rice")))
  } finally {
    globalThis.fetch = original
    for (const key of [
      "GEMINI_API_KEY",
      "AWS_BEARER_TOKEN_BEDROCK",
      "AWS_REGION",
      "BEDROCK_MODEL_ID",
    ]) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
})

test("customer, order, return, reports, and closing operations use the resulting ledger", () => {
  const base = createSeedState()
  const first = preparePlan(base, [
    { tool: "open_cart", customer: "Mira", create: true },
    { tool: "cart_details", customerEmail: "mira@example.test" },
    { tool: "cart_item", mode: "add", product: "Basmati Rice", quantity: 2 },
    { tool: "cart_status", priority: "URGENT", status: "READY" },
    { tool: "checkout", payments: [] },
    { tool: "payment", customer: "Mira", amount: 10, method: "cash" },
    { tool: "report", topic: "customer_history", query: "Mira" },
    { tool: "export_records", section: "payments" },
  ])
  const bill = first.state.invoices[0]
  assert.equal(bill.customerEmail, "mira@example.test")
  assert.equal(first.state.payments[0].invoiceId, bill.id)
  assert.match(first.results.at(-1)!, /due/)
  assert.equal(first.effects[0].tool, "export_records")
  const second = preparePlan(first.state, [
    {
      tool: "return_item",
      invoice: bill.number,
      product: "Basmati Rice",
      method: "cash",
      reason: "Correction",
    },
    { tool: "report", topic: "customer_history", query: "Mira" },
    { tool: "close_day", opening: 100, payouts: 0, counted: 100 },
  ])
  assert.equal(second.state.payments[0].amountPaise, -1000)
  assert.match(second.results[1], /Paid/)
  assert.equal(second.state.closings?.length, 1)
  validateRetail(
    JSON.parse(JSON.stringify(second.state)),
    JSON.parse(JSON.stringify(first.state))
  )
  assert.throws(
    () => preparePlan(base, [{ tool: "clarify", question: "Which item?" }]),
    /Which item/
  )
})

test("Hindi/Hinglish phonetic resolution, AWS_DEFAULT_REGION fallback and stock routing guards", () => {
  const base = createSeedState()
  const saved = { ...process.env }
  try {
    delete process.env.GEMINI_API_KEY
    delete process.env.AWS_REGION
    process.env.AWS_BEARER_TOKEN_BEDROCK = "test-token"
    process.env.AWS_DEFAULT_REGION = "us-east-1"
    process.env.BEDROCK_MODEL_ID = "us.amazon.nova-2-lite-v1:0"
    assert.deepEqual(providers(), ["bedrock"])
  } finally {
    for (const key of [
      "GEMINI_API_KEY",
      "AWS_REGION",
      "AWS_DEFAULT_REGION",
      "AWS_BEARER_TOKEN_BEDROCK",
      "BEDROCK_MODEL_ID",
    ]) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }

  const hindiRecords = voiceRecords(base, "मीना कुमारी ने 200 रुपये कैश दिए")
  assert.ok(hindiRecords.some((entry) => entry.includes("Meena Kumari")))

  const paid = preparePlan(base, [
    { tool: "payment", customer: "मीना कुमारी", amount: 200, method: "cash" },
  ])
  assert.match(paid.results[0], /Meena Kumari · ₹200\.00/)

  const firstNamePaid = preparePlan(base, [
    { tool: "payment", customer: "Meena", amount: 100, method: "upi" },
  ])
  assert.match(firstNamePaid.results[0], /Meena Kumari · ₹100\.00/)

  const productCreated = preparePlan(base, [
    { tool: "create_product", name: "Quinoa", price: 120, unit: "kg", stock: 5 },
    { tool: "stock", product: "क्विनोआ", mode: "add", quantity: 2, unit: "kg" },
  ])
  assert.equal(productCreated.state.products[0].stock, 7)

  for (const phrase of [
    "Amul Curd ka stock 5 packets badha do",
    "५०० ग्राम चावल स्टॉक में जोड़ो",
  ]) {
    const parsed = parseCommand(phrase, {
      products: base.products,
      orders: base.orders,
      activeOrderId: base.activeOrderId,
    })
    assert.equal(parsed.intent, "NEEDS_CLARIFICATION", phrase)
    assert.equal(needsPlanning(phrase, parsed), true, phrase)
  }

  const tools = relevantTools("200 rupaye transport ka kharcha likh lo")
  assert.ok(tools.some((s) => s.shape.tool.value === "expense"))

  assert.equal(stripWakePhrase("hey digi add 2 kg rice"), "add 2 kg rice")
  assert.equal(stripWakePhrase("Hey Digi, add 3 packets of Maggi"), "add 3 packets of Maggi")
  assert.equal(stripWakePhrase("Digi add 500 g paneer"), "add 500 g paneer")
  assert.equal(stripWakePhrase("हे डिजी, दो किलो चावल जोड़ो"), "दो किलो चावल जोड़ो")
  assert.equal(stripWakePhrase("digital weighing scale"), "digital weighing scale")
  assert.equal(stripWakePhrase("Good morning Digi."), "Good morning Digi.")
  assert.equal(isWakeOnly("Hey Digi!"), true)
  assert.equal(isWakeOnly("Hey Digi, add 2 kg rice"), false)

  const wakeParsed = parseCommand("hey digi add 2 kg basmati rice", {
    products: base.products,
    orders: base.orders,
    activeOrderId: base.activeOrderId,
  })
  assert.equal(wakeParsed.intent, "ADD_ITEM")
  assert.equal(wakeParsed.productId, "p-basmati")
  assert.equal(wakeParsed.quantity, 2)
  assert.equal(wakeParsed.unit, "kg")

  const wakeButler = planButlerTurn("Hey Digi, add 2 kg Basmati Rice", base)
  assert.equal(wakeButler?.action?.type, "command")

  assert.deepEqual(localPlan("Hey Digi, switch to dark mode"), [
    { tool: "set_theme", theme: "dark" },
  ])
  assert.equal(confirmationWord("Hey Digi confirm"), true)

  const makeCart = parseCommand("Make a cart for Aditya and add 1 packet of milk.", {
    products: base.products,
    orders: base.orders,
    activeOrderId: base.activeOrderId,
  })
  assert.equal(makeCart.intent, "CREATE_ORDER")
  assert.equal(makeCart.customerName, "Aditya")
  assert.equal(makeCart.addItem?.productId, "p-milk")
  assert.equal(makeCart.addItem?.quantity, 1)
  assert.equal(makeCart.addItem?.unit, "packet")

  const adityaState = preparePlan(base, [
    { tool: "open_cart", customer: "Aditya", create: true },
  ]).state
  const removeAditya = parseCommand("Remove Aditya's cart.", {
    products: adityaState.products,
    orders: adityaState.orders,
    activeOrderId: base.activeOrderId,
  })
  assert.equal(removeAditya.intent, "CANCEL_ORDER")
  assert.equal(
    removeAditya.orderId,
    adityaState.orders.find((o) => o.customerName === "Aditya")?.id
  )
  assert.equal(
    parseCommand("Remove Amul Taaza Milk from Aditya's cart.", {
      products: adityaState.products,
      orders: adityaState.orders,
      activeOrderId: base.activeOrderId,
    }).intent,
    "REMOVE_ITEM"
  )
  const afterCancel = preparePlan(adityaState, [
    { tool: "cart_status", order: "Aditya", status: "CANCELLED" },
  ]).state
  assert.equal(
    afterCancel.orders.find((o) => o.customerName === "Aditya")?.status,
    "CANCELLED"
  )

  for (const phrase of [
    "Make a cart for Aditya and add 1 packet of milk.",
    "Add 5 kg rice.",
    "Add another 5 kg rice.",
    "Increase rice by 5 kg.",
    "Reduce rice by 500 grams.",
    "Remove 1 kg rice.",
    "Remove rice.",
    "Remove Aditya's cart.",
    "Add a new product named Organic Honey, selling price 350 rupees per unit, purchase price 250 rupees, available stock 20 units, category groceries",
  ]) {
    const parsed = parseCommand(phrase, {
      products: adityaState.products,
      orders: adityaState.orders,
      activeOrderId: base.activeOrderId,
    })
    assert.equal(needsPlanning(phrase, parsed), false, phrase)
  }

  const adityaCartId = adityaState.orders.find((o) => o.customerName === "Aditya")!.id
  const discountedCart = applyDiscountAction(adityaState, {
    kind: "ADD_ITEMS",
    orderId: adityaCartId,
    mergeExisting: true,
    items: [{ productId: "p-basmati", quantity: 2, unit: "kg", discountPercent: 10 }],
  })
  assert.equal(discountedCart.ok, true)
  const merged = applyDiscountAction(discountedCart.state, {
    kind: "ADD_ITEMS",
    orderId: adityaCartId,
    mergeExisting: true,
    items: [{ productId: "p-basmati", quantity: 500, unit: "g", discountPercent: 0 }],
  })
  assert.equal(merged.ok, true)
  const mergedLine = merged.state.orders
    .find((o) => o.id === adityaCartId)!
    .items.find((i) => i.productId === "p-basmati")!
  assert.equal(mergedLine.quantity, 2.5)
  assert.equal(mergedLine.unit, "kg")
  assert.equal(mergedLine.discountPercent, 10)

  const reducedPlan = preparePlan(
    { ...merged.state, activeOrderId: adityaCartId },
    [{ tool: "cart_item", product: "Basmati Rice", mode: "remove", quantity: 500, unit: "g" }]
  ).state
  const afterReduce = reducedPlan.orders
    .find((o) => o.id === adityaCartId)!
    .items.find((i) => i.productId === "p-basmati")!
  assert.equal(afterReduce.quantity, 2)
})
