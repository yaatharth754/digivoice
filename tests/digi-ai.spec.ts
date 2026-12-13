import { expect, test } from "@playwright/test"

test("Digi opens directly without Commands tab and handles Hey Digi commands", async ({
  page,
}) => {
  await page.goto("/")

  await expect(page.getByRole("heading", { name: "Digi", exact: true })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Commands" })).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: "Editable transcript" })).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Record a question for Digi" })
  ).toBeVisible()
  const input = page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")
  await expect(input).toBeVisible()

  await input.fill("Hey Digi, add 2 kg Basmati Rice")
  await input.press("Enter")
  await expect(page.getByText(/Basmati Rice added/i)).toBeVisible()

  await input.fill("Make a cart for Aditya and add 1 packet of milk.")
  await input.press("Enter")
  await expect(
    page.getByRole("region", { name: "Digi" }).getByText(/New cart opened for Aditya/i)
  ).toBeVisible()

  await page.getByRole("button", { name: "Speak to Digi" }).click()
  await expect(input).not.toBeVisible()
  await page.getByRole("button", { name: "Speak to Digi" }).click()
  await expect(
    page.getByRole("button", { name: "Record a question for Digi" })
  ).toBeVisible()
})

test("typed and dictated turns share the same grounded reply and spoken text", async ({
  page,
}) => {
  await page.route("**/api/digi-ai/transcribe", (route) =>
    route.fulfill({ status: 503 })
  )
  await page.route("**/api/digi-ai/speak", (route) =>
    route.fulfill({ status: 503 })
  )
  await page.addInitScript(() => {
    const testWindow = window as Window & {
      SpeechRecognition?: unknown
      heard?: string[]
    }
    testWindow.heard = []
    window.speechSynthesis.speak = (utterance) =>
      testWindow.heard?.push(utterance.text)
    testWindow.SpeechRecognition = class {
      onresult?: (event: unknown) => void
      onend?: () => void
      start() {
        setTimeout(() => {
          this.onresult?.({
            results: [[{ transcript: "Cart ka total kitna hai" }]],
          })
          this.onend?.()
        }, 0)
      }
      stop() {
        this.onend?.()
      }
      abort() {
        this.onend?.()
      }
    }
  })
  await page.goto("/demo")
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const ask = async (value: string) => {
    await input.fill(value)
    await input.press("Enter")
  }
  await ask("Add a new customer named Browser Test")
  await expect(page.getByText(/Browser Test has been added/)).toBeVisible()
  await ask("Open a guard for Browser Test")
  await expect(page.getByText("Browser Test's cart is ready.")).toBeVisible()
  await ask("Add 3 packets of Maggi")
  await expect(
    page.getByText(/Maggi Noodles added to Browser Test's cart/)
  ).toBeVisible()
  await ask("Make it 2 packets")
  await expect(
    page.getByText("2 packet of Maggi Noodles remain in the cart.")
  ).toBeVisible()
  await ask("Cart ka total kitna hai")
  const reply = page.getByText(/Discount aur tax ke baad cart total/)
  await expect(reply).toHaveCount(1)
  const typedText = await reply.first().innerText()

  await page
    .getByRole("button", { name: "Record a question for Digi" })
    .click()
  await expect(reply).toHaveCount(2)
  await expect(reply.last()).toHaveText(typedText)
  await expect
    .poll(() =>
      page.evaluate(() => (window as Window & { heard?: string[] }).heard ?? [])
    )
    .toEqual(expect.arrayContaining([expect.stringMatching(/cart total/)]))
  const heard = await page.evaluate(
    () => (window as Window & { heard?: string[] }).heard ?? []
  )
  const totals = heard.filter((text) => text.includes("cart total"))
  expect(totals).toHaveLength(2)
  expect(totals[0]).toBe(totals[1])
})

test("an expense is recorded only after confirmation and persists across reload", async ({
  page,
}) => {
  await page.route("**/api/digi-ai/speak", (route) =>
    route.fulfill({ status: 503 })
  )
  await page.goto("/demo")
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const ask = async (value: string) => {
    await input.fill(value)
    await input.press("Enter")
  }
  await ask("Record ₹500 electricity expense")
  await expect(
    page.getByRole("button", { name: "Confirm shop action" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Not now" }).click()
  await ask("Show today's expenses")
  await expect(
    page.getByText("Today's recorded expenses total ₹0.00, sir.")
  ).toBeVisible()

  await ask("Record ₹500 electricity expense")
  await page.getByRole("button", { name: "Confirm shop action" }).click()
  await expect(
    page.getByText("I've recorded ₹500.00 for electricity, sir.")
  ).toBeVisible()
  await page.reload()
  await ask("Show today's expenses")
  await expect(
    page.getByText("Today's recorded expenses total ₹500.00, sir.")
  ).toBeVisible()
})

test("history restores long messages and preserves reading position on wheel, touch and resize", async ({
  page,
}) => {
  await page.goto("/demo")
  await page.evaluate(() => {
    sessionStorage.setItem(
      "digivoice.history.digivoice.public-demo.v1",
      JSON.stringify(
        Array.from({ length: 100 }, (_, i) => ({
          id: String(i),
          role: i % 2 ? "assistant" : "user",
          text:
            "Message " +
            i +
            " " +
            (i === 1 ? "word".repeat(300) : "sample text"),
          sources: i === 1 ? ["record detail"] : undefined,
        }))
      )
    )
  })
  await page.reload()
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const log = page.getByRole("log", { name: "Conversation history" })
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const bottom = () =>
    log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)
  await expect.poll(bottom).toBeLessThan(2)
  const composer = await input.boundingBox()
  await log.hover()
  await page.mouse.wheel(0, -20000)
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBe(0)
  await expect(log.getByText(/^Message 0 /)).toBeInViewport()
  await log.getByText("Records used").click()
  await expect(log.getByText("record detail")).toBeVisible()
  await log.evaluate((el) => (el.scrollTop = 0))
  await expect(
    page.getByRole("button", { name: /Scroll to latest/ })
  ).toBeVisible()
  await input.fill("Good morning Digi")
  await input.press("Enter")
  await expect(log.getByText(/Good morning, sir/)).toHaveCount(1)
  expect(await log.evaluate((el) => el.scrollTop)).toBe(0)
  expect((await input.boundingBox())?.y).toBe(composer?.y)
  await page.getByRole("button", { name: /Scroll to latest/ }).click()
  await expect.poll(bottom).toBeLessThan(2)
  await page.setViewportSize({ width: 390, height: 844 })
  await log.scrollIntoViewIfNeeded()
  await expect.poll(bottom).toBeLessThan(2)
  expect(await log.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
  const box = (await log.boundingBox())!
  const session = await page.context().newCDPSession(page)
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true })
  const touch = (y: number) => [{ x: box.x + box.width / 2, y: box.y + y }]
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: touch(35),
  })
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: touch(190),
  })
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  })
  await expect.poll(bottom).toBeGreaterThan(48)
  await expect(input).toBeInViewport()
})

