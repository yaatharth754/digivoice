import { test, expect, type Page } from "@playwright/test"
import type { AppState } from "../lib/digivoice/types"
const state = (p: Page) =>
  p.evaluate<AppState>(
    () => JSON.parse(localStorage.getItem("digivoice.state.v1")!).state
  )
const nav = (p: Page, name: string) =>
  p
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: new RegExp("^" + name) })
    .click()
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(6000)
  await page.goto("/")
  await expect(
    page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")
  ).toBeVisible()
})
test("atomic multi-item addition, undo and invalid second line", async ({
  page,
}) => {
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const say = async (t: string) => {
    await input.fill(t)
    await input.press("Enter")
    await expect(page.getByRole("button", { name: "Record a question for Digi" })).toBeEnabled()
  }
  await say("new order for Lalita")
  await say("add 2 kg sugar and 1 kg rice")
  const cart = async () =>
    (await state(page)).orders.find((o) => o.customerName === "Lalita")!
  expect((await cart()).items.map((i) => i.quantity)).toEqual([2, 1])
  await say("undo")
  expect((await cart()).items).toHaveLength(0)
  await say("add 1 kg sugar and 2 kg zzunknown")
  expect((await cart()).items).toHaveLength(0)
})
test("assistant split checkout, invoice settlement and return survive reload", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const ask = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  await ask.fill(
    "Kavita ne ₹100 UPI diya, ₹20 cash diya, baaki udhaar likh do."
  )
  await ask.press("Enter")
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText(/Remaining credit/)).toContainText("167.70")
  await dialog.getByLabel("UPI reference").fill("TEST123")
  await dialog.getByRole("button", { name: "Generate invoice" }).click()
  const s = await state(page)
  const bill = s.invoices[0]
  expect(bill.customerName).toContain("Kavita")
  expect(
    s.payments.filter((p) => p.invoiceId === bill.id).map((p) => p.amountPaise)
  ).toEqual([2000, 10000])
  expect(s.products.find((p) => p.id === "p-milk")!.stock).toEqual(50)
  await nav(page, "Invoices")
  await page.getByLabel("Search invoices").fill(bill.number)
  await page.getByLabel("CASH (₹)", { exact: true }).fill("167.70")
  await page.getByRole("button", { name: "Save receipt" }).click()
  await expect(page.getByText("Settlement · Paid")).toBeVisible()
  await page.getByText("Return items & refund").click()
  await page.getByRole("checkbox", { name: /Milk/ }).check()
  await page.getByLabel("Return reason").fill("Order correction")
  await page.getByRole("button", { name: "Confirm return" }).click()
  await expect
    .poll(async () => (await state(page)).payments[0].amountPaise)
    .toBe(-12600)
  await page.reload()
  await expect(
    page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")
  ).toBeVisible()
  const saved = await state(page)
  expect(saved.products.find((p) => p.id === "p-milk")!.stock).toBe(54)
  expect(saved.invoices.find((i) => i.id === bill.id)?.credits?.length).toBe(1)
  expect(saved.payments[0].amountPaise).toBe(-12600)
  await nav(page, "Customers")
  await page.getByLabel("Search customers").fill(bill.customerName)
  await expect(page.getByText(bill.number, { exact: false }).first()).toBeVisible()
  await expect(page.getByText("Paid", { exact: true }).last()).toBeVisible()
  await expect(page.getByText(/₹[\d,.]+ (due|unpaid)/)).toHaveCount(0)
  await page.getByLabel("Filter customers").selectOption("dues")
  await expect(page.getByText("No customers match this search.")).toBeVisible()
})
test("batch receipt, reorder controls, waste, and briefing", async ({
  page,
}) => {
  await nav(page, "Catalogue")
  await page.getByText("Batches, expiry & reorder settings").click()
  await page.getByLabel("Batch product").selectOption("p-milk")
  await page.getByLabel("Safety stock").fill("60")
  await page.getByRole("button", { name: "Save reorder settings" }).click()
  await page.getByLabel("Batch number").fill("M7")
  await page.getByLabel("Manufactured").fill("2025-01-01")
  await page.getByLabel("Expires", { exact: true }).fill("2032-01-01")
  await page.getByLabel("Incoming quantity").fill("4")
  await page.getByLabel("Batch cost").fill("15")
  await page.getByRole("button", { name: "Receive batch" }).click()
  await page.getByLabel("Waste quantity").fill("1")
  await page.getByLabel("Waste reason").fill("Damaged")
  await page.getByRole("button", { name: "Record waste" }).click()
  await expect(page.getByText(/Loss ₹15/)).toBeVisible()
  await nav(page, "Insights")
  await expect(page.getByText("Demand & purchase plan")).toBeVisible()
  await expect(
    page.getByText(/Amul Taaza Milk · 57.*Buy/).first()
  ).toBeVisible()
})
test("voice-note upload to confirmed WhatsApp cart, bill and dispatch", async ({
  page,
}) => {
  await page.route("**/api/digi-ai/transcribe", (route) =>
    route.fulfill({
      json: {
        text: "Bhaiya, 2 kilo chawal, 1 kilo cheeni, 3 Maggi aur ek Amul butter bhej dena",
      },
    })
  )
  await nav(page, "Counter")
  await page.getByText("WhatsApp orders & deliveries").click()
  await page.getByLabel("WhatsApp phone").fill("9876543210")
  await page.getByLabel("Delivery customer").fill("Naman")
  await page
    .getByLabel("Voice note ·")
    .setInputFiles({
      name: "customer.opus",
      mimeType: "audio/ogg",
      buffer: Buffer.from("test audio"),
    })
  await page.getByRole("button", { name: "Review order" }).click()
  expect(
    (await state(page)).orders.some((o) => o.customerName === "Naman")
  ).toBe(false)
  await page.getByRole("button", { name: "Confirm delivery cart" }).click()
  const order = (await state(page)).orders.find(
    (o) => o.customerName === "Naman"
  )!
  expect(order.items.map((i) => i.quantity)).toEqual([2, 1, 3, 1])
  await expect(page.getByText("Review WhatsApp reply")).toHaveAttribute(
    "href",
    /wa.me\/919876543210/
  )
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  for (const t of ["mark ready", "generate invoice"]) {
    await input.fill(t)
    await input.press("Enter")
    await expect(page.getByRole("button", { name: "Record a question for Digi" })).toBeEnabled()
  }
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Generate invoice" })
    .click()
  await page.getByRole("button", { name: "Mark Dispatched" }).click()
  await page.getByRole("button", { name: "Mark Delivered" }).click()
  expect(
    (await state(page)).orders.find((o) => o.id === order.id)?.delivery
  ).toBe("Delivered")
})

