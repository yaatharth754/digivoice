import test from "node:test"
import assert from "node:assert/strict"
import {
  uploadRecording,
  MAX_AUDIO_BYTES,
  recordingError,
  voiceStats,
} from "../lib/digi-ai/transcription"
import { POST } from "../app/api/digi-ai/transcribe/route"

const audio = new Blob(["recording"], { type: "audio/webm;codecs=opus" })
const session = () => ({
  id: "controlled",
  signal: new AbortController().signal,
  durationMs: 1000,
})

test("Groq proxy preserves status, protects diagnostics and returns actionable cooldowns", async (t) => {
  const old = process.env.GROQ_API_KEY
  process.env.GROQ_API_KEY = "test-only"
  t.after(() => {
    if (old === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = old
  })
  let status = 200
  const upstream = t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const file = (init.body as FormData).get("file") as File
      assert.equal(file.name, "speech.webm")
      return Response.json(
        status === 200
          ? { text: "ok" }
          : { error: { message: "private detail" } },
        { status, headers: { "Retry-After": "12" } }
      )
    }
  )
  const send = () => {
    const body = new FormData()
    body.append("file", audio, "voice.webm")
    return POST(
      new Request("http://localhost/transcribe", { method: "POST", body })
    )
  }
  for (status of [401, 403, 408, 413, 415, 429, 500, 502, 503]) {
    const response = await send()
    assert.equal(response.status, status)
    assert.doesNotMatch(await response.text(), /private detail/)
    if (status === 429) assert.equal(response.headers.get("retry-after"), "12")
  }
  status = 200
  for (let i = 9; i < 30; i++) assert.equal((await send()).status, 200)
  const limited = await send()
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get("retry-after")) > 0)
  assert.equal(upstream.mock.callCount(), 30)
})

test("voice uploads recover from network and 500, reject invalid inputs, and respect quota", async (t) => {
  let status = 0
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (!status) {
      status = 500
      throw new TypeError("offline")
    }
    const code = status
    status = 200
    return Response.json(code === 200 ? { text: "ok" } : {}, {
      status: code,
      headers: code === 429 ? { "Retry-After": "1" } : {},
    })
  })
  assert.equal((await uploadRecording(audio, session())).text, "ok")
  assert.equal(fetch.mock.callCount(), 3)
  for (const [code, pattern] of [
    [401, /authentication/],
    [403, /denied/],
    [408, /timed out/],
    [422, /processed/],
    [415, /format/],
    [413, /large/],
  ] as const) {
    status = code
    await assert.rejects(uploadRecording(audio, session()), pattern)
    assert.equal((await uploadRecording(audio, session())).text, "ok")
  }
  await assert.rejects(
    uploadRecording(new Blob([], { type: "audio/webm" }), session()),
    /processed/
  )
  await assert.rejects(
    uploadRecording(new Blob(["x"], { type: "text/plain" }), session()),
    /format/
  )
  await assert.rejects(
    uploadRecording(
      new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)], { type: "audio/wav" }),
      session()
    ),
    /large/
  )
  assert.match(
    recordingError(new DOMException("", "NotAllowedError")),
    /Allow microphone/
  )
  status = 429
  await assert.rejects(uploadRecording(audio, session()), /1 seconds/)
  const count = fetch.mock.callCount()
  await assert.rejects(uploadRecording(audio, session()), /limit/)
  assert.equal(fetch.mock.callCount(), count)
  await new Promise((resolve) => setTimeout(resolve, 1050))
  assert.equal((await uploadRecording(audio, session())).text, "ok")
  assert.equal(voiceStats.retries, 2)
})

test("50 paced uploads traverse the real proxy with a controlled upstream", async (t) => {
  const original = process.env.GROQ_API_KEY
  process.env.GROQ_API_KEY = "test-only"
  t.after(() => {
    if (original === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = original
  })
  let now = Date.now()
  t.mock.method(Date, "now", () => now)
  let upstream = 0
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/digi-ai/transcribe")
      return POST(
        new Request("http://localhost" + url, {
          ...init,
          headers: { "x-real-ip": "controlled-session" },
        })
      )
    assert.equal(url, "https://api.groq.com/openai/v1/audio/transcriptions")
    upstream++
    return Response.json({ text: "voice " + upstream })
  })
  for (let i = 1; i <= 50; i++) {
    now += 3000
    assert.equal((await uploadRecording(audio, session())).text, "voice " + i)
  }
  assert.equal(upstream, 50)
})
