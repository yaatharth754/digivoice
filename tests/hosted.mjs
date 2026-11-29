import { chromium } from "@playwright/test"
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID } from "node:crypto"
const base = process.env.TEST_MAIL_DIR
const origin = process.env.TEST_APP_URL
if (
  !base ||
  !origin ||
  !["127.0.0.1", "localhost"].includes(new URL(origin).hostname)
)
  throw Error(
    "Set TEST_MAIL_DIR and a loopback TEST_APP_URL for the disposable auth stack."
  )

const delay = (ms) => new Promise((r) => setTimeout(r, ms))
async function mailLink(email, kind) {
  for (let i = 0; i < 100; i++) {
    for (const f of fs
      .readdirSync(base)
      .filter((x) => /^mail-.*eml$/.test(x))
      .sort()
      .reverse()) {
      const body = fs
        .readFileSync(base + "/" + f, "utf8")
        .replace(/=\r?\n/g, "")
        .replaceAll("=3D", "=")
        .replaceAll("&amp;", "&")
      if (!body.includes(email)) continue
      const matches =
        body.match(
          /http:\/\/(?:127\.0\.0\.1|localhost):\d+\/auth\/v1\/verify[^\s"<>]+/g
        ) || []
      const m = matches.find((x) => x.includes("type=" + kind))
      if (m) return m
    }
    await delay(100)
  }
  throw Error("No " + kind + " verification link for test signup")
}
;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE,
    headless: true,
  })
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 850 },
      reducedMotion: "reduce",
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(9000)
    await ctx.route("https://fonts.**", (r) => r.abort())
    const email = "dv" + Date.now() + "@example.test",
      password = randomUUID() + "-Aa1"
    const status = () => page.locator("[role=status]").allTextContents()
    await page.goto(origin)
    await page.waitForURL("**/login")
    assert.equal(
      (await ctx.request.get(origin + "/api/workspace")).status(),
      401
    )
    assert.equal(
      (
        await ctx.request.get(origin + "/api/tracking?tracking=invalid")
      ).status(),
      401
    )
    await page.getByRole("button", { name: "Create account" }).click()
    await page.getByLabel("Email", { exact: true }).fill(email)
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click()
    await page
      .getByText(/Check your inbox/)
      .waitFor()
      .catch(async (e) => {
        throw Error("Signup: " + (await status()) + " " + e.message)
      })
    const confirm = await mailLink(email, "signup")
    await page.goto(confirm)
    await page.getByRole("navigation", { name: "Main", exact: true }).waitFor()
    console.log("PASS real signup, SMTP verification, PKCE, protected routes")
    const api = async (method, path, body) =>
      page.evaluate(
        async ({ method, path, body }) => {
          const r = await fetch(path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
          })
          return [r.status, await r.text()]
        },
        { method, path, body }
      )
    const input = page.getByRole("textbox", { name: "Editable transcript" })
    for (const cmd of [
      "new order for Meera",
      "add 2 kg rice",
      "mark ready",
      "generate invoice",
    ]) {
      await input.fill(cmd)
      await input.press("Enter")
      await delay(140)
    }
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Generate invoice" })
      .click()
    let w
    for (let i = 0; i < 30; i++) {
      w = JSON.parse((await api("GET", "/api/workspace"))[1])
      if (w.snapshot?.invoices.length) break
      await delay(150)
    }
    assert.equal(w.snapshot.invoices.length, 1)
    const b = w.snapshot.invoices[0]
    assert.equal(b.totalPaise, 19950)
    await page
      .getByRole("navigation", { name: "Main", exact: true })
      .getByRole("button", { name: /Order queue/ })
      .click()
    await page.getByLabel("Finalized order").selectOption(b.orderId)
    await page.getByRole("button", { name: "Open or create delivery" }).click()
    await page.getByRole("button", { name: "Processing", exact: true }).click()
    await page
      .getByRole("button", { name: "Dispatched", exact: true })
      .waitFor()
    const tracking = await page.getByLabel("Tracking number").inputValue()
    assert.match(tracking, /[-]/)
    let created = await api("POST", "/api/tracking", { order: b.orderId })
    assert.equal(JSON.parse(created[1]).tracking, tracking)
    assert.equal(
      (
        await api("PATCH", "/api/tracking", {
          tracking,
          from: "Placed",
          to: "Delivered",
        })
      )[0],
      400
    )
    assert.equal((await api("GET", "/api/tracking?tracking=incorrect"))[0], 400)
    assert.equal(
      (
        await api("PATCH", "/api/tracking", {
          tracking,
          from: "Placed",
          to: "Processing",
        })
      )[0],
      409
    )
    await page.reload()
    assert.equal(
      JSON.parse((await api("GET", "/api/tracking?tracking=" + tracking))[1])
        .history.length,
      2
    )
    console.log(
      "PASS protected delivery creation, tracking ID reuse, history, reload, invalid transitions"
    )
    await page
      .getByRole("navigation", { name: "Main", exact: true })
      .getByRole("button", { name: "Invoices", exact: true })
      .click()
    await page.getByRole("textbox", { name: "Customer email" }).fill(email)
    await page.getByRole("button", { name: "Review Gmail draft" }).click()
    const draft = ctx.waitForEvent("request", (request) =>
      request.url().startsWith("https://mail.google.com/mail/?")
    )
    await ctx.route("https://mail.google.com/**", (route) =>
      route.fulfill({ body: "Gmail compose test" })
    )
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Open Gmail" })
      .click()
    const fields = new URL((await draft).url()).searchParams
    assert.equal(fields.get("to"), email)
    assert.ok(fields.get("su").includes(b.number))
    assert.ok(fields.get("body").includes("₹199.50"))
    console.log("PASS Gmail compose fields from the persisted invoice")
    assert.equal(
      (
        await api("PUT", "/api/workspace", {
          revision: w.revision,
          owner: "different-user",
          snapshot: w.snapshot,
        })
      )[0],
      409
    )
    const dirty = structuredClone(w.snapshot)
    dirty.invoices[0].totalPaise++
    const rev = (
      await api("PUT", "/api/workspace", {
        revision: w.revision,
        snapshot: dirty,
        owner: w.owner,
      })
    )[0]
    assert.equal(rev, 422)
    // Separate cookie jars exercise login and recovery for the same real local account.
    const next = await browser.newContext()
    const p = await next.newPage()
    await p.goto(origin + "/login")
    await p.getByLabel("Email", { exact: true }).fill(email)
    await p.getByLabel("Password", { exact: true }).fill("invalid-password")
    await p.getByRole("button", { name: "Sign in", exact: true }).click()
    await p.getByText(/Invalid login credentials/i).waitFor()
    await p.getByRole("button", { name: "Forgot password?" }).click()
    await p.getByLabel("Email", { exact: true }).fill(email)
    await p.getByRole("button", { name: "Send reset link" }).click()
    await p.getByText(/check your inbox/i).waitFor()
    await p.goto(await mailLink(email, "recovery"))
    await p.getByRole("heading", { name: "Save new password" }).waitFor()
    const replacement = password + "-updated"
    await p.getByLabel("Password", { exact: true }).fill(replacement)
    await p.getByRole("button", { name: "Save new password" }).click()
    await p.getByRole("navigation", { name: "Main", exact: true }).waitFor()
    const fresh = await browser.newContext({
      viewport: { width: 1440, height: 850 },
    })
    const pp = await fresh.newPage()
    await pp.goto(origin + "/login")
    await pp.getByLabel("Email", { exact: true }).fill(email)
    await pp.getByLabel("Password", { exact: true }).fill(replacement)
    await pp.getByRole("button", { name: "Sign in", exact: true }).click()
    await pp.getByRole("navigation", { name: "Main", exact: true }).waitFor()
    console.log(
      "PASS reset email, recovery callback, password update, invalid and valid password login"
    )
    const drop = pp.locator('button[aria-haspopup="menu"]').last()
    await drop.click()
    const signout = pp.getByRole("menuitem", { name: /Sign out/ })
    await signout.click()
    await pp.waitForURL("**/login")
    assert.equal(
      (await fresh.request.get(origin + "/api/workspace")).status(),
      401
    )
    console.log("PASS logout revokes workspace access")
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