test("shop UPI QR renders locally and closing reconciles net cash once", async ({
  page,
}) => {
  await nav(page, "Settings")
  await page.getByLabel("UPI ID").fill("demo-merchant@test")
  await page.getByRole("button", { name: "Save shop details" }).click()
  await nav(page, "Invoices")
  await page
    .getByRole("button", { name: "Generate invoice", exact: true })
    .first()
    .click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("UPI (₹)", { exact: true }).fill("100")
  await dialog.getByLabel("CASH (₹)", { exact: true }).fill("50")
  await dialog.getByText("Show UPI payment QR").click()
  await expect(dialog.getByText(/demo-merchant@test · ₹100/)).toBeVisible()
  await expect(
    dialog
      .locator("svg")
      .filter({
        has: page.locator("title", { hasText: "UPI payment request" }),
      })
  ).toBeVisible()
  await dialog.getByRole("button", { name: "Generate invoice" }).click()
  await nav(page, "Insights")
  await page.getByText(/Cash reconciliation ·/).click()
  await page.getByLabel("Opening cash").fill("1000")
  await page.getByLabel("Cash payouts").fill("100")
  await page.getByLabel("Cash counted").fill("1150")
  await page.getByRole("button", { name: "Confirm cash closing" }).click()
  await expect(page.getByText("Closed with ₹1,150.00 counted.")).toBeVisible()
  const saved = await state(page)
  expect(saved.closings?.[0].receivedPaise).toBe(25000)
})

test("repeated rice commands add quantities and allow undo or replacement", async ({ page }) => {
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  async function say(command: string) {
    await input.fill(command)
    await input.press("Enter")
    await expect(page.getByRole("button", { name: "Record a question for Digi" })).toBeEnabled()
  }
  async function cart() {
    const data = await state(page)
    return data.orders.find((order) => order.id === data.activeOrderId)!
  }
  await say("new order for Lalita")
  await say("add 2 kg rice")
  const before = await cart()
  expect(before.items[0].quantity).toBe(2)
  await say("add 5kg rice")
  const after = await cart()
  expect(after.items).toHaveLength(1)
  expect(after.items[0]).toMatchObject({
    id: before.items[0].id,
    quantity: 7,
    unit: "kg",
    lineTotalPaise: before.items[0].unitPricePaise * 7,
  })
  expect(after.totalPaise).toBeGreaterThan(before.totalPaise)
  await page.reload()
  await expect(input).toBeVisible()
  expect((await cart()).items[0].quantity).toBe(7)
  await say("undo")
  expect((await cart()).totalPaise).toBe(before.totalPaise)
  await say("update rice to 5 kg")
  expect((await cart()).items[0].quantity).toBe(5)
})

