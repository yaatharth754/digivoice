import type {
  Intent,
  Language,
  Order,
  ParsedCommand,
  Priority,
  Product,
  Unit,
} from "@/lib/digivoice/types"
import { stripWakePhrase } from "@/lib/digi-ai/wake"

const HINDI_NUMBERS: Record<string, number> = {
  aadha: 0.5,
  adha: 0.5,
  paav: 0.25,
  dedh: 1.5,
  sawa: 1.25,
  dhai: 2.5,
  ek: 1,
  do: 2,
  teen: 3,
  tin: 3,
  chaar: 4,
  char: 4,
  panch: 5,
  paanch: 5,
  chhe: 6,
  che: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnees: 19,
  bees: 20,
  pachees: 25,
  tees: 30,
  pachaas: 50,
  sau: 100,
}

const ENGLISH_NUMBERS: Record<string, number> = {
  half: 0.5,
  quarter: 0.25,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
}

const UNIT_WORDS: Record<string, Unit> = {
  kg: "kg",
  kgs: "kg",
  kilo: "kg",
  kilos: "kg",
  kilogram: "kg",
  kilograms: "kg",
  g: "g",
  gm: "g",
  gms: "g",
  gram: "g",
  grams: "g",
  litre: "litre",
  litres: "litre",
  liter: "litre",
  liters: "litre",
  ltr: "litre",
  l: "litre",
  ml: "ml",
  millilitre: "ml",
  milliliter: "ml",
  piece: "piece",
  pieces: "piece",
  pc: "piece",
  pcs: "piece",
  unit: "piece",
  units: "piece",
  nag: "piece",
  dozen: "dozen",
  dozens: "dozen",
  darjan: "dozen",
  packet: "packet",
  packets: "packet",
  pack: "packet",
  packs: "packet",
  pkt: "packet",
  box: "box",
  boxes: "box",
  dabba: "box",
  bundle: "bundle",
  bundles: "bundle",
  gaddi: "bundle",
}

const HINDI_WORDS = [
  "karo",
  "kar",
  "kardo",
  "kar do",
  "dal",
  "daal",
  "chawal",
  "cheeni",
  "chini",
  "doodh",
  "dahi",
  "paneer",
  "makhan",
  "tel",
  "chai",
  "namak",
  "haldi",
  "mirch",
  "dhaniya",
  "jeera",
  "pyaz",
  "aloo",
  "tamatar",
  "gobhi",
  "kela",
  "seb",
  "ande",
  "sabun",
  "bhai",
  "ji",
  "aaj",
  "kal",
  "hafte",
  "mahine",
  "kitna",
  "kitne",
  "kitni",
  "kya",
  "kaise",
  "kaun",
  "hai",
  "hain",
  "ka",
  "ki",
  "ke",
  "batao",
  "bata",
  "becha",
  "bech",
  "banao",
  "bana",
  "bhej",
  "dikhao",
  "hatao",
  "nikalo",
  "naya",
  "nayi",
  "le",
  "aao",
  "kholo",
  "rok",
  "taiyar",
  "jaldi",
  "abhi",
  "haan",
  "theek",
  "matlab",
  "sirf",
  "chhoot",
  "chhut",
  "chhott",
  "riayat",
  "pratishat",
]

const DEVANAGARI = /[\u0900-\u097F]/

const PRICE_WORDS =
  /(?:₹|rs\.?|rupees?|rupaye?|rate|price|at|@)\s*(\d+(?:\.\d{1,2})?)(?!\d)(?!\s*(?:%|percent|pratishat))/i
const PRICE_AFTER =
  /(\d+(?:\.\d{1,2})?)(?!\d)\s*(?:₹|rs\.?|rupees?|rupaye?|per\s+unit)/i

const DISCOUNT_WORD =
  /\b(?:discounts?|chhoot|chhut|chhott|riayat|percent\s*off|pratishat)\b/i
const DISCOUNT_CLEAR =
  /\b(?:remove|clear|delete|drop|without|no|hatao|hata|nikalo|nikal|band|mukt)\b/i
const ADD_COMMAND =
  /\b(?:add|another|increase|plus|dal|daal|lagao|chahiye|karo|kar do|de do|bech do|create product|new product|naya product)\b/

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i

const CATEGORY_WORDS = [
  "dairy",
  "staples",
  "vegetables",
  "fruits",
  "snacks",
  "household",
  "personal care",
  "beverages",
  "bakery",
]

export function detectLanguage(text: string): Language {
  if (DEVANAGARI.test(text)) return "Hindi"
  const words = normalize(text).split(" ")
  const hits = words.filter((word) => HINDI_WORDS.includes(word)).length
  if (hits > 0) return "Hinglish"
  return "English"
}

function normalize(value: string) {
  return ` ${value
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\u0900-\u097F@.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `
}

function levenshtein(a: string, b: string) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j]
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
      prev = temp
    }
  }
  return row[b.length]
}

interface ProductMatch {
  product?: Product
  candidates: Product[]
  fuzzy: boolean
  spoken?: string
}

export function findProduct(text: string, products: Product[]): ProductMatch {
  // Keep periods out of matching so "amul curd." still matches "Amul Curd".
  const padded = normalize(text).replace(/\./g, " ")
  const aliasMatches: { product: Product; score: number }[] = []
  const nameMatches: { product: Product; score: number }[] = []

  for (const product of products.filter((p) => p.active)) {
    for (const alias of product.aliases) {
      const needle = normalize(alias)
      if (needle.trim().length >= 2 && padded.includes(needle)) {
        aliasMatches.push({ product, score: needle.trim().length })
      }
    }
    const firstWord = normalize(product.name).trim().split(" ")[0]
    if (firstWord.length >= 3 && padded.includes(" " + firstWord + " ")) {
      nameMatches.push({ product, score: firstWord.length })
    }
    const nameNeedle = normalize(product.name)
    if (nameNeedle.trim().length >= 2 && padded.includes(nameNeedle)) {
      nameMatches.push({ product, score: nameNeedle.trim().length })
    }
  }

  const pool = [...aliasMatches, ...nameMatches]
  if (pool.length > 0) {
    const best = Math.max(...pool.map((match) => match.score))
    const top = pool.filter((match) => match.score === best)
    const unique = [...new Map(top.map((m) => [m.product.id, m.product])).values()]
    if (unique.length === 1) {
      return { product: unique[0], candidates: unique, fuzzy: false }
    }
    return { candidates: unique, fuzzy: false }
  }

  // Fuzzy fallback: spoken words are matched to single-word aliases.
  const tokens = padded
    .trim()
    .split(" ")
    .filter((token) => token.length >= 4)
  let best: { product: Product; distance: number } | null = null
  let bestDistance = Infinity
  const candidates: Product[] = []
  for (const product of products.filter((p) => p.active)) {
    const words = [
      ...product.aliases,
      product.name,
    ]
      .flatMap((alias) => normalize(alias).trim().split(" "))
      .filter((word) => word.length >= 4)
    for (const token of tokens) {
      for (const word of words) {
        const distance = levenshtein(token, word)
        const allowed = token.length >= 7 ? 2 : 1
        if (distance <= allowed) {
          if (distance < bestDistance) {
            bestDistance = distance
            best = { product, distance }
            candidates.length = 0
            candidates.push(product)
          } else if (distance === bestDistance && best) {
            if (!candidates.some((p) => p.id === product.id)) {
              candidates.push(product)
            }
          }
        }
      }
    }
  }
  if (best && candidates.length === 1) {
    return { product: best.product, candidates, fuzzy: true }
  }
  if (candidates.length > 1) {
    return { candidates, fuzzy: true }
  }

  // Last resort: strip command words and treat the remainder as a new product.
  const spoken = extractUnknownProduct(text, products)
  return { candidates: [], fuzzy: false, spoken }
}

