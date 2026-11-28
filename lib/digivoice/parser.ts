import type {
  Intent,
  Language,
  Order,
  ParsedCommand,
  Priority,
  Product,
  Unit,
} from "@/lib/digivoice/types"

const HINDI_NUMBERS: Record<string, number> = {
  aadha: 0.5,
  adha: 0.5,
  paav: 0.25,
  dedh: 1.5,
  sawa: 1.25,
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
  pandrah: 15,
  bees: 20,
  pachees: 25,
  tees: 30,
  pachaas: 50,
  sau: 100,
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
]

const DEVANAGARI = /[\u0900-\u097F]/

const PRICE_WORDS =
  /(?:₹|rs\.?|rupees?|rupaye?|rate|price|at|@)\s*(\d+(?:\.\d{1,2})?)/i
const PRICE_AFTER =
  /(\d+(?:\.\d{1,2})?)\s*(?:₹|rs\.?|rupees?|rupaye?|per\s+unit)/i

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
  const padded = normalize(text)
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

function extractQuantity(text: string) {
  const cleaned = text.replace(/\b(?:kar|de|bhej) do\b/gi, " ")
    .replace(EMAIL_RE, " ")
    .replace(PRICE_WORDS, " ")
    .replace(PRICE_AFTER, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)/gi, " ")
  const unitAlternation = Object.keys(UNIT_WORDS)
    .sort((a, b) => b.length - a.length)
    .join("|")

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

  // Hindi number + optional unit: "do kilo", "dedh kilo", "aadha kilo"
  const hindi = new RegExp(
    `\\b(aadha|adha|paav|dedh|sawa|ek|do|teen|tin|chaar|char|panch|paanch|chhe|che|saat|aath|nau|das|gyarah|barah|pandrah|bees|pachees|tees|pachaas|sau)\\b(?:\\s*(${unitAlternation})\\b)?`,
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
  const match = /(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)/i.exec(text)
  if (!match) return undefined
  return Math.min(100, Math.max(0, Number(match[1])))
}

function extractCustomer(text: string) {
  const patterns = [
    /(?:order for|new order for|customer)\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30})$/i,
    /(?:order for|new order for|customer)\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30}?)(?:\s+(?:add|karo|create|banao|ji|please)|$)/i,
    /([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30}?)\s+ke\s+liye\s+(?:order|naya)/i,
    /(?:new order|naya order|nayi order)\s+([a-z\u0900-\u097F][a-z\u0900-\u097F .]{1,30})/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match?.[1]) {
      return match[1]
        .replace(/\b(?:order|add|karo|please|create|banao|ji)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim()
    }
  }
  return undefined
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
    const padded = normalize(target)
    let best: { order: Order; score: number } | null = null
    for (const order of orders) {
      const name = normalize(order.customerName)
      const tokens = padded.trim().split(" ")
      let score = 0
      if (name.includes(padded) && padded.trim().length > 2) {
        score = padded.trim().length
      } else {
        for (const token of tokens) {
          if (token.length >= 3 && name.includes(token)) score += token.length
        }
      }
      if (score > 0 && (!best || score > best.score)) best = { order, score }
    }
    if (best) return best.order.id
  }
  return undefined
}

