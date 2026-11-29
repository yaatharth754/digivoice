import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import type { AppState } from "../lib/digivoice/types"

test("cart corrections, confirmation, PDF and Gmail draft survive reload", async ({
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
  await page.getByRole("button", { name: "Review Gmail draft" }).click()
  const draft = page
    .context()
    .waitForEvent("request", (request) =>
      request.url().startsWith("https://mail.google.com/mail/?")
    )
  await page
    .context()
    .route("https://mail.google.com/**", (route) =>
      route.fulfill({ body: "Gmail compose test" })
    )
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Open Gmail" })
    .click()
  const fields = new URL((await draft).url()).searchParams
  expect(fields.get("to")).toBe("meera@example.test")
  expect(fields.get("su")).toMatch(/^Invoice .+ from /)
  expect(fields.get("body")).toContain("Invoice total:")
  expect(fields.get("body")).toContain("Basmati Rice")
  expect(
    (await state()).invoices.find((i) => i.orderId === cart.id)?.emailStatus
  ).toBe("NOT_SENT")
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

test("dashboard task island retains its hit target through rapid hovering", async ({
  page,
}) => {
  await page.goto("/")
  const pill = page.getByRole("button", { name: /tasks?, show all/ })
  await pill.scrollIntoViewIfNeeded()
  const bounds = await pill.boundingBox()
  if (!bounds) throw Error("Task island is missing")
  const at = { x: bounds.x + 10, y: bounds.y + 10 }
  const list = page.getByRole("list", { name: "Tasks", exact: true })
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(at.x, at.y)
    await expect(list).toBeVisible()
    await page.mouse.move(1, 1)
  }
  await expect(pill).toBeVisible()
  await page.mouse.move(at.x, at.y)
  await page.waitForTimeout(550)
  await expect(list).toBeVisible()
  await page.mouse.move(1, 1)
  await expect(pill).toBeVisible()
  const after = await pill.boundingBox()
  expect(Math.abs(after!.y - bounds.y)).toBeLessThan(2)
})

test("public demo credentials open a writable sample shop without a hosted session", async ({
  page,
}) => {
  await page.goto("/login")
  await page.getByLabel("Email", { exact: true }).fill("demo@digivoice.example")
  await page.getByLabel("Password", { exact: true }).fill("wrong password")
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("status")).toContainText(
    "Enter the demo password"
  )
  await page.getByLabel("Password", { exact: true }).fill("DigiVoiceDemo2026!")
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(/\/demo$/)
  await expect(
    page.getByText("Sample records and changes stay in this browser.", {
      exact: false,
    })
  ).toBeVisible()
  const input = page.getByRole("textbox", { name: "Editable transcript" })
  await input.fill("new order for Demo Buyer")
  await input.press("Enter")
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(
          localStorage.getItem("digivoice.public-demo.v1") ?? "{}"
        ).state?.orders.some(
          (order: { customerName: string }) =>
            order.customerName === "Demo Buyer"
        )
      )
    )
    .toBe(true)
  expect(
    await page.evaluate(() => localStorage.getItem("digivoice.state.v1"))
  ).toBeNull()
  expect((await page.request.get("/api/workspace")).ok()).toBe(false)
})