function extractUnknownProduct(text: string, products: Product[]) {
  const cleaned = normalize(text.replace(PRICE_WORDS, " ").replace(PRICE_AFTER, " ")).replace(/\b(?:rupees?|rupaye?|rs)\b/g, " ")
    .replace(EMAIL_RE, " ")
    .replace(PRICE_WORDS, " ")
    .replace(PRICE_AFTER, " ")
    .replace(/\b(?:discounts?|chhoot|chhut|chhott|riayat|percent|pratishat|off)\b/g, " ")
    .replace(
      /\b(?:add|karo|kar do|dal|daal|lagao|chahiye|remove|delete|hatao|nikalo|update|change|set|make it|actually|new product|product|create|banao|bana|please|kindly|to|of|the|and|for)\b/g,
      " "
    )
    .replace(
      /\b(?:\d+(?:\.\d{1,3})?|aadha|adha|paav|dedh|sawa|ek|do|teen|tin|chaar|char|paanch|panch|chhe|che|saat|aath|nau|das|bees|pachees|tees|pachaas|sau)\b/g,
      " "
    )
    .replace(
      /\b(?:kg|kgs|kilo|kilos|kilogram|g|gm|gms|gram|grams|litre|liter|ltr|ml|piece|pieces|pc|pcs|dozen|darjan|packet|packets|pack|pkt|box|dabba|bundle|gaddi)\b/g,
      " "
    )
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return undefined
  const words = cleaned.split(" ").slice(0, 4)
  const known = products.some((product) =>
    product.aliases.some((alias) => normalize(alias).includes(` ${words[0]} `))
  )
  if (known) return undefined
  return words.join(" ")
}

export function extractQuantity(text: string) {
  const cleaned = text.replace(/\b(?:kar|de|bhej) do\b/gi, " ")
    .replace(EMAIL_RE, " ")
    .replace(PRICE_WORDS, " ")
    .replace(PRICE_AFTER, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)/gi, " ")
  const unitAlternation = Object.keys(UNIT_WORDS)
    .sort((a, b) => b.length - a.length)
    .join("|")

  // Slash fractions: "1/2 kg", "1 1/2 kg", "3/4 litre", "1/4"
  const fraction = new RegExp(
    `(?:(\\d+)\\s+)?(\\d+)\\s*/\\s*(\\d+)(?:\\s*(${unitAlternation})\\b)?`,
    "i"
  ).exec(cleaned)
  if (fraction && Number(fraction[3]) > 0) {
    const whole = fraction[1] ? Number(fraction[1]) : 0
    const qty = Math.round((whole + Number(fraction[2]) / Number(fraction[3])) * 1000) / 1000
    if (Number.isFinite(qty) && qty > 0) {
      return {
        quantity: qty,
        unit: fraction[4] ? UNIT_WORDS[fraction[4].toLowerCase()] : undefined,
        matched: fraction[0],
      }
    }
  }

  // Compound Hindi fractions: "sadhe teen kilo" (3.5), "paune do kilo" (1.75)
  const hindiCompound = new RegExp(
    `\\b(sadhe|saadhe|paune)\\s+(ek|do|teen|tin|chaar|char|panch|paanch|chhe|che|saat|aath|nau|das|bees|pachees|tees|pachaas|sau)\\b(?:\\s*(${unitAlternation})\\b)?`,
    "i"
  ).exec(cleaned)
  if (hindiCompound) {
    const baseNum = HINDI_NUMBERS[hindiCompound[2].toLowerCase()]
    const delta = hindiCompound[1].toLowerCase() === "paune" ? -0.25 : 0.5
    return {
      quantity: baseNum + delta,
      unit: hindiCompound[3] ? UNIT_WORDS[hindiCompound[3].toLowerCase()] : undefined,
      matched: hindiCompound[0],
    }
  }

  // "2.5 kg", "500 g", "1 dozen", "2 packets"
  const withUnit = new RegExp(
    `(\\d+(?:\\.\\d{1,3})?)\\s*(${unitAlternation})\\b`,
    "i"
  ).exec(cleaned)
  if (withUnit) {
    return {
      quantity: Number(withUnit[1]),
      unit: UNIT_WORDS[withUnit[2].toLowerCase()],
      matched: withUnit[0],
    }
  }

  // Spoken English numbers: "two packets", "twenty five", "two hundred", "a quarter kg"
  const thousand = new RegExp(
    `\\b(one|two|three|four|five|six|seven|eight|nine|ten)\\s+thousand\\b(?:\\s*(${unitAlternation})\\b)?`,
    "i"
  ).exec(cleaned)
  if (thousand) {
    return {
      quantity: ENGLISH_NUMBERS[thousand[1].toLowerCase()] * 1000,
      unit: thousand[2] ? UNIT_WORDS[thousand[2].toLowerCase()] : undefined,
      matched: thousand[0],
    }
  }
  const hundred = new RegExp(
    `\\b(one|two|three|four|five|six|seven|eight|nine)\\s+hundred\\b(?:\\s*(${unitAlternation})\\b)?`,
    "i"
  ).exec(cleaned)
  if (hundred) {
    return {
      quantity: ENGLISH_NUMBERS[hundred[1].toLowerCase()] * 100,
      unit: hundred[2] ? UNIT_WORDS[hundred[2].toLowerCase()] : undefined,
      matched: hundred[0],
    }
  }
  const english = new RegExp(
    `\\b(${Object.keys(ENGLISH_NUMBERS).join("|")})(?:\\s+(one|two|three|four|five|six|seven|eight|nine))?\\b(?:\\s*(${unitAlternation})\\b)?`,
    "i"
  ).exec(cleaned)
  if (english) {
    const first = ENGLISH_NUMBERS[english[1].toLowerCase()]
    const second = english[2] ? ENGLISH_NUMBERS[english[2].toLowerCase()] : undefined
    const quantity =
      second !== undefined && first >= 20 && first % 10 === 0 ? first + second : first
    return {
      quantity,
      unit: english[3] ? UNIT_WORDS[english[3].toLowerCase()] : undefined,
      matched: english[0],
    }
  }

  // "a packet", "an apple" means one.
  const article = new RegExp(`\\b(?:a|an)\\s+(${unitAlternation})\\b`, "i").exec(cleaned)
  if (article) {
    return {
      quantity: 1,
      unit: UNIT_WORDS[article[1].toLowerCase()],
      matched: article[0],
    }
  }

  // Hindi number + optional unit: "do kilo", "dedh kilo", "aadha kilo"
  const hindi = new RegExp(
    `\\b(${Object.keys(HINDI_NUMBERS).join("|")})\\b(?:\\s*(${unitAlternation})\\b)?`,
    "i"
  ).exec(cleaned)
  if (hindi) {
    const word = hindi[1].toLowerCase()
    return {
      quantity: HINDI_NUMBERS[word],
      unit: hindi[2] ? UNIT_WORDS[hindi[2].toLowerCase()] : undefined,
      matched: hindi[0],
    }
  }

  // Plain number, last so it does not steal a price.
  const plain = /(\d+(?:\.\d{1,3})?)/.exec(cleaned)
  if (plain) {
    return { quantity: Number(plain[1]), unit: undefined, matched: plain[0] }
  }

  return { quantity: undefined, unit: undefined, matched: "" }
}

function extractPrice(text: string) {
  const match = PRICE_WORDS.exec(text) ?? PRICE_AFTER.exec(text)
  if (!match) return undefined
  return Math.round(Number(match[1]) * 100)
}

