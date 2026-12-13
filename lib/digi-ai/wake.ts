const WAKE_PHRASE =
  /^(?:(?:hey|hi|hello|ok|okay|yo|namaste|suno|listen|please|हे|हाय|हेलो|सुनो|नमस्ते)\s+)*(?:digi(?:\s+ai)?|डिजी|दिजी)(?:(?:\s*[,;:\-.!?]+\s*)|\s+|$)/i

export function stripWakePhrase(text: string) {
  return text.trim().replace(WAKE_PHRASE, "").trim()
}

export function isWakeOnly(text: string) {
  const trimmed = text.trim()
  return Boolean(trimmed) && WAKE_PHRASE.test(trimmed) && !stripWakePhrase(trimmed)
}