test("opening a misheard cart twice preserves products and binds the next discount", async ({
  page,
}) => {
  let ragCalls = 0
  await page.route("**/api/digi-ai/ask", (route) => {
    if (route.request().method() === "POST") ragCalls++
    return route.fulfill({ json: { configured: false } })
  })
  await page.goto("/demo")
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const log = page.getByRole("log", { name: "Conversation history" })
  const ask = async (text: string) => {
    await input.fill(text)
    await input.press("Enter")
  }
  await ask("Add a new customer named Rahul")
  await expect(log.getByText(/Rahul has been added/)).toBeVisible()
  await ask("Ópán á kard for Ráhúl.")
  await expect(log.getByText(/Rahul's cart is ready/)).toHaveCount(1)
  await ask("Add 2 kg rice")
  await expect(log.getByText(/Rice added to Rahul/)).toBeVisible()
  await ask("Add 1 kg sugar")
  await expect(log.getByText(/Sugar added to Rahul/)).toBeVisible()
  await ask("Make a bill for Rahul")
  await expect(log.getByText(/Rahul's cart is ready/)).toHaveCount(2)
  await ask("Give him 5% discount")
  await page.getByRole("button", { name: "Confirm shop action" }).click()
  await expect(
    log.getByText(/Rahul's cart now has a 5% bill discount/)
  ).toBeVisible()
  await page.reload()
  const shop = await page.evaluate<import("../lib/digivoice/types").AppState>(
    () => JSON.parse(localStorage.getItem("digivoice.public-demo.v1")!).state
  )
  const carts = shop.orders.filter((order) => order.customerName === "Rahul")
  expect(carts).toHaveLength(1)
  expect(carts[0].id).toBe(shop.activeOrderId)
  expect(carts[0].status).toBe("DRAFT")
  expect(carts[0].items.map((item) => item.quantity)).toEqual([2, 1])
  expect(carts[0].discountPaise).toBeGreaterThan(0)
  expect(ragCalls).toBe(0)
})

test("demo skips authenticated planner POST and handles Make a cart locally", async ({
  page,
}) => {
  await page.route("**/api/digi-ai/plan", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { configured: true, requiresAuth: true } })
    throw new Error("Unauthenticated /demo must not POST to /api/digi-ai/plan when auth is required")
  })
  await page.goto("/demo")
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const digi = page.getByRole("region", { name: "Digi" })
  await input.fill("Make a cart for Aditya and add 1 kg of milk.")
  await input.press("Enter")
  await expect(
    digi.getByText(/Amul Taaza Milk is sold by the packet, not kg/i)
  ).toBeVisible()
  await input.fill("Make a cart for Aditya and add 1 packet of milk.")
  await input.press("Enter")
  await expect(digi.getByText(/New cart opened for Aditya/i)).toBeVisible()
  await expect(page.getByRole("button", { name: /Aditya/i })).toBeVisible()

  await input.fill("Add 2 kg Basmati Rice.")
  await input.press("Enter")
  await expect(digi.getByText(/Basmati Rice added/i)).toBeVisible()

  await input.fill("Add 500 g Basmati Rice.")
  await input.press("Enter")
  await expect(digi.getByText(/2\.5 kg/i).first()).toBeVisible()

  await input.fill("Reduce Basmati Rice by 500 grams.")
  await input.press("Enter")
  await expect(digi.getByText(/2 kg of Basmati Rice remain/i)).toBeVisible()

  await input.fill("Remove Basmati Rice from the cart.")
  await input.press("Enter")
  await expect(digi.getByText(/Basmati Rice has been removed/i)).toBeVisible()

  await input.fill(
    "Add a new product named Organic Honey, selling price 350 rupees per unit, purchase price 250 rupees, available stock 20 units, category groceries"
  )
  await input.press("Enter")
  await expect(digi.getByText(/Organic Honey added to the catalogue/i)).toBeVisible()

  await input.fill("Remove Aditya's cart.")
  await input.press("Enter")
  await expect(
    page.getByRole("group", { name: "Confirm shop action" }).getByText(/Remove Aditya's cart\?/i)
  ).toBeVisible()
  await page.getByRole("button", { name: "Confirm shop action" }).click()
  await expect(digi.getByText(/Aditya's cart was removed/i)).toBeVisible()
  await expect(page.getByRole("button", { name: /Aditya/i })).toHaveCount(0)
})