function extractDiscount(text: string) {
  const percent = /(-?\d+(?:\.\d+)?)\s*(?:%|percent|per\s*cent|pratishat)/i.exec(
    text
  )
  if (percent) {
    const value = Number(percent[1])
    return Number.isFinite(value) ? value : Number.NaN
  }
  const word = /(?:discounts?|chhoot|chhut|chhott|riayat)\s*(?:of|ka|ki|is|to|ko|=|:)?\s*(\d+(?:\.\d+)?)/i.exec(
    text
  )
  if (word) {
    const value = Number(word[1])
    return Number.isFinite(value) ? value : Number.NaN
  }
  return undefined
}

/**
 * Split one spoken command into independent item phrases. Segmentation only
 * succeeds when every phrase names a known product and a quantity, so a
 * half-understood sentence can never add a partial cart.
 */
function parseItemSegments(
  raw: string,
  products: Product[]
): ParsedCommand["items"] | undefined {
  if (!ADD_COMMAND.test(normalize(raw))) return undefined
  const parts = raw
    .replace(/^\s*(?:please\s+)?(?:add|dal|daal|lagao)\s+/i, "")
    .split(/\s*(?:,|;|\band\b|\baur\b|और|\bplus\b|\+)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length < 2) return undefined
  const items: NonNullable<ParsedCommand["items"]> = []
  for (const part of parts) {
    const match = findProduct(part, products)
    if (!match.product) return undefined
    const quantityInfo = extractQuantity(part)
    if (quantityInfo.quantity === undefined || !(quantityInfo.quantity > 0)) {
      return undefined
    }
    items.push({
      productId: match.product.id,
      productName: match.product.name,
      quantity: quantityInfo.quantity,
      unit: quantityInfo.unit ?? match.product.unit,
      unitPricePaise: extractPrice(part),
      discountPercent: extractDiscount(part),
    })
  }
  return items.length >= 2 ? items : undefined
}

function extractCustomer(text: string) {
  const patterns = [
    /(?:order for|new order for|cart for|new cart for|customer)\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30})$/i,
    /(?:order for|new order for|cart for|new cart for|customer)\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30}?)(?:\s+(?:add|and|karo|create|banao|ji|please)|$)/i,
    /([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30}?)\s+ke\s+liye\s+(?:order|cart|naya)/i,
    /(?:new order|naya order|nayi order|new cart|naya cart|nayi cart|empty cart|khali cart|empty order|khali order|open cart|open order)\s+(?:for\s+)?([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30})/i,
    /(?:order|cart)\s+(?:named|name|naam)\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30})$/i,
    /(?:create|creates|creating|start|starts|open|opens|make|makes|banao|bana)\s+(?:an?\s+|ek\s+)?(?:new\s+|empty\s+|khali\s+|naya\s+|nayi\s+)?(?:order|cart)\s+(?:for\s+|named\s+|naam\s+)?([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30})$/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match?.[1]) {
      return match[1]
        .replace(/\b(?:order|cart|add|karo|please|create|creates|creating|banao|bana|named|name|naam|empty|khali|start|open|make)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim()
    }
  }
  return undefined
}

/** The editable order a shopkeeper named in a command, if one clearly fits. */
function extractOrderMention(text: string, orders: Order[]) {
  return matchOrderName(text, orders)?.id
}

/**
 * The editable order a command names. Spoken names arrive with missing or
 * extra suffixes ("Rameshwar" for "Ramesh") or lost apostrophes
 * ("rameshwars"), so a token matches the whole word, the start of a customer
 * name, or a close spelling.
 */
