import type { Operation } from "./voice-tools"
import type { ParsedCommand } from "../digivoice/types"
import { recognizeButler } from "./butler-knowledge"
import { stripWakePhrase } from "./wake"

export function localPlan(raw: string): Operation[] | null {
  const text = stripWakePhrase(raw)
    .replace(/[.!?।]+$/, "")
    .replace(/^please\s+/i, "")
  const theme =
    /^(?:(?:set|switch|change|turn on|use|enable)(?: the)?(?: theme)?(?: to)? )?(dark|light|system)(?: mode| theme)?(?: (?:on |kar |kar do|karo))*$/i.exec(
      text
    )
  if (theme)
    return [
      {
        tool: "set_theme",
        theme: theme[1].toLowerCase() as "dark" | "light" | "system",
      },
    ]
  const name =
    /^(?:(?:set|change|rename)(?: the)? (my name|owner name|shop name|store name|my shop|my store)(?: to| as)? (.{1,120})|(?:mera|owner|shop|store) (?:ka )?naam (.{1,120}?) rakho)$/i.exec(
      text
    )
  if (name) {
    const val = (name[2] ?? name[3] ?? "").trim()
    if (val && !/\b(?:and|then|aur)\b/i.test(val)) {
      const target = name[1] ?? (/mera/i.test(text) ? "my name" : "shop name")
      return [
        /owner|my name/i.test(target)
          ? { tool: "shop_settings", ownerName: val }
          : { tool: "shop_settings", name: val },
      ]
    }
  }
  return null
}

export function compoundRequest(text: string) {
  return /\b(?:and|then|aur|phir)\s+(?:then\s+)?(?:add|apply|set|change|give|generate|record|charge|open|create|switch|bill|collect|send|mark|remove|checkout|take|pay|download|show|print|go|update|delete|rename|hold|resume)\b|(?:और|फिर)\s+(?!जोड़ो|डालो)/i.test(
    text
  )
}

const LOCAL_INTENTS = new Set<ParsedCommand["intent"]>([
  "CREATE_ORDER",
  "CREATE_PRODUCT",
  "ADD_ITEM",
  "UPDATE_ITEM",
  "CORRECT_ACTION",
  "REMOVE_ITEM",
  "CLEAR_CART",
  "CANCEL_ORDER",
  "UNDO_ACTION",
  "REDO_ACTION",
])

export function needsPlanning(raw: string, parsed: ParsedCommand) {
  const text = stripWakePhrase(raw)
  const butlerHit = recognizeButler(text)
  if (
    butlerHit &&
    [
      "add",
      "remove",
      "changeQuantity",
      "followQuantity",
      "multiplyQuantity",
      "cancelCart",
      "clearCart",
      "undo",
      "redo",
      "openCart",
      "newCart",
      "renameCart",
      "listCarts",
      "showCart",
      "addProduct",
      "changePrice",
      "changeCost",
      "renameProduct",
      "changeCategory",
      "addAlias",
      "activateProduct",
      "deactivateProduct",
      "deleteProduct",
      "minStock",
      "barcode",
    ].includes(butlerHit.intent) &&
    !compoundRequest(text.replace(/\band add\b/i, ""))
  ) {
    return false
  }
  if (parsed.intent === "CREATE_PRODUCT") return false
  if (
    LOCAL_INTENTS.has(parsed.intent) &&
    !compoundRequest(text.replace(/\band add\b/i, ""))
  ) {
    return false
  }
  return (
    compoundRequest(text) ||
    parsed.intent === "NEEDS_CLARIFICATION" ||
    /^(?:set|change|update|rename) (?:my|the|this|owner|shop|store|cart)\b/i.test(
      text
    ) ||
    /\b(?:theme|settings|inventory|stock|maal|expense|kharcha|catalogue|payment|batch|return|waste|damaged?|spoiled|kharaab|export|delivery|task|reminder|closing|refund|credit|udhaar|udhar|baaki|outstanding|balances?|barcode|reorder|cost|owner|my name|shop name|profit|forecast|expiry|history|dues|paid|discount|chhoot|chhut|riayat|checkout|price|daam|keemat|category|alias|rename|activate|deactivate|dashboard|invoices|customers|queue|counter|insights|hold|resume|urgent|ready|redo)\b|(?:स्टॉक|इन्वेंटरी|खर्च|बकाया|उधार|छूट|डार्क|लाइट|थीम|सेटिंग्स|रिमाइंडर|मेरा नाम)/i.test(
      text
    )
  )
}

export function confirmationWord(raw: string) {
  const text = stripWakePhrase(raw)
  if (
    /^(?:yes|confirm|yes confirm|approve|haan|han|haan karo|हां|हाँ|पुष्टि करें)[.!।]?$/i.test(
      text
    )
  )
    return true
  if (
    /^(?:no|cancel|stop|no thanks|nahi|nahin|नहीं|रद्द)[.!।]?$/i.test(text)
  )
    return false
  return undefined
}
