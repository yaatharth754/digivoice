/**
 * Questions that are not about the shop at all. Both the browser fallback and
 * the server reader use this list so a news question never gets a sales answer.
 */
export const OFF_TOPIC =
  /\b(?:news|khabar|khabrein|samachar|headlines?|weather|mausam|sensex|nifty|cricket|ipl|bollywood|movie|film|election|politics|joke|chutkula)\b/i

export function offTopicMessage(english: boolean) {
  return english
    ? "I only answer from your shop records, so I can't help with news or general questions."
    : "Main sirf aapki dukaan ke records se answer karta hoon, isliye news ya general sawaal nahi bata sakta."
}