function findOrderMatches(spoken: string, orders: Order[]) {
  const code = /\b(?:ord(?:er)?|#)\s*[-#]?\s*(\d{3,})\b/i.exec(spoken)
  if (code) {
    const digits = code[1]
    const byCode = orders.find((order) =>
      order.code.replace(/\D/g, "").endsWith(digits)
    )
    if (byCode) return [byCode]
  }
  const tokens = normalize(spoken)
    .trim()
    .split(" ")
    .filter((token) => token.length >= 3)
  if (!tokens.length) return []
  let bestScore = 0
  let winners: Order[] = []
  for (const order of orders) {
    const nameTokens = normalize(order.customerName)
      .trim()
      .split(" ")
      .filter(Boolean)
    let score = 0
    let hits = 0
    for (const token of tokens) {
      const variants =
        token.length > 4 && token.endsWith("s")
          ? [token, token.slice(0, -1)]
          : [token]
      let tokenScore = 0
      for (const word of nameTokens) {
        for (const variant of variants) {
          if (variant === word) {
            tokenScore = Math.max(tokenScore, word.length + 4)
            continue
          }
          const shortest = Math.min(word.length, variant.length)
          if (
            shortest >= 4 &&
            Math.abs(word.length - variant.length) <= 3 &&
            (word.startsWith(variant) || variant.startsWith(word))
          ) {
            tokenScore = Math.max(tokenScore, shortest)
            continue
          }
          if (
            variant.length >= 5 &&
            levenshtein(variant, word) <= (variant.length >= 7 ? 2 : 1)
          ) {
            tokenScore = Math.max(tokenScore, variant.length - 1)
          }
        }
      }
      if (tokenScore > 0) {
        score += tokenScore
        hits += 1
      }
    }
    if (hits > 0) {
      if (score > bestScore) {
        bestScore = score
        winners = [order]
      } else if (score === bestScore) {
        winners.push(order)
      }
    }
  }
  return winners
}

function matchOrderName(spoken: string, orders: Order[]) {
  return findOrderMatches(spoken, orders)[0]
}

function extractSwitchTarget(text: string, orders: Order[]) {
  const patterns = [
    /(?:switch|open|jao|le aao|dikhao)\s+(?:to\s+)?(.+?)(?:\s+(?:order|cart))?$/i,
    /(.+?)\s+(?:ka|ki)\s+(?:order|cart)\s+(?:kholo|dikhao|open)/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (!match?.[1]) continue
    const target = match[1]
      .replace(/\b(?:order|cart|kholo|dikhao|open|switch|to|please|ji)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim()
    if (!target) continue
    const matches = findOrderMatches(target, orders)
    if (matches.length > 1) return { ambiguous: matches }
    if (matches[0]) return { orderId: matches[0].id }
  }
  return {}
}

function extractPriority(text: string): Priority | undefined {
  if (/\burgent\b|\bjaldi\b|\basap\b/.test(text)) return "URGENT"
  if (/\bhigh\b|\bimportant\b|\bzaroori\b/.test(text)) return "HIGH"
  if (/\blow\b|\bkam\s+priority\b/.test(text)) return "LOW"
  if (/\bnormal\b|\bregular\b/.test(text)) return "NORMAL"
  return undefined
}

function extractDateRange(text: string): ParsedCommand["dateRange"] {
  if (/\btoday\b|\baaj\b|\babhi\b|\bnow\b/.test(text)) return "today"
  if (/\byesterday\b|\bkal\b/.test(text)) return "yesterday"
  if (/\bweek\b|\bweekly\b|\bhafte\b|\bhafta\b|\b7 days?\b/.test(text))
    return "week"
  if (/\bmonth\b|\bmonthly\b|\bmahine\b|\bmahina\b|\b30 days?\b/.test(text))
    return "month"
  return undefined
}

function productLabel(product?: Product, fallback?: string) {
  return product?.name ?? fallback ?? "item"
}

export interface ParsedProductSpec {
  name: string
  unit: Unit
  pricePaise: number
  costPaise?: number
  stock?: number
  stockUnit?: Unit
  category?: string
  hsn?: string
  barcode?: string
  minimumStock?: number
  supplier?: string
  aliases?: string[]
}

/** Parse structured or natural product creation parameters from English/Hinglish text. */
export function parseProductCreation(raw: string): ParsedProductSpec | null {
  const clean = raw.trim().replace(/[.!?।]+$/, "")
  const head = /^(?:create|add|new|naya|register)\s+(?:a\s+)?(?:new\s+)?(?:(?:inventory|catalogue|catalog)\s+)?(?:product|item)\s+(?:named|called|name|naam)?\s*(.+)$/i.exec(
    clean
  )
  if (!head?.[1]) return null
  const body = head[1].trim()
  const simple = /^(.+?)\s+(?:at|for|@)\s*(?:₹|rs\.?\s*)?(\d+(?:\.\d{1,2})?)(?:\s*(?:₹|rs\.?|rupees?|rupaye?))?\s*(?:per|\/)\s*([a-z]+)$/i.exec(
    body
  )
  if (simple) {
    const unit = UNIT_WORDS[simple[3].toLowerCase()]
    const pricePaise = Math.round(Number(simple[2]) * 100)
    if (!unit || !Number.isSafeInteger(pricePaise) || pricePaise <= 0) return null
    return {
      name: simple[1].trim(),
      unit,
      pricePaise,
    }
  }

  const nameMatch = /^([^,;]+?)(?:\s*,|\s*;|\s+(?:selling\s*price|sale\s*price|mrp|price|rate|bikri\s*daam|purchase\s*(?:price|cost)|cost\s*(?:price)?|buying\s*price|available\s*stock|opening\s*stock|stock|category|hsn|barcode|min(?:imum)?\s*stock|reorder\s*(?:level|threshold)|supplier|alias|aliases|with|at|for|@)\b|$)/i.exec(
    body
  )
  const name = nameMatch?.[1]?.trim() ?? ""
  if (!name) return null

  const num = `(?:₹|rs\\.?\\s*)?(\\d+(?:\\.\\d{1,2})?)(?:\\s*(?:₹|rs\\.?|rupees?|rupaye?))?`
  const sellingMatch =
    new RegExp(
      `\\b(?:selling\\s*price|sale\\s*price|mrp|price|rate|bikri\\s*daam)\\s*(?:of|is|:|=|at)?\\s*${num}(?:\\s*(?:per|\\/)\\s*([a-z]+))?`,
      "i"
    ).exec(body) ??
    new RegExp(
      `(?:at|for|@)\\s*${num}(?:\\s*(?:per|\\/)\\s*([a-z]+))`,
      "i"
    ).exec(body)
  if (!sellingMatch) return null
  const pricePaise = Math.round(Number(sellingMatch[1]) * 100)
  if (!Number.isSafeInteger(pricePaise) || pricePaise <= 0) return null

  const costMatch = new RegExp(
    `\\b(?:purchase\\s*(?:price|cost)|cost\\s*(?:price)?|buying\\s*price|khareed(?:\\s*daam)?)\\s*(?:of|is|:|=|at)?\\s*${num}(?:\\s*(?:per|\\/)\\s*([a-z]+))?`,
    "i"
  ).exec(body)
  const costPaise = costMatch ? Math.round(Number(costMatch[1]) * 100) : undefined

  const stockMatch = /\b(?:available\s*stock|opening\s*stock|stock|quantity|qty)\s*(?:of|is|:|=)?\s*(\d+(?:\.\d{1,3})?)\s*([a-z]+)?/i.exec(
    body
  )
  const stock = stockMatch ? Number(stockMatch[1]) : undefined
  const perUnitMatch = /(?:per|\/)\s*([a-z]+)\b/i.exec(sellingMatch[0]) ?? /(?:per|\/)\s*([a-z]+)\b/i.exec(body)
  const rawUnit = perUnitMatch?.[1] ?? stockMatch?.[2]
  const unit = rawUnit ? UNIT_WORDS[rawUnit.toLowerCase()] : "piece"
  if (!unit) return null
  const stockUnit =
    (stockMatch?.[2] && UNIT_WORDS[stockMatch[2].toLowerCase()]) || unit

  const categoryMatch = /\bcategory\s*(?:of|is|:|=)?\s*([^,;]+?)(?:\s*,|\s*;|\s+(?:selling|price|cost|purchase|stock|hsn|barcode|min|minimum|reorder|supplier|alias)|$)/i.exec(
    body
  )
  const hsnMatch = /\bhsn(?:\s*code)?\s*(?:is|:|=)?\s*([a-z0-9-]{2,20})/i.exec(body)
  const barcodeMatch = /\bbarcode\s*(?:is|:|=)?\s*(\d{8,14})/i.exec(body)
  const minMatch = /\b(?:min(?:imum)?\s*stock|reorder\s*(?:level|threshold))\s*(?:of|is|:|=)?\s*(\d+(?:\.\d{1,3})?)/i.exec(
    body
  )
  const supplierMatch = /\bsupplier\s*(?:name|is|:|=)?\s*([^,;]+?)(?:\s*,|\s*;|\s+(?:selling|price|cost|purchase|stock|category|hsn|barcode|min|minimum|reorder|alias)|$)/i.exec(
    body
  )
  const aliasMatch = /\balias(?:es)?\s*(?:is|are|:|=)?\s*([^;]+?)(?:\s+(?:selling|price|cost|purchase|stock|category|hsn|barcode|min|minimum|reorder|supplier)|$)/i.exec(
    body
  )
  const aliases = aliasMatch?.[1]
    ? aliasMatch[1]
        .split(/\s*(?:,|\/|\band\b)\s*/i)
        .map((a) => a.trim())
        .filter(Boolean)
    : undefined

  return {
    name,
    unit,
    pricePaise,
    ...(costPaise !== undefined && Number.isSafeInteger(costPaise) && costPaise >= 0
      ? { costPaise }
      : {}),
    ...(stock !== undefined && Number.isFinite(stock) && stock >= 0
      ? { stock, stockUnit }
      : {}),
    ...(categoryMatch?.[1] ? { category: categoryMatch[1].trim() } : {}),
    ...(hsnMatch?.[1] ? { hsn: hsnMatch[1].trim() } : {}),
    ...(barcodeMatch?.[1] ? { barcode: barcodeMatch[1] } : {}),
    ...(minMatch?.[1] ? { minimumStock: Number(minMatch[1]) } : {}),
    ...(supplierMatch?.[1] ? { supplier: supplierMatch[1].trim() } : {}),
    ...(aliases?.length ? { aliases } : {}),
  }
}

export function parseCommand(
  raw: string,
  context: {
    products: Product[]
    orders: Order[]
    activeOrderId: string
  }
): ParsedCommand {
  raw = stripWakePhrase(raw)
  const language = detectLanguage(raw)
  const words: Record<string, string> = {
    "एक":"ek","दो":"do","तीन":"teen","चार":"chaar","पाँच":"paanch","पांच":"paanch","छह":"chhe","सात":"saat","आठ":"aath","नौ":"nau","दस":"das","पंद्रह":"pandrah","बीस":"bees","पचास":"pachaas","सौ":"sau","आधा":"aadha","डेढ़":"dedh","ढाई":"dhai","सवा":"sawa","पौने":"paune","साढ़े":"sadhe",
    "किलो":"kg","किलोग्राम":"kg","ग्राम":"g","लीटर":"litre","मिलीलीटर":"ml","पैकेट":"packet","दर्जन":"dozen","पीस":"piece","यूनिट":"unit","इकाई":"unit",
    "आज":"aaj","कल":"kal","कितना":"kitna","कितने":"kitne","बेचा":"becha","बिक्री":"sales","हफ्ते":"hafte","महीने":"mahine",
    "स्टॉक":"stock","इन्वेंटरी":"inventory","बढ़ाओ":"increase","घटाओ":"decrease","कम":"kam",
    "डालो":"add","जोड़ो":"add","जोड़ें":"add","करो":"karo","हटाओ":"remove","बदलो":"change","वापस":"undo","रद्द":"cancel","कार्ट":"cart","खाली":"clear","दोगुना":"double","फिर":"phir","से":"se","में":"mein",
    "छूट":"discount","छुट":"discount","प्रतिशत":"percent","रोको":"hold","तैयार":"ready","पेंडिंग":"pending","अर्जेंट":"urgent",
    "ऑर्डर":"order","नया":"naya","का":"ka","की":"ki","के":"ke","लिए":"liye","बिल":"bill","बनाओ":"banao","भेजो":"send","दिखाओ":"show","खोलो":"open","रुपये":"rupees",
    "डैशबोर्ड":"dashboard","सेटिंग्स":"settings","ग्राहक":"customers","सूची":"catalogue",
    "चावल":"rice","चीनी":"sugar","दूध":"milk","दही":"curd","पनीर":"paneer","मक्खन":"butter","तेल":"oil","नमक":"salt","प्याज":"onion","आलू":"potato","टमाटर":"tomato","साबुन":"soap","बिस्कुट":"biscuit","मैगी":"maggi"
  }
  raw = raw.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966))
    .replace(/[\u0900-\u097F]+/g, token => words[token] ?? token)
    // Speech-to-text often hears "mark it" as "market" or "mark is".
    .replace(/\bmarket\s+(?:is|it)\b/gi, "mark it")
    .replace(/\bmark\s+is\b/gi, "mark it")
  const text = normalize(raw).trim()
  const entities: Record<string, string | number | boolean | undefined> = {}
  if (!text) {
    return {
      intent: "NEEDS_CLARIFICATION",
      language,
      confidence: 0,
      entities,
      message: "I couldn't understand that. Please try again.",
      suggestions: ["add 2 kg basmati rice", "aaj kitna becha?", "show pending orders"],
    }
  }

  const match = findProduct(text, context.products)
  const quantityInfo = extractQuantity(raw)
  const pricePaise = extractPrice(raw)
  const discountPercent = extractDiscount(raw)
  const combinedCart=/\b(?:new|create|open|start|make)\b.*\b(?:order|cart)\b.*?\band add\s+(.+)/i.exec(raw)
  const multiItems = parseItemSegments(combinedCart?"add "+combinedCart[1]:raw, context.products)
  const email = EMAIL_RE.exec(raw)?.[0]
  const priority = extractPriority(text)
  const dateRange = extractDateRange(text)
  const activeOrder = context.orders.find(
    (order) => order.id === context.activeOrderId
  )
  const editableOrders = context.orders.filter(
    (order) => !["FINALIZED", "CANCELLED"].includes(order.status)
  )
  const mentionedOrderId = extractOrderMention(raw, editableOrders)
  // "it/this/is order" points at the cart already on screen.
  const pronounOrder =
    /\b(?:it|this|that|isko|ise|yeh|ye|woh|usko|use|us|inko|unko|iska|iski|uska|uski)\b/.test(
      text
    )
  const orderReference = pronounOrder || /\b(?:order|cart)\b/.test(text)

  if (match.product) {
    entities.product = match.product.name
    entities.productId = match.product.id
  } else if (match.spoken) {
    entities.product = match.spoken
  }
  if (quantityInfo.quantity !== undefined) {
    entities.quantity = quantityInfo.quantity
  }
  if (quantityInfo.unit) entities.unit = quantityInfo.unit
  if (pricePaise !== undefined) entities.price = pricePaise / 100
  if (discountPercent !== undefined) entities.discount = discountPercent
  if (email) entities.email = email
  if (priority) entities.priority = priority
  if (dateRange) entities.period = dateRange

  const has = (pattern: RegExp) => pattern.test(text)
  const base = {
    language,
    entities,
    productId: match.product?.id,
    productName: match.product?.name ?? match.spoken,
    quantity: quantityInfo.quantity,
    unit: quantityInfo.unit ?? match.product?.unit,
    unitPricePaise: pricePaise,
    discountPercent,
    items: multiItems,
    customerName: extractCustomer(raw),
    priority,
    email,
    dateRange,
  } satisfies Omit<ParsedCommand, "intent" | "confidence">

  const clarify = (
    message: string,
    suggestions?: string[],
    confidence = 0.35
  ): ParsedCommand => ({
    ...base,
    intent: "NEEDS_CLARIFICATION",
    confidence,
    message,
    suggestions,
  })

  if (
    discountPercent !== undefined &&
    (!Number.isFinite(discountPercent) ||
      discountPercent < 0 ||
      discountPercent > 100)
  ) {
    return clarify("Discount must be between 0 and 100 percent.")
  }
  if (/(?:^|\s)-\s*\d/.test(raw)) return clarify("Enter a positive quantity or price.")

  const sectionForward = /^(?:show|open|go to|navigate to|list|switch to)\s+(?:me\s+)?(?:the\s+|all\s+)?([a-z ]+)\.?$/.exec(text)
  const sectionReverse = /^([a-z ]+?)\s+(?:open|show|kholo|dikhao|par jao|me jao|mein jao)\.?$/.exec(text)
  const sectionKey = sectionForward?.[1] ?? sectionReverse?.[1]
  if (sectionKey) {
    const sections = new Map<string, ParsedCommand["section"]>([
      ["inventory", "catalogue"], ["catalogue", "catalogue"], ["catalog", "catalogue"],
      ["counter", "counter"], ["billing counter", "counter"], ["cart", "counter"], ["current cart", "counter"],
      ["orders", "queue"], ["order queue", "queue"], ["queue", "queue"],
      ["invoices", "invoices"], ["bills", "invoices"], ["customers", "customers"],
      ["dashboard", "dashboard"], ["settings", "settings"], ["insights", "insights"],
    ])
    const section = sections.get(sectionKey.replace(/^(?:the|all)\s+/, "").trim())
    if (section && !has(/\b(?:outstanding|pending|overdue|due|baaki|udhaar|balances?)\b/)) {
      return { ...base, intent: "SHOW_SECTION", section, confidence: 1 }
    }
  }

  const productSpec = parseProductCreation(raw)
  if (productSpec) {
    return {
      ...base,
      intent: "CREATE_PRODUCT",
      productName: productSpec.name,
      unit: productSpec.unit,
      unitPricePaise: productSpec.pricePaise,
      costPaise: productSpec.costPaise,
      stock: productSpec.stock,
      stockUnit: productSpec.stockUnit,
      category: productSpec.category,
      hsn: productSpec.hsn,
      barcode: productSpec.barcode,
      minimumStock: productSpec.minimumStock,
      supplier: productSpec.supplier,
      aliases: productSpec.aliases,
      confidence: 0.95,
    }
  }
  if (/^(?:create|add|new|naya)\s+(?:a\s+)?(?:new\s+)?(?:(?:inventory|catalogue)\s+)?(?:product|item)\b/.test(text))
    return clarify("Include a product name, price and unit, for example: new product quinoa at 120 per kg.")
  if (
    has(/\b(?:stock|inventory|maal)\b/) &&
    has(/\b(?:add|reduce|increase|decrease|remove|change|update|set|badha|badhao|bada|ghata|ghatao|kam|jod|jodo|nikal|nikalo|hata|hatao|rakh|rakho)\b/)
  )
    return clarify("Use Assistant to adjust stock, for example: add 5 kg rice to inventory.")
  if (has(/\b(?:damaged?|expired|wasted?|wastage|spoiled|kharaab|kharab|barbaad|nuksan)\b/))
    return clarify("Use Assistant to record damaged, expired or wasted stock.")
  if (has(/\b(?:theme|shop name|owner name|my name)\b/))
    return clarify("Open Settings to change your preferences.")
  if (combinedCart && !multiItems?.length && !findProduct(combinedCart[1], context.products).product)
    return clarify("Which catalogue product should I add to the new cart?")

  const discountMention = DISCOUNT_WORD.test(text) || discountPercent !== undefined
  if (discountMention && DISCOUNT_CLEAR.test(text)) {
    if (match.candidates.length > 1) {
      return clarify(
        `Which item's discount should I remove: ${match.candidates
          .map((product) => product.name)
          .join(" or ")}?`,
        match.candidates.map((product) => `remove discount from ${product.name}`)
      )
    }
    if (!match.product) {
      return clarify(
        "Which item's discount should I remove?",
        context.products.slice(0, 3).map((product) => `remove discount from ${product.name}`)
      )
    }
    return {
      ...base,
      intent: "CLEAR_ITEM_DISCOUNT",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.94,
    }
  }

  const addCommand = ADD_COMMAND.test(text)
  const cleanedMultiRaw = raw
    .replace(/\band add\b/i, "")
    .replace(/\b(?:aur|phir)\s+(?:jod|jodo|dal|daal|dalo|lagao|add|banao|karo)\b/gi, "")
  if (addCommand && !multiItems && /(?:,|;|\band\b|\baur\b|और|\+)/i.test(cleanedMultiRaw))
    return clarify("Check each product and quantity. Nothing was added.")
  if (combinedCart&&multiItems)return {...base,intent:"CREATE_ORDER",items:multiItems,confidence:0.93}
  if (multiItems && addCommand) {
    return {
      ...base,
      items: multiItems,
      intent: multiItems.some((line) => (line.discountPercent ?? 0) > 0)
        ? "ADD_ITEM_WITH_DISCOUNT"
        : "ADD_ITEM",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.93,
    }
  }

  if (discountMention && discountPercent !== undefined && addCommand) {
    if (!match.product && !match.spoken) {
      return clarify(
        "Which product should I add with the discount?",
        context.products.slice(0, 3).map((product) => `add 1 ${product.unit} ${product.name} at 5% discount`)
      )
    }
    const inCart = activeOrder?.items.some(
      (item) =>
        (match.product && item.productId === match.product.id) ||
        (match.spoken &&
          item.name.toLowerCase() === match.spoken.toLowerCase())
    )
    if (quantityInfo.quantity === undefined && inCart) {
      return {
        ...base,
        intent: "SET_ITEM_DISCOUNT",
        orderId: activeOrder?.id,
        confidence: 0.9,
      }
    }
    if (quantityInfo.quantity === undefined) {
      return clarify(
        `How much ${productLabel(match.product, match.spoken)} should I add with ${discountPercent}% discount?`,
        [
          `add 1 ${match.product?.unit ?? "kg"} ${productLabel(match.product, match.spoken)} at ${discountPercent}% discount`,
          `add 2 ${match.product?.unit ?? "kg"} ${productLabel(match.product, match.spoken)} at ${discountPercent}% discount`,
        ],
        0.55
      )
    }
    if (!match.product && pricePaise === undefined) {
      return clarify(
        `What is the price per ${quantityInfo.unit ?? "unit"} for ${match.spoken}?`,
        [`add ${quantityInfo.quantity} ${quantityInfo.unit ?? "kg"} ${match.spoken} at 100 rupees`],
        0.5
      )
    }
    return {
      ...base,
      intent: "ADD_ITEM_WITH_DISCOUNT",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: match.fuzzy ? 0.78 : 0.93,
    }
  }

  if (discountMention && discountPercent !== undefined && !addCommand) {
    if (match.candidates.length > 1) {
      return clarify(
        `Which item should get the ${discountPercent}% discount: ${match.candidates
          .map((product) => product.name)
          .join(" or ")}?`,
        match.candidates.map((product) => `give ${discountPercent}% discount on ${product.name}`)
      )
    }
    if (!match.product) {
      return clarify(
        "Which item should get the discount?",
        context.products.slice(0, 3).map((product) => `give 5% discount on ${product.name}`)
      )
    }
    return {
      ...base,
      intent: "SET_ITEM_DISCOUNT",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.93,
    }
  }

  if (
    has(/\bpending\b/) &&
    !has(/\b(?:show|list|dikhao|batao|how many|how much|kitne|kitna|count|report)\b/) &&
    (has(/\b(?:mark|set|place|karo)\b/) || mentionedOrderId || pronounOrder)
  )
    return {
      ...base,
      intent: "MARK_PENDING",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  if (/\bresume\b/.test(text) && (has(/\b(?:order|cart)\b/) || mentionedOrderId || text.trim() === "resume"))
    return {
      ...base,
      intent: "RESUME_ORDER",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  if (match.candidates.length > 1 && /\b(?:add|change|update|remove)\b/.test(text)) {
    return clarify(
      `I heard a few matches: ${match.candidates
        .map((product) => product.name)
        .join(" or ")}. Which one did you mean?`,
      match.candidates.map((product) => `add ${quantityInfo.quantity ?? 1} ${quantityInfo.unit ?? product.unit} ${product.name}`)
    )
  }

  if (
    has(/\b(?:cancel|discard|radd|band|remove|delete|hatao|hata|mitao|khatam)\b/) &&
    has(/\b(?:order|cart)\b/) &&
    !has(/\bfrom\b.*\b(?:order|cart)\b/) &&
    !has(/\b(?:order|cart)\s+se\b/) &&
    !match.product
  ) {
    return {
      ...base,
      intent: "CANCEL_ORDER",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  }

  if (has(/\b(?:redo)\b/)) {
    return {
      ...base,
      intent: "REDO_ACTION",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  }

  if (
    has(/\b(?:clear|khaali\s+kar|khali\s+kar)\b/) &&
    has(/\b(?:order|cart)\b/) &&
    !has(/\b(?:create|creates|creating|new|naya|open|start|make|makes|banao|bana|for|named|naam)\b/)
  ) {
    return {
      ...base,
      intent: "CLEAR_CART",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  }
  if (/^(?:empty|khali)\s+(?:this\s+|the\s+|my\s+|current\s+)?(?:order|cart)(?:\s+please)?\.?$/.test(text)) {
    return {
      ...base,
      intent: "CLEAR_CART",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  }

  const renameMatch =
    /^(?:rename|change)\s+(?:this\s+|the\s+|current\s+|active\s+)?(?:cart|order|customer(?:'s)?(?:\s+name)?)\s+(?:name\s+)?to\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{0,40})\.?$/i.exec(
      raw.trim()
    )
  if (renameMatch?.[1] && !has(/\b(?:switch|open|status|priority|quantity|price)\b/)) {
    return {
      ...base,
      intent: "RENAME_CART",
      customerName: renameMatch[1].trim(),
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.92,
    }
  }

  if (has(/\b(?:undo|wapas|reverse|peeche|last action)\b/)) {
    return {
      ...base,
      intent: "UNDO_ACTION",
      orderId: mentionedOrderId,
      confidence: 0.96,
    }
  }

  if (
    has(/\b(?:send|email|mail|bhej)\b/) &&
    has(/\b(?:invoice|bill)\b/)
  ) {
    const order = mentionedOrderId
      ? context.orders.find((entry) => entry.id === mentionedOrderId)
      : activeOrder
    return {
      ...base,
      intent: "SEND_INVOICE",
      orderId: order?.id,
      confidence: 0.94,
    }
  }

  if (
    has(/\b(?:generate|create|make|banao|bana)\b/) &&
    has(/\b(?:invoice|bill)\b/)
  ) {
    return {
      ...base,
      intent: "GENERATE_INVOICE",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  }

  if (has(/\b(?:cancel|discard)\b/) && !has(/\b(?:item|product)\b/)) {
    return {
      ...base,
      intent: "CANCEL_ORDER",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.8,
    }
  }

  if (/^(?:show|list) (?:the )?(?:products|catalogue|catalog|items)$/.test(text)) return { ...base, intent: "LIST_PRODUCTS", confidence: 0.95 }
  const dates = raw.match(/\b\d{4}-\d{2}-\d{2}\b/g)
  let customRange: [string, string] | undefined
  if (dates?.length) {
    if (dates.length > 2 || dates.some(d => { const t = new Date(d); return !Number.isFinite(+t) || t.toISOString().slice(0,10) !== d }) || dates[0] > (dates[1] ?? dates[0])) return clarify("Use a valid date range from YYYY-MM-DD to YYYY-MM-DD.")
    customRange = [dates[0], dates[1] ?? dates[0]]
  }
  const queryWords =
    /\b(?:how much|how many|kitna|kitne|sales?|revenue|becha|bech|top|best sell|pending|bache|dikhao|show|batao|report)\b/
  if (queryWords.test(text) && !has(/\b(?:add|remove|delete)\b/)) {
    let queryType: ParsedCommand["queryType"] = "revenue"
    if (priority && has(/\borders?\b/)) queryType = "pending"
    else if (/\b(?:top|best sell)\b/.test(text)) queryType = "top-products"
    else if (/\b(?:pending|bache)\b/.test(text)) queryType = "pending"
    else if (/\bhow many orders\b|\border count\b|\bkitne order\b/.test(text))
      queryType = "orders"
    else if (match.product) queryType = "product"
    else {
      const category = CATEGORY_WORDS.find((word) => text.includes(word))
      if (category) {
        return {
          ...base,
          intent: "QUERY_SALES",
          customRange, queryType: "category",
          queryCategory: category,
          dateRange: dateRange ?? "month",
          confidence: 0.9,
        }
      }
    }
    return {
      ...base,
      intent: "QUERY_SALES",
      customRange, queryType,
      queryProduct: queryType === "product" ? match.product?.name : undefined,
      dateRange: dateRange ?? (queryType === "pending" ? "all" : "today"),
      confidence: 0.9,
    }
  }

  if (
    has(/\b(?:list|show|dikhao|catalogue|catalog)\b/) &&
    has(/\b(?:products?|items?|catalogue|catalog|saman)\b/)
  ) {
    return { ...base, intent: "LIST_PRODUCTS", confidence: 0.93 }
  }

  // Priority commands run before cart creation so "make Ramesh's order
  // urgent" is not read as a new empty cart. "it/this/is order" resolves to
  // the cart on screen, and a named customer is matched loosely so a misheard
  // or possessive name still targets the right order.
  const priorityQuery =
    /\b(?:show|list|dikhao|batao|which|how many|how much|kitna|kitne|count|report)\b/
  const priorityOther =
    /\b(?:task|todo|reminder|note|meeting|call|stock|inventory|product|item|sale|sales|payment|bill|invoice|price|amount|discount|tax|delivery|address)\b/
  const priorityAction =
    /\b(?:mark|set|make|flag|treat|priority|change|badal|karo|kar|rakh|rakho)\b/
  // "an order" is unspecified; only "this/that order" means the open cart.
  const priorityIndefinite = /\b(?:a|an|ek)\s+(?:new\s+)?(?:order|cart)\b/
  const priorityTarget = priority
    ? matchOrderName(text, editableOrders)
    : undefined
  if (
    priority &&
    !priorityQuery.test(text) &&
    !priorityOther.test(text) &&
    (priorityTarget ||
      orderReference ||
      priorityAction.test(text) ||
      text.split(" ").length === 1)
  ) {
    const target =
      priorityTarget ??
      (priorityIndefinite.test(text) && !pronounOrder
        ? undefined
        : orderReference ||
            priorityAction.test(text) ||
            text.split(" ").length === 1
          ? activeOrder
          : undefined)
    if (!target) {
      const label = priority === "URGENT" ? "urgent" : priority.toLowerCase()
      return clarify(
        `Which order should I mark ${label}? Say the customer's name.`,
        editableOrders
          .slice(0, 3)
          .map((order) => `mark ${order.customerName} ${label}`)
      )
    }
    return {
      ...base,
      intent: "SET_PRIORITY",
      orderId: target.id,
      confidence: 0.9,
    }
  }

  const createCart =
    (has(/\b(?:new|naya|nayi|create|creates|creating|start|starts|make|makes|banao|bana|empty|khali)\b/) ||
      has(/\bopen\s+(?:a|an|ek|new|empty|khali)?\s*(?:cart|order)\b/)) &&
    has(/\b(?:order|cart|customer)\b/)
  if (createCart) {
    const customerName = base.customerName ?? "New customer"
    const combinedAdd =
      /\b(?:and|with)\b/i.test(raw) && Boolean(match.product)
    if (!combinedAdd || !match.product) {
      // Opening an empty cart must not inherit a guessed product name from the
      // customer phrase (for example "a new cart Rahul").
      return {
        ...base,
        productId: undefined,
        productName: undefined,
        quantity: undefined,
        unit: undefined,
        customerName,
        intent: "CREATE_ORDER",
        confidence: 0.93,
      }
    }
    return {
      ...base,
      customerName,
      intent: "CREATE_ORDER",
      confidence: 0.93,
      addItem: {
        productId: match.product.id,
        productName: match.product.name,
        quantity: quantityInfo.quantity ?? 1,
        unit: quantityInfo.unit ?? match.product.unit,
        unitPricePaise: pricePaise,
        discountPercent,
      },
    }
  }

  if (has(/\b(?:switch|open|kholo|jao|le aao)\b/)) {
    const { orderId, ambiguous } = extractSwitchTarget(
      raw,
      context.orders.filter((o) => !["FINALIZED", "CANCELLED"].includes(o.status))
    )
    if (ambiguous?.length) {
      return clarify(
        `Multiple active carts match that name (${ambiguous.map((o) => o.code).join(", ")}). Say the order code.`,
        ambiguous.map((o) => `open cart ${o.code}`)
      )
    }
    if (!orderId) {
      return clarify(
        "Which customer's order should I open? Say, 'switch to Sunita'.",
        context.orders
          .filter((order) =>
            ["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)
          )
          .slice(0, 3)
          .map((order) => `switch to ${order.customerName}`)
      )
    }
    return { ...base, intent: "SWITCH_ORDER", orderId, confidence: 0.95 }
  }

  if (has(/\b(?:hold|rok|pause|side)\b/)) {
    return {
      ...base,
      intent: "HOLD_ORDER",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.92,
    }
  }

  if (has(/\b(?:ready|taiyar|packed|pack ho)\b/)) {
    return {
      ...base,
      intent: "MARK_READY",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.9,
    }
  }

  if (has(/\b(?:finalize|finalise|checkout|bill bana|pakka)\b/)) {
    return {
      ...base,
      intent: "FINALIZE_ORDER",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.92,
    }
  }

  const doublePhrase = has(/\b(?:double|twice|duguna|doguna)\b/)
  const halvePhrase =
    !quantityInfo.unit &&
    (has(/\b(?:make|cut)\s+(?:it|this|that)\s+half\b/) ||
      has(/\b(?:halve|half)\s+(?:the|it|this|that|quantity)\b/) ||
      has(/\b(?:ise|isko)\s+(?:aadha|adha)\s+kar/))
  if (doublePhrase || halvePhrase) {
    const targetOrder = mentionedOrderId
      ? context.orders.find((entry) => entry.id === mentionedOrderId)
      : activeOrder
    const targetItem =
      targetOrder?.items.find(
        (item) =>
          match.product &&
          (item.productId === match.product.id ||
            normalize(item.name).includes(normalize(match.product.name)))
      ) ?? targetOrder?.items[targetOrder.items.length - 1]
    if (!targetItem) {
      return clarify("There is no item in the cart to adjust yet.")
    }
    const scaled =
      Math.round((doublePhrase ? targetItem.quantity * 2 : targetItem.quantity / 2) * 1000) /
      1000
    return {
      ...base,
      productId: targetItem.productId,
      productName: targetItem.name,
      quantity: scaled,
      unit: targetItem.unit,
      intent: "UPDATE_ITEM",
      corrections: !match.product,
      orderId: targetOrder?.id,
      confidence: 0.93,
    }
  }

  const reduceWords = /\b(?:reduce|decrease|subtract|deduct|minus|ghatao|ghata|kam\s+kar|kam\s+karo)\b/
  if (has(/\b(?:remove|delete|hatao|hata|nikalo|nikal)\b/) || reduceWords.test(text)) {
    if (!match.product) {
      return clarify(
        "Which item should I remove from the cart?",
        context.products.slice(0, 3).map((product) => `remove ${product.name}`)
      )
    }
    if (reduceWords.test(text) && quantityInfo.quantity === undefined) {
      return clarify(
        `How much ${match.product.name} should I reduce from the cart?`,
        [`reduce ${match.product.name} by 1 ${match.product.unit}`]
      )
    }
    return {
      ...base,
      intent: "REMOVE_ITEM",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: 0.95,
    }
  }

  const correctionWords =
    /\b(?:change|update|set|make it|actually|correction|badal|theek|sahi|instead)\b/
  if (correctionWords.test(text)) {
    if (
      has(/\b(?:selling\s*price|purchase\s*price|cost\s*price|mrp|price|rate|daam|keemat|category|hsn|barcode|alias|min(?:imum)?\s*stock|reorder|supplier|rename|activate|deactivate)\b/) &&
      !has(/\b(?:cart|order|bill)\b/)
    ) {
      return clarify("Use Assistant to update catalogue product details.")
    }
    const targetOrder = mentionedOrderId
      ? context.orders.find((entry) => entry.id === mentionedOrderId)
      : activeOrder
    const targetItem = targetOrder?.items.find(
      (item) =>
        match.product &&
        (item.productId === match.product.id ||
          normalize(item.name).includes(normalize(match.product.name)))
    )
    const corrections = !match.product && !targetItem
    if (corrections && !has(/\b(?:it|this|that|actually|instead|correction|last|ise|isko|sahi)\b/))
      return clarify("Which cart item should I change?")
    if (corrections) {
      const last = targetOrder?.items[targetOrder.items.length - 1]
      if (!last) {
        return clarify("There is nothing in this order to correct yet.")
      }
      return {
        ...base,
        productId: last.productId,
        productName: last.name,
        unit: quantityInfo.unit ?? last.unit,
        intent: "CORRECT_ACTION",
        corrections: true,
        orderId: targetOrder?.id,
        confidence: 0.88,
      }
    }
    if (!match.product) {
      return clarify(
        "Which item should I update?",
        targetOrder?.items.slice(0, 3).map((item) => `change ${item.name} to 2 ${item.unit}`)
      )
    }
    return {
      ...base,
      unit: quantityInfo.unit ?? targetItem?.unit ?? match.product.unit,
      intent: quantityInfo.quantity !== undefined ? "UPDATE_ITEM" : "CORRECT_ACTION",
      corrections: Boolean(
        /\b(?:actually|instead|make it|correction|sahi)\b/.test(text)
      ),
      orderId: targetOrder?.id,
      confidence: 0.93,
    }
  }

  // "add 2 kg rice", "2 kilo chawal add karo", "add paneer"
  const addWords =
    /\b(?:add|dal|daal|lagao|chahiye|karo|kar do|de do|bech do|create product|new product|naya product)\b/
  if (addWords.test(text) || match.product || match.spoken) {
    const quantity = quantityInfo.quantity
    if (!match.product && !match.spoken) {
      return clarify(
        "Which product should I add?",
        context.products.slice(0, 4).map((product) => `add 1 ${product.unit} ${product.name}`)
      )
    }
    if (quantity === undefined) {
      return clarify(
        `How much ${productLabel(match.product, match.spoken)} would you like?`,
        [
          `add 1 ${match.product?.unit ?? "kg"} ${productLabel(match.product, match.spoken)}`,
          `add 2 ${match.product?.unit ?? "kg"} ${productLabel(match.product, match.spoken)}`,
        ],
        0.55
      )
    }
    if (!match.product && pricePaise === undefined) {
      return clarify(
        `What is the price per ${quantityInfo.unit ?? "unit"} for ${match.spoken}?`,
        [`add ${quantity} ${quantityInfo.unit ?? "kg"} ${match.spoken} at 100 rupees`],
        0.5
      )
    }
    return {
      ...base,
      intent: "ADD_ITEM",
      orderId: mentionedOrderId ?? activeOrder?.id,
      confidence: match.fuzzy ? 0.78 : 0.94,
    }
  }

  if (has(/\b(?:hello|hi|namaste|hey)\b/)) {
    return clarify(
      "Namaste! Say 'add 2 kg rice' or 'aaj kitna becha?' to begin.",
      ["add 2 kg basmati rice", "aaj kitna becha?", "show pending orders"],
      0.6
    )
  }

  return clarify(
    "I couldn't understand that command. Try 'add rice' or 'show pending orders'.",
    [
      "add 2 kg basmati rice",
      "create order for Sunita",
      "generate invoice",
      "aaj kitna becha?",
    ]
  )
}

export function describeIntent(intent: Intent) {
  return {
    VOICE_PLAN: "Voice plan",
    CREATE_ORDER: "Create order",
    OPEN_CUSTOMER_CART: "Open customer cart",
    CREATE_PRODUCT: "Create product",
    ADD_ITEM: "Add item",
    ADD_ITEM_WITH_DISCOUNT: "Add item with discount",
    SET_ITEM_DISCOUNT: "Set item discount",
    CLEAR_ITEM_DISCOUNT: "Clear item discount",
    UPDATE_ITEM: "Update item",
    REMOVE_ITEM: "Remove item",
    SWITCH_ORDER: "Switch order",
    HOLD_ORDER: "Hold order",
    MARK_PENDING: "Mark pending", RESUME_ORDER: "Resume order",
    SET_PRIORITY: "Set priority",
    GENERATE_INVOICE: "Generate invoice",
    SEND_INVOICE: "Send invoice",
    QUERY_SALES: "Sales query",
    UNDO_ACTION: "Undo",
    REDO_ACTION: "Redo",
    CLEAR_CART: "Clear cart",
    REPEAT_ORDER: "Repeat order",
    RENAME_CART: "Rename cart",
    CORRECT_ACTION: "Correct last command",
    CANCEL_ORDER: "Cancel order",
    LIST_PRODUCTS: "List products",
    SHOW_SECTION: "Show section",
    FINALIZE_ORDER: "Finalize order",
    MARK_READY: "Mark ready",
    NEEDS_CLARIFICATION: "Needs clarification",
  }[intent]
}