test("Digi applies cart actions, keeps holds idempotent and protects unrelated items", async ({ page }) => {
  const input = page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")
  async function say(text: string) {
    await input.fill(text)
    await input.press("Enter")
    await expect(page.getByRole("button", { name: "Record a question for Digi" })).toBeEnabled()
    const data = await state(page)
    return data.orders.find(order => order.id === data.activeOrderId)!
  }
  const order = await say("new cart for Maya")
  expect(order.customerName).toBe("Maya")
  expect((await say("mark order pending")).status).toBe("PENDING")
  expect((await say("hold order")).status).toBe("ON_HOLD")
  expect((await say("hold order")).status).toBe("ON_HOLD")
  expect((await say("resume order")).status).toBe("DRAFT")
  expect((await say("mark it urgent")).priority).toBe("URGENT")
  expect((await say("add 2 kg rice to inventory")).items).toEqual([])
  await page.getByRole("button", { name: "Not now" }).click()
  expect((await say("add 2 kg rice at 10% discount")).items[0].discountPercent).toBe(10)
  expect((await say("add 3 kg rice at 10% discount")).items[0].quantity).toBe(5)
  expect((await say("remove discount from rice")).discountPaise).toBe(0)
  expect((await say("give rice 5% discount")).discountPaise).toBeGreaterThan(0)
  expect((await say("update missingproduct to 8 kg")).items[0].quantity).toBe(5)
  expect((await say("remove rice")).items).toHaveLength(0)
  expect((await say("undo")).items[0].quantity).toBe(5)
  expect((await say("mark ready")).status).toBe("READY")
  await say("cancel order")
  await page.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click()
  expect((await state(page)).orders.find(o => o.id === order.id)?.status).toBe("CANCELLED")
})

test("Digi creates a catalogue item and opens the requested sections", async ({ page }) => {
  const input = page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")
  const say = async (text: string) => {
    await input.fill(text)
    await input.press("Enter")
    await expect.poll(async () => (await state(page)).voiceLogs[0]?.edited).toBe(text.replace(/^Hey Digi,\s*/i, ""))
    await expect(page.getByRole("button", { name: "Record a question for Digi" })).toBeEnabled()
  }
  await say("Hey Digi, add a new inventory item saffron flakes at 45 per kg")
  const product = (await state(page)).products[0]
  expect(product).toMatchObject({ name: "saffron flakes", pricePaise: 4500, unit: "kg", stock: 0 })
  for (const [text, view] of [
    ["show inventory", "Catalogue"], ["show invoices", "Invoices"], ["show customers", "Customers"],
    ["show orders", "Order queue"], ["show dashboard", "Dashboard"], ["open counter", "Counter"],
  ]) {
    await say(text)
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp("^" + view) })).toHaveAttribute("aria-current", "page")
  }
  await say("Hey Digi, create a new cart for Maya and add 2 kg rice")
  const saved = await state(page)
  const created = saved.orders.find(order => order.id === saved.activeOrderId)!
  expect(created.customerName).toBe("Maya")
  expect(created.items[0]).toMatchObject({ quantity: 2, name: "Basmati Rice" })
  await page.reload()
  await expect(input).toBeVisible()
  expect((await state(page)).products[0].id).toBe(product.id)
})

test("Digi dictation executes confirmed inventory and payment writes exactly once", async ({ page }) => {
  await page.addInitScript(() => {
    const phrases = ["Add 2 kg rice to inventory", "Record ₹230.50 cash payment from Meena Kumari"]
    Object.assign(window, {
      SpeechRecognition: class {
        onresult?: (event: unknown) => void
        onend?: () => void
        start() {
          setTimeout(() => {
            this.onresult?.({ results: [[{ transcript: phrases.shift() }]] })
            this.onend?.()
          }, 20)
        }
        abort() {}
      },
    })
  })
  await page.route("**/api/digi-ai/transcribe", route => route.fulfill({ json: { configured: false } }))
  await page.reload()
  const before = await state(page)
  const rice = (data: AppState) => data.products.find(product => product.id === "p-basmati")!.stock
  const status = page.waitForResponse(response => response.url().endsWith("/api/digi-ai/transcribe"))
  await page.goto("/")
  await status
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const mic = page.getByRole("button", { name: "Record a question for Digi" })
  const confirm = page.getByRole("button", { name: "Confirm shop action" })
  await mic.click()
  await expect(confirm).toBeEnabled()
  expect(rice(await state(page))).toBe(rice(before))
  await confirm.click()
  await expect.poll(async () => rice(await state(page))).toBe(rice(before) + 2)
  await mic.click()
  await expect(confirm).toBeEnabled()
  expect((await state(page)).payments).toHaveLength(before.payments.length)
  await confirm.click()
  await expect.poll(async () => (await state(page)).payments.length).toBe(before.payments.length + 1)
  await page.reload()
  await expect(page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")).toBeVisible()
  expect(rice(await state(page))).toBe(rice(before) + 2)
  await nav(page, "Customers")
  await page.getByLabel("Search customers").fill("Meena Kumari")
  await expect(page.getByText(/₹[\d,.]+ (due|unpaid)/)).toHaveCount(0)
  await expect(page.getByText("Paid", { exact: true })).toHaveCount(2)
})
