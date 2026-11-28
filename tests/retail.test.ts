import { strict as assert } from "node:assert"
import test from "node:test"
import {
  billedLine,
  buildInvoiceNumber,
  computeBill,
  dailyLedger,
  lineTotalPaise,
  topProducts,
} from "../lib/digivoice/billing"
import { matchDeliveryReport } from "../lib/digivoice/delivery"
import { parseCommand } from "../lib/digivoice/parser"
import { createSeedState } from "../lib/digivoice/seed"
import type { EmailEvent } from "../lib/digivoice/types"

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
