import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import type { AppState } from "../lib/digivoice/types"

test("cart corrections, confirmation, PDF and email draft survive reload", async ({
  page,
}) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Editable transcript" })
  async function command(text: string) {
    await input.fill(text)
    await input.press("Enter")
  }
  const state = () =>
    page.evaluate<AppState>(
      () => JSON.parse(localStorage.getItem("digivoice.state.v1")!).state
    )
  await command("new order for Meera")
  await command("दो किलो चावल जोड़ो")
  await command("actually make it 3 kilos")
  await command("undo")
  await command("hold order")
  await command("switch to Sunita")
  await command("switch to Meera")
  let data = await state()
  const cart = data.orders.find((order) => order.id === data.activeOrderId)!
  expect([cart.customerName, cart.status, cart.items[0].quantity]).toEqual([
    "Meera",
    "ON_HOLD",
    2,
  ])
  await command("resume order")
  await command("remove rice")
  expect(
    (await state()).orders.find((o) => o.id === cart.id)?.items
  ).toHaveLength(0)
  await command("undo")
  await command("finalize order")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mark ready" })
    .click()
  await command("generate invoice")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Generate invoice" })
    .click()
  await command("generate invoice")
  data = await state()
  expect(data.invoices.filter((i) => i.orderId === cart.id)).toHaveLength(1)
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: "Invoices" })
    .click()
  const pdf = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download PDF" }).click()
  expect(
    (await readFile((await (await pdf).path())!)).subarray(0, 5).toString()
  ).toBe("%PDF-")
  await page
    .getByRole("textbox", { name: "Customer email" })
    .fill("meera@example.test")
  await page.getByRole("button", { name: "Prepare email draft" }).click()
  const draft = page.waitForEvent("download")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Download email draft" })
    .click()
  expect(await readFile((await (await draft).path())!, "utf8")).toContain(
    "Content-Type: application/pdf"
  )
  await page.reload()
  await expect(input).toBeVisible()
  expect(
    (await state()).orders.find((order) => order.id === cart.id)?.status
  ).toBe("FINALIZED")
})

for (const width of [390, 850, 1440]) {
  test(`all sections scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto("/")
    for (const name of [
      "Dashboard",
      "Counter",
      "Order queue",
      "Catalogue",
      "Invoices",
      "Insights",
      "Settings",
    ]) {
      if (width < 1024) {
        await page.getByRole("button", { name: "More", exact: true }).click()
        await page
          .getByRole("dialog", { name: "All sections" })
          .getByRole("button", { name, exact: true })
          .click()
      } else {
        await page
          .getByRole("navigation", { name: "Main" })
          .getByRole("button", { name: new RegExp("^" + name) })
          .click()
      }
      const scroll = await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight)
        return {
          width: document.documentElement.scrollWidth,
          bottom: scrollY + innerHeight,
          height: document.documentElement.scrollHeight,
        }
      })
      expect(scroll.width).toBeLessThanOrEqual(width)
      expect(scroll.bottom).toBeGreaterThanOrEqual(scroll.height - 2)
    }
  })
}

test("microphone transcript can be corrected before running a command", async ({
  page,
}) => {
  // Exercise the recognition adapter without sending audio to a browser speech service.
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", {
      value: class {
        onresult?: (result: unknown) => void
        onend?: () => void
        start() {
          setTimeout(() => {
            this.onresult?.({
              results: [[{ transcript: "new order for Mira" }]],
            })
            this.onend?.()
          }, 10)
        }
        stop() {
          this.onend?.()
        }
        abort() {
          this.onend?.()
        }
      },
    })
  })
  await page.goto("/")
  await page.getByRole("button", { name: "Start microphone" }).click()
  const input = page.getByRole("textbox", { name: "Editable transcript" })
  await expect(input).toHaveValue("new order for Mira")
  await input.fill("new order for Meera")
  await input.press("Enter")
  const log = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("digivoice.state.v1")!).state.voiceLogs[0]
  )
  expect(log.raw).toBe("new order for Mira")
  expect(log.edited).toBe("new order for Meera")
})

test("ambiguous products and missing prices leave the cart unchanged", async ({
  page,
}) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Editable transcript" })
  const state = () =>
    page.evaluate<AppState>(
      () => JSON.parse(localStorage.getItem("digivoice.state.v1")!).state
    )
  for (const command of ["add 1 packet amul", "add 2 kg quinoa"]) {
    await input.fill(command)
    await input.press("Enter")
    expect((await state()).voiceLogs[0].status).toBe("CLARIFICATION")
  }
  await input.fill("new product quinoa at 120 per kg")
  await input.press("Enter")
  expect((await state()).products[0]).toMatchObject({
    name: "quinoa",
    unit: "kg",
    pricePaise: 12000,
    pendingVerification: true,
  })
})
