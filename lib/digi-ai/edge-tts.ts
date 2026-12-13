import { createHash, randomBytes, randomUUID } from "node:crypto"

import WebSocket from "ws"

/**
 * Free, server-side speech synthesis through Microsoft Edge's Read Aloud
 * service. It needs no API key, so the deployed app can keep a natural voice
 * without a local engine. This is a best-effort service, not an official API:
 * if it changes or is blocked, callers fall back to the browser voice.
 */

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
const SEC_MS_GEC_VERSION = "2-143.0.3650.96"
const EDGE_COPYRIGHT =
  "Copyright (C) Microsoft Corporation. All rights reserved."
const AUDIO_PATH = "Path:audio\r\n"
const MAX_AUDIO_BYTES = 8 * 1024 * 1024
const TIMEOUT_MS = 25_000

export const EDGE_VOICES = {
  /** Calm British male, closest free online match to a butler. */
  en: "en-GB-RyanNeural",
  /** Male Hindi voice. */
  hi: "hi-IN-MadhurNeural",
} as const

export type EdgeVoice = keyof typeof EDGE_VOICES

export function onlineTtsEnabled() {
  const flag = process.env.DIGI_ONLINE_TTS?.trim().toLowerCase()
  return flag !== "0" && flag !== "false" && flag !== "off"
}

export function onlineVoiceName(voice: EdgeVoice) {
  return voice === "hi"
    ? process.env.DIGI_HINDI_ONLINE_VOICE?.trim() || EDGE_VOICES.hi
    : process.env.DIGI_ENGLISH_ONLINE_VOICE?.trim() || EDGE_VOICES.en
}

const SWAP_FIRST_WORD = { word: 0xef0569fb, sum: 0x76f50f34, product: 0xc3efea97 }
const SWAP_SECOND_WORD = { word: 0xc31713db, sum: 0x1881ce3c, product: 0x35bd1ec9 }
const MIX_FIRST_WORD = [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83]
const MIX_SECOND_WORD = [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69]

function swapHalves(value: number) {
  return ((value << 16) | (value >>> 16)) >>> 0
}

function swapTerm(
  word: number,
  key: number,
  multiplier: { word: number; sum: number; product: number }
) {
  const sum = Math.imul(word, key) + Math.imul(swapHalves(word), multiplier.word)
  const product = Math.imul(swapHalves(sum), multiplier.sum) >>> 0
  return (Math.imul(swapHalves(product), multiplier.product) + product) >>> 0
}

function swapAndMultiply(value: number, multipliers: number[]) {
  for (const multiplier of multipliers) {
    value = Math.imul(swapHalves(value), multiplier) >>> 0
  }
  return value
}

/** Compact 64-bit checksum used by Edge's clock-skew token. */
function checksum64(message: Uint8Array, digest: Uint8Array) {
  const digestView = new DataView(
    digest.buffer,
    digest.byteOffset,
    digest.byteLength
  )
  const firstKey = (digestView.getUint32(0, true) | 1) >>> 0
  const secondKey = (digestView.getUint32(4, true) | 1) >>> 0
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8)
  padded.set(message)
  const words = new DataView(padded.buffer)

  let swapSum = 0
  let lastSwap = 0
  let mix = 0
  let mixSum = 0
  for (let offset = 0; offset < padded.length; offset += 8) {
    const firstWord = words.getUint32(offset, true)
    const secondWord = words.getUint32(offset + 4, true)
    const firstSwap = swapTerm(firstWord, firstKey, SWAP_FIRST_WORD)
    lastSwap = swapTerm(secondWord, secondKey, SWAP_SECOND_WORD)
    swapSum = (swapSum + firstSwap + lastSwap) >>> 0
    mix = swapAndMultiply(Math.imul(mix + firstWord, firstKey), MIX_FIRST_WORD)
    mixSum = (mixSum + mix) >>> 0
    mix = swapAndMultiply(Math.imul(mix + secondWord, secondKey), MIX_SECOND_WORD)
    mixSum = (mixSum + mix) >>> 0
  }

  const output = new Uint8Array(8)
  const view = new DataView(output.buffer)
  view.setUint32(0, lastSwap ^ mix, true)
  view.setUint32(4, swapSum ^ mixSum, true)
  return output
}

function upperHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
}

function secMsGecToken() {
  const ticks = Math.floor(Date.now() / 1000) + 11_644_473_600
  const rounded = ticks - (ticks % 300)
  const windowsTicks = rounded * 10_000_000
  const message = new TextEncoder().encode(
    `${EDGE_COPYRIGHT}${windowsTicks}${TRUSTED_CLIENT_TOKEN}`
  )
  const digest = new Uint8Array(
    createHash("sha256").update(Buffer.from(message)).digest()
  )
  return `${upperHex(checksum64(message, digest))}-${upperHex(digest)}`
}

function escapeXml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function synthesisUrl() {
  return (
    "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
    `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
    `&Sec-MS-GEC=${secMsGecToken()}` +
    `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}` +
    `&ConnectionId=${randomUUID()}`
  )
}

function ssml(text: string, voice: EdgeVoice) {
  const locale = voice === "hi" ? "hi-IN" : "en-GB"
  const rate = voice === "hi" ? "-2%" : "-4%"
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" ` +
    `xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${locale}">` +
    `<voice name="${onlineVoiceName(voice)}">` +
    `<prosody pitch="-2Hz" rate="${rate}" volume="+0%">${escapeXml(text)}</prosody>` +
    `</voice></speak>`
  )
}

/** Synthesize a short reply to MP3. Rejects on timeout or a partial stream. */
export async function synthesizeEdgeSpeech(
  text: string,
  voice: EdgeVoice
): Promise<Buffer> {
  const requestId = randomBytes(16).toString("hex")
  return new Promise<Buffer>((resolve, reject) => {
    const socket = new WebSocket(synthesisUrl(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
          "(KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
      },
    })

    const chunks: Buffer[] = []
    let bytes = 0
    let settled = false

    const cleanup = () => {
      clearTimeout(timer)
      socket.removeAllListeners()
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close()
      }
    }
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    const finish = () => {
      if (settled) return
      settled = true
      cleanup()
      if (!bytes) {
        reject(new Error("Edge TTS returned no audio."))
        return
      }
      resolve(Buffer.concat(chunks))
    }

    const timer = setTimeout(
      () => fail(new Error("Edge TTS timed out.")),
      TIMEOUT_MS
    )

    socket.on("open", () => {
      socket.send(
        `X-Timestamp:${new Date().toISOString()}\r\n` +
          "Content-Type:application/json; charset=utf-8\r\n" +
          "Path:speech.config\r\n\r\n" +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: {
                    sentenceBoundaryEnabled: "false",
                    wordBoundaryEnabled: "false",
                  },
                  outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                },
              },
            },
          })
      )
      socket.send(
        `X-RequestId:${requestId}\r\n` +
          "Content-Type:application/ssml+xml\r\n" +
          `X-Timestamp:${new Date().toISOString()}Z\r\n` +
          "Path:ssml\r\n\r\n" +
          ssml(text, voice)
      )
    })

    socket.on("message", (data, isBinary) => {
      if (!isBinary) {
        const message = data.toString()
        if (message.includes("Path:turn.end")) finish()
        return
      }
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer)
      const headerEnd = buffer.indexOf(AUDIO_PATH)
      if (headerEnd < 0) return
      const audio = buffer.subarray(headerEnd + AUDIO_PATH.length)
      bytes += audio.length
      if (bytes > MAX_AUDIO_BYTES) {
        fail(new Error("Edge TTS returned too much audio."))
        return
      }
      chunks.push(audio)
    })

    socket.on("error", (error: Error) =>
      fail(new Error(`Edge TTS connection failed: ${error.message}`))
    )
    socket.on("close", () => {
      if (!settled) fail(new Error("Edge TTS closed before the audio finished."))
    })
  })
}