function extractPriority(text: string): Priority | undefined {
  if (/\burgent\b|\bjaldi\b|\basap\b/.test(text)) return "URGENT"
  if (/\bhigh\b|\bimportant\b|\bzaroori\b/.test(text)) return "HIGH"
  if (/\blow\b|\bkam\b/.test(text)) return "LOW"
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

export function parseCommand(
  raw: string,
  context: {
    products: Product[]
    orders: Order[]
    activeOrderId: string
  }
): ParsedCommand {
  const language = detectLanguage(raw)
  const words: Record<string, string> = {
    "एक":"ek","दो":"do","तीन":"teen","चार":"chaar","पाँच":"paanch","पांच":"paanch","आधा":"aadha","डेढ़":"dedh",
    "किलो":"kg","किलोग्राम":"kg","ग्राम":"g","लीटर":"litre","पैकेट":"packet","दर्जन":"dozen","पीस":"piece",
    "आज":"aaj","कल":"kal","कितना":"kitna","कितने":"kitne","बेचा":"becha","बिक्री":"sales","हफ्ते":"hafte","महीने":"mahine",
    "डालो":"add","जोड़ो":"add","जोड़ें":"add","करो":"karo","हटाओ":"remove","बदलो":"change","वापस":"undo","रद्द":"cancel",
    "ऑर्डर":"order","नया":"naya","के":"ke","लिए":"liye","बिल":"bill","बनाओ":"banao","भेजो":"send","दिखाओ":"show","रुपये":"rupees"
  }
  raw = raw.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966))
    .replace(/[\u0900-\u097F]+/g, token => words[token] ?? token)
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
  const email = EMAIL_RE.exec(raw)?.[0]
  const priority = extractPriority(text)
  const dateRange = extractDateRange(text)
  const activeOrder = context.orders.find(
    (order) => order.id === context.activeOrderId
  )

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

  if (/(?:^|\s)-\s*\d/.test(raw)) return clarify("Enter a positive quantity or price.")
  if (/\b(?:mark|set|place)\b.*\bpending\b/.test(text)) return { ...base, intent: "MARK_PENDING", confidence: 0.95 }
  if (/\bresume\b/.test(text)) return { ...base, intent: "RESUME_ORDER", confidence: 0.95 }
  if (match.candidates.length > 1 && /\b(?:add|change|update|remove)\b/.test(text)) {
    return clarify(
      `I heard a few matches: ${match.candidates
        .map((product) => product.name)
        .join(" or ")}. Which one did you mean?`,
      match.candidates.map((product) => `add ${quantityInfo.quantity ?? 1} ${quantityInfo.unit ?? product.unit} ${product.name}`)
    )
  }

  if (has(/\b(?:cancel|discard|radd|band)\b.*\b(?:order|cart)\b/)) {
    return { ...base, intent: "CANCEL_ORDER", confidence: 0.95 }
  }

  if (has(/\b(?:undo|wapas|reverse|peeche|last action)\b/)) {
    return { ...base, intent: "UNDO_ACTION", confidence: 0.96 }
  }

  if (
    has(/\b(?:send|email|mail|bhej)\b/) &&
    has(/\b(?:invoice|bill)\b/)
  ) {
    const order = activeOrder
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
      orderId: activeOrder?.id,
      confidence: 0.95,
    }
  }

  if (has(/\b(?:cancel|discard)\b/) && !has(/\b(?:item|product)\b/)) {
    return { ...base, intent: "CANCEL_ORDER", orderId: activeOrder?.id, confidence: 0.8 }
  }

  if (/^(?:show|list) (?:the )?(?:products|catalogue|catalog|items)$/.test(text)) return { ...base, intent: "LIST_PRODUCTS", confidence: 0.95 }
  const newProduct = /^(?:create|add|new|naya)\s+(?:catalogue\s+)?product\s+(.+?)\s+(?:at|for|@)\s*(?:₹|rs\.?\s*)?(\d+(?:\.\d{1,2})?)(?:\s*(?:rupees?|rs))?(?:\s*(?:per|\/)\s*([a-z]+))?$/i.exec(raw.trim())
  if (newProduct) {
    const unit = newProduct[3] ? UNIT_WORDS[newProduct[3].toLowerCase()] : undefined
    if (!unit) return clarify("Include a price and unit, for example: new product quinoa at 120 per kg.")
    return { ...base, intent: "CREATE_PRODUCT", productName: newProduct[1].trim(), unit, unitPricePaise: Math.round(Number(newProduct[2]) * 100), confidence: 0.95 }
  }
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
    if (/\b(?:top|best sell)\b/.test(text)) queryType = "top-products"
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

  if (
    has(/\b(?:new|naya|nayi|create|start)\b/) &&
    has(/\b(?:order|customer)\b/)
  ) {
    const customerName = base.customerName ?? "New customer"
    return {
      ...base,
      customerName,
      intent: "CREATE_ORDER",
      confidence: 0.93,
    }
  }

  if (has(/\b(?:switch|open|kholo|jao|le aao)\b/)) {
    const orderId = extractSwitchTarget(raw, context.orders.filter(o => !["FINALIZED","CANCELLED"].includes(o.status)))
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
      orderId: activeOrder?.id,
      confidence: 0.92,
    }
  }

  if (has(/\b(?:ready|taiyar|packed|pack ho)\b/)) {
    return {
      ...base,
      intent: "MARK_READY",
      orderId: activeOrder?.id,
      confidence: 0.9,
    }
  }

  if (has(/\b(?:finalize|finalise|checkout|bill bana|pakka)\b/)) {
    return {
      ...base,
      intent: "FINALIZE_ORDER",
      orderId: activeOrder?.id,
      confidence: 0.92,
    }
  }

  if (
    priority &&
    (has(/\b(?:priority|mark|set|make|urgent|order)\b/) || text.split(" ").length <= 3)
  ) {
    const name = text.replace(/\b(?:mark|set|make|order|priority|urgent|normal|low|high|as|to|the|this)\b/g, " ").replace(/\s+/g, " ").trim()
    const targets = context.orders.filter(o => !["FINALIZED","CANCELLED"].includes(o.status) && normalize(o.customerName).includes(normalize(name)))
    const target = name ? targets.length === 1 ? targets[0] : undefined : activeOrder
    if (!target) return clarify("Which active customer should have that priority?")
    return {
      ...base,
      intent: "SET_PRIORITY",
      orderId: target?.id,
      confidence: 0.9,
    }
  }

  if (has(/\b(?:remove|delete|hatao|hata|nikalo|nikal)\b/)) {
    if (!match.product) {
      return clarify(
        "Which item should I remove from the cart?",
        context.products.slice(0, 3).map((product) => `remove ${product.name}`)
      )
    }
    return { ...base, intent: "REMOVE_ITEM", confidence: 0.95 }
  }

  const correctionWords =
    /\b(?:change|update|set|make it|actually|correction|badal|theek|sahi|instead)\b/
  if (correctionWords.test(text)) {
    const targetItem = activeOrder?.items.find(
      (item) =>
        match.product &&
        (item.productId === match.product.id ||
          normalize(item.name).includes(normalize(match.product.name)))
    )
    const corrections = !match.product && !targetItem
    if (corrections) {
      const last = activeOrder?.items[activeOrder.items.length - 1]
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
        confidence: 0.88,
      }
    }
    if (!match.product) {
      return clarify(
        "Which item should I update?",
        activeOrder?.items.slice(0, 3).map((item) => `change ${item.name} to 2 ${item.unit}`)
      )
    }
    return {
      ...base,
      intent: quantityInfo.quantity !== undefined ? "UPDATE_ITEM" : "CORRECT_ACTION",
      corrections: Boolean(
        /\b(?:actually|instead|make it|correction|sahi)\b/.test(text)
      ),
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
      orderId: activeOrder?.id,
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
    CREATE_ORDER: "Create order",
    CREATE_PRODUCT: "Create product",
    ADD_ITEM: "Add item",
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
    CORRECT_ACTION: "Correct last command",
    CANCEL_ORDER: "Cancel order",
    LIST_PRODUCTS: "List products",
    FINALIZE_ORDER: "Finalize order",
    MARK_READY: "Mark ready",
    NEEDS_CLARIFICATION: "Needs clarification",
  }[intent]
}
