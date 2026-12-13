import { expect, test } from "@playwright/test"

test("50 independent browser recordings and recovery without reload", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = []
    const context = new AudioContext()
    const tone = context.createOscillator()
    tone.start()
    let denied = true
    navigator.mediaDevices.getUserMedia = async () => {
      if (denied) {
        denied = false
        throw new DOMException("denied", "NotAllowedError")
      }
      await context.resume()
      const output = context.createMediaStreamDestination()
      tone.connect(output)
      const track = output.stream.getAudioTracks()[0]
      tracks.push(track)
      track.addEventListener("ended", () => tone.disconnect(output))
      return output.stream
    }
    Object.assign(window, { tracks })
  })
  let uploads = 0
  await page.route("**/api/digi-ai/transcribe", async (route) => {
    const request = route.request()
    if (request.method() === "GET")
      return route.fulfill({ json: { configured: true } })
    const body = request.postDataBuffer()!
    expect(body.toString("latin1")).toContain('filename="speech.webm"')
    const header = Buffer.from([0x1a, 0x45, 0xdf, 0xa3])
    expect(body.indexOf(header)).toBeGreaterThan(0)
    expect(body.indexOf(header)).toBe(body.lastIndexOf(header))
    uploads++
    if (uploads === 5) return route.fulfill({ status: 401, json: {} })
    return route.fulfill({ json: { text: "Good morning Digi" } })
  })
  await page.route("**/api/digi-ai/speak", (r) =>
    r.fulfill({ json: { configured: false } })
  )
  await page.goto("/demo")
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const mic = page.getByRole("button", {
    name: "Record a question for Digi",
  })
  const stop = page.getByRole("button", { name: "Stop recording" })
  await mic.click()
  await expect(page.getByText(/Allow microphone access/)).toBeVisible()
  // Rapid presses while getUserMedia is pending must share one capture.
  await mic.evaluate((button) => {
    if (!(button instanceof HTMLButtonElement))
      throw new Error("Expected microphone button")
    button.click()
    button.click()
    button.click()
  })
  await expect(stop).toBeVisible()
  await expect(page.getByTestId("digi-ai-voice")).toBeVisible()
  await expect(
    page.getByPlaceholder("Ask Digi — sales, stock, bills or commands")
  ).toHaveCount(0)
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    })
    document.dispatchEvent(new Event("visibilitychange"))
    Reflect.deleteProperty(document, "hidden")
  })
  await expect(mic).toBeEnabled()
  await expect(page.getByTestId("digi-ai-voice")).toHaveCount(0)
  expect(uploads).toBe(0)
  expect(
    await page.evaluate(
      () =>
        (window as unknown as Window & { tracks: MediaStreamTrack[] }).tracks
          .length
    )
  ).toBe(1)
  for (let i = 1; i <= 55; i++) {
    await mic.click()
    await expect(stop).toBeVisible()
    if (await stop.isVisible()) {
      await page.waitForTimeout(220)
      await stop.click()
    }
    await expect.poll(() => uploads).toBe(i)
    await expect(mic).toBeEnabled()
    if (i === 5)
      await expect(page.getByText(/authentication failed/)).toBeVisible()
    if ([1, 2, 4, 6, 11, 21, 51, 55].includes(i))
      await expect(page.getByText(/Good morning, sir/)).toHaveCount(
        i > 5 ? i - 1 : i
      )
  }
  expect(
    await page.evaluate(
      () =>
        (
          window as unknown as Window & { tracks: MediaStreamTrack[] }
        ).tracks.filter((t) => t.readyState !== "ended").length
    )
  ).toBe(0)
  await expect(mic).toHaveAttribute("title", /54 succeeded, 1 failed/)
})

test("Digi recovers from browser speech network failure with device dictation", async ({
  page,
}) => {
  const wav = process.env.DIGIVOICE_TEST_WAV
  const audio = wav
    ? (await import("node:fs")).readFileSync(wav).toString("base64")
    : null
  await page.addInitScript(async (encoded) => {
    let attempts = 0
    Object.assign(window, {
      SpeechRecognition: class {
        onerror?: (event: { error: string }) => void
        onend?: () => void
        start() {
          attempts++
          this.onerror?.({ error: "network" })
          this.onend?.()
        }
        abort() {}
      },
      attempts: () => attempts,
    })
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      await context.resume()
      const output = context.createMediaStreamDestination()
      const source = context.createBufferSource()
      if (encoded) {
        const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
        source.buffer = await context.decodeAudioData(bytes.buffer)
        source.connect(output)
        source.start(context.currentTime + 0.2)
      }
      Object.assign(window, { track: output.stream.getAudioTracks()[0] })
      return output.stream
    }
  }, audio)
  await page.goto("/demo")
  await page.getByRole("button", { name: "Mute spoken replies" }).click()
  const mic = page.getByRole("button", { name: "Record a question for Digi" })
  const stop = page.getByRole("button", { name: "Stop recording" })
  await mic.click()
  await expect(stop).toBeVisible()
  if (audio) {
    await page.waitForTimeout(3000)
    await stop.click()
    await expect(page.getByText(/pending orders/i)).toBeVisible({ timeout: 110000 })
  } else {
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      })
      document.dispatchEvent(new Event("visibilitychange"))
      Reflect.deleteProperty(document, "hidden")
    })
  }
  await expect(mic).toBeEnabled()
  expect(
    await page.evaluate(() => Reflect.get(window, "track").readyState)
  ).toBe("ended")
  await mic.click()
  await expect(stop).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, "attempts")())).toBe(1)
})
