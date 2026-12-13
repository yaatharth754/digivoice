import { test, expect, type Page } from "@playwright/test"
import type { AppState } from "../lib/digivoice/types"
const saved = (page: Page) =>
  page.evaluate<AppState>(
    () => JSON.parse(localStorage.getItem("digivoice.state.v1")!).state
  )
test("Digi shares theme, slot completion and confirmed inventory plans", async ({
  page,
}) => {
  let requests = 0
  await page.route("**/api/digi-ai/plan", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { configured: true } })
    const body = route.request().postDataJSON()
    requests++
    if (requests === 1)
      return route.fulfill({
        json: {
          plan: [
            { tool: "clarify", question: "How many kilograms of quinoa?" },
          ],
        },
      })
    expect(body.previous[0]).toContain("quinoa")
    return route.fulfill({
      json: {
        plan: [
          {
            tool: "create_product",
            name: "Quinoa",
            stock: 5,
            price: 120,
            unit: "kg",
          },
          { tool: "navigate", view: "catalogue" },
        ],
      },
    })
  })
  await page.goto("/")
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  await input.fill("Hey Digi, switch to dark mode")
  await input.press("Enter")
  await expect(page.locator("html")).toHaveClass(/dark/)
  await input.fill("inventory mein quinoa add karo 120 per kg")
  await input.press("Enter")
  await expect(page.getByText("How many kilograms of quinoa?")).toBeVisible()
  await input.fill("पाँच किलो")
  await input.press("Enter")
  await expect(page.getByRole("button", { name: "Confirm plan" })).toBeVisible()
  expect((await saved(page)).products.some((p) => p.name === "Quinoa")).toBe(
    false
  )
  await input.fill("हाँ")
  await input.press("Enter")
  await expect
    .poll(async () => (await saved(page)).products[0].name)
    .toBe("Quinoa")
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: /^Catalogue/ })
  ).toHaveAttribute("aria-current", "page")
  await page.reload()
  await expect(input).toBeVisible()
  expect(
    (await saved(page)).products.filter((p) => p.name === "Quinoa")
  ).toHaveLength(1)
  expect(requests).toBe(2)
})

test("a cancelled or stale voice plan cannot overwrite shop settings", async ({
  page,
}) => {
  await page.goto("/")
  const input = page.getByPlaceholder(
    "Ask Digi — sales, stock, bills or commands"
  )
  const propose = async () => {
    await input.fill("Set my name to Meera")
    await input.press("Enter")
    await expect(
      page.getByRole("button", { name: "Confirm plan" })
    ).toBeVisible()
  }
  await propose()
  await page.getByRole("button", { name: "Cancel plan" }).click()
  expect((await saved(page)).shop.ownerName).not.toBe("Meera")
  await propose()
  await page.clock.setFixedTime(new Date(Date.now() + 120000))
  await page.getByRole("button", { name: "Confirm plan" }).click()
  await expect(
    page.getByText(/shop changed or this request expired/)
  ).toBeVisible()
  expect((await saved(page)).shop.ownerName).not.toBe("Meera")
})
