/** Shared Hindi/English detection and speech-friendly text helpers. */

export function isDevanagari(text: string) {
  return /[\u0900-\u097F]/.test(text)
}

/** Common Hinglish words. Two or more means the reply sounds Hindi-ish. */
const HINGLISH_MARKERS = new Set([
  "aaj",
  "kal",
  "kya",
  "hai",
  "hain",
  "kitna",
  "kitni",
  "kaise",
  "kaun",
  "kaunse",
  "batao",
  "bata",
  "dikhao",
  "chahiye",
  "nahi",
  "nahin",
  "haan",
  "theek",
  "achha",
  "paisa",
  "paise",
  "baaki",
  "udhaar",
  "udhar",
  "kamai",
  "munafa",
  "sabse",
  "zyada",
  "hue",
  "hui",
  "hua",
  "karo",
  "kar",
  "mujhe",
  "mera",
  "mere",
  "bhai",
  "yaar",
  "wala",
  "wale",
  "rupaye",
])

export function speaksHindi(text: string) {
  if (isDevanagari(text)) return true
  const words = text.toLowerCase().match(/[a-z]+/g) ?? []
  let hits = 0
  for (const word of words) {
    if (HINGLISH_MARKERS.has(word) && (hits += 1) >= 2) return true
  }
  return false
}

/** Make a written answer sound right when spoken: "₹1,319" not "rupee sign". */
export function speechText(text: string) {
  return text
    .replace(/₹\s?/g, "rupees ")
    .replace(/%/g, " percent")
    .replace(/\bORD-/g, "order ")
    .replace(/\bINV-/g, "invoice ")
    .replace(/[–—]/g, ", ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

export type SpeechVoice = "en" | "hi"

/** Honour an explicit voice, otherwise infer Hindi from the reply text. */
export function chooseSpeechVoice(
  text: string,
  requested?: unknown
): SpeechVoice {
  if (requested === "hi" || requested === "en") return requested
  return speaksHindi(text) ? "hi" : "en"
}
