import {available} from "../digivoice/transactions"
import {
  areUnitsCompatible,
  convertQuantity,
  customerKey,
  formatINR,
  formatQty,
  qtyLabel,
} from "@/lib/digivoice/billing"
import {
  buildCustomerProfiles,
  findCustomerProfiles,
} from "@/lib/digivoice/customer-360"
import {
  extractQuantity,
  findProduct,
  parseCommand,
  parseProductCreation,
} from "@/lib/digivoice/parser"
import type {
  AppState,
  DiscountPendingAction,
  Invoice,
  PaymentMethod,
  Priority,
  Product,
  ShopClosing,
  Unit,
} from "@/lib/digivoice/types"
import { currentButlerContext, type ButlerContext } from "./butler-context"
import {
  recognizeButler,
  type ButlerRequest,
  type ButlerIntent,
} from "./butler-knowledge"
import {
  butlerIssue,
  butlerLanguage,
  localize,
  type ButlerIssue,
  type Localized,
} from "./butler-responses"
import { orderProfit, shopReports } from "./butler-reports"
import { normalizeText, resolveProduct } from "./resolve"
import { dateKeyInIst } from "./periods"
import { stripWakePhrase } from "./wake"
import type { ToolProposal } from "./types"

type Action =
  | { type: "command"; command: string; repeatable?: boolean }
  | { type: "newCart"; name: string; email?: string; phone?: string }
  | { type: "switchCart" | "clearCart" | "cancelCart" | "undo" | "redo" | "holdCart" | "resumeCart" | "pendingCart" | "readyCart"; id: string }
  | { type: "setPriority"; id: string; priority: Priority }
  | { type: "updateOrderCustomer"; id: string; patch: { customerName?: string; customerEmail?: string; customerPhone?: string } }
  | { type: "waste"; productId: string; quantity: number; reason: string; unit?: Unit; batchCode?: string }
  | { type: "batch"; productId: string; code: string; made: string; expiry: string; quantity: number; costPaise: number }
  | { type: "shopTheme"; theme: "dark" | "light" | "system" }
  | { type: "shopOwner"; ownerName: string }
  | { type: "newCustomer"; name: string }
  | { type: "quantity"; orderId: string; itemId: string; quantity: number }
  | { type: "repeatOrder"; id: string }
  | { type: "discount"; discount: DiscountPendingAction }
  | { type: "patchProduct"; id: string; patch: Partial<Product> }
  | { type: "view"; view: "dashboard" | "counter" | "queue" | "catalogue" | "invoices" | "customers" | "insights" | "settings" }
  | { type: "invoiceFile"; invoice: Invoice; print?: boolean }
  | { type: "sendBill"; invoice: Invoice; recipient: string }
  | { type: "paymentDraft"; recipient: string; subject: string; body: string }
  | { type: "close"; closing: ShopClosing }
  | { type: "export"; name: string; data: unknown }
  | { type: "expense"; description: string; amountPaise: number }

export interface ButlerTurn {
  context: ButlerContext
  request: ButlerRequest
  message: string
  entries?: string[]
  action?: Action
  proposal?: ToolProposal
  confirmation?: string
  tone?: "error" | "info" | "success"
}

const nameRef =
  /^(?:he|she|him|her|them|that customer|this customer|unko|usko|उन्हें)$/i
const itemRef = /^(?:it|this item|this product|that item|that product|ise|इसे)$/i
const active = (status: string) => !["FINALIZED", "CANCELLED"].includes(status)
const rupees = (raw: string | undefined) =>
  Number((raw ?? "").replaceAll(",", ""))
const amountPaise = (raw: string | undefined) => Math.round(rupees(raw) * 100)
const sortInvoices = (invoices: Invoice[]) =>
  [...invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
const methods: Record<string, PaymentMethod> = {
  cash: "cash",
  upi: "upi",
  online: "upi",
  gpay: "upi",
  phonepe: "upi",
  paytm: "upi",
  card: "card",
  other: "other",
  नकद: "cash",
  यूपीआई: "upi",
  कार्ड: "card",
}

function normalizeSectionName(
  raw: string | undefined
): "dashboard" | "counter" | "queue" | "catalogue" | "invoices" | "customers" | "insights" | "settings" {
  switch (raw?.trim().toLowerCase()) {
    case "catalog":
    case "catalogue":
    case "inventory":
      return "catalogue"
    case "bills":
    case "invoices":
      return "invoices"
    case "customers":
      return "customers"
    case "settings":
      return "settings"
    case "queue":
      return "queue"
    case "counter":
      return "counter"
    case "insights":
      return "insights"
    default:
      return "dashboard"
  }
}

function spokenQuantity(text: string) {
  const words: Record<string, string> = {
    किलो: "kg",
    किलोग्राम: "kg",
    ग्राम: "g",
    लीटर: "litre",
    मिलीलीटर: "ml",
    पैकेट: "packet",
    पीस: "piece",
    डिब्बे: "box",
    एक: "one",
    दो: "two",
    तीन: "three",
    चार: "four",
    पाँच: "five",
    पांच: "five",
    आधा: "aadha",
  }
  return extractQuantity(
    text.replace(/[\u0900-\u097F]+/g, (token) => words[token] ?? token)
  )
}

function unavailable(intent: ButlerRequest["intent"]): Localized | undefined {
  switch (intent) {
    case "cancelBill":
    case "cancelledBills":
      return [
        "Issued invoices are locked, sir. Unbilled orders can be cancelled from the cart.",
        "Jaari invoices lock hain, sir. Bina bill wala order cart se cancel kar sakte hain.",
        "जारी बिल लॉक हैं, सर। बिना बिल वाला ऑर्डर कार्ट से रद्द कर सकते हैं।",
      ]
    case "overdue":
      return [
        "The ledger records balances and has no payment due dates. I can show the outstanding customers, sir.",
        "Ledger mein udhaar darj hai, due date nahi. Sir, main baaki payment wale customers dikha sakta hoon.",
        "बही में बकाया दर्ज है, भुगतान की अंतिम तारीख नहीं। बकाया वाले ग्राहक दिखा सकता हूँ, सर।",
      ]
    default:
      return undefined
  }
}

export function planButlerTurn(
  rawText: string,
  state: AppState,
  previous?: ButlerContext,
  now = Date.now()
): ButlerTurn | null {
  const text = stripWakePhrase(rawText)
  if (!text) return null
  const remembered = currentButlerContext(previous, now)
  const context: ButlerContext = {
    ...remembered,
    at: now,
    language: butlerLanguage(text, remembered.language),
    pending: undefined,
  }
  const language = context.language
  let request = recognizeButler(text)
  if (!request && remembered.pending) {
    const pending = remembered.pending
    const clean = text.trim().replace(/[.!?।]+$/, "")
    const lowerClean = clean.toLowerCase()
    const methodToken =
      methods[lowerClean] ??
      Object.entries(methods).find(([k]) => new RegExp(`\\b${k}\\b`, "i").test(lowerClean))?.[1]
    const amountMatch = /₹?([\d,]+(?:\.\d{1,2})?)/.exec(clean)?.[1]
    if (["payment", "settle"].includes(pending.intent) && (methodToken || amountMatch)) {
      request = {
        ...pending,
        entities: {
          ...pending.entities,
          ...(methodToken && { method: methodToken }),
          ...(amountMatch && { amount: amountMatch }),
        },
      }
    } else if (["changePrice", "changeCost"].includes(pending.intent) && amountMatch) {
      request = {
        ...pending,
        entities: { ...pending.entities, amount: amountMatch },
      }
    } else if (pending.intent === "barcode" && /^\d{8,14}$/.test(clean)) {
      request = {
        ...pending,
        entities: { ...pending.entities, barcode: clean },
      }
    } else if (
      pending.intent === "addProduct" &&
      (/^₹?\d+(?:\.\d{1,2})?\s+(?:per|each|prati)\s+\w+$/i.test(clean) ||
        /\b(?:selling\s*price|price|at)\b/i.test(clean))
    ) {
      request = {
        ...pending,
        entities: { ...pending.entities, productTerms: clean },
      }
    } else if (pending.intent === "customerPhone" && /^[+\d][\d\s-]{7,18}$/.test(clean)) {
      request = {
        ...pending,
        entities: { ...pending.entities, phone: clean },
      }
    } else if (
      pending.intent === "customerEmail" &&
      /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)
    ) {
      request = {
        ...pending,
        entities: { ...pending.entities, email: clean },
      }
    }
  }
  if (
    !request &&
    /^(?:show (?:it|that|the report) again|wahi report dikhao|वही रिपोर्ट दिखाओ)[.!?।]?$/i.test(
      text.trim()
    )
  ) {
    request = remembered.report ?? {
      category: "assistant",
      intent: "help",
      entities: { expired: "true" },
    }
  }
  if (!request) return null
  const intent: ButlerIntent = request.intent
  const { entities } = request
  const output = (
    message: Localized,
    rest: Partial<ButlerTurn> = {}
  ): ButlerTurn => ({
    request,
    context,
    message: localize(language, message),
    ...rest,
  })
  const issue = (key: ButlerIssue, entries?: string[]): ButlerTurn => ({
    request,
    context,
    message: butlerIssue(language, key),
    entries,
    tone: "info",
  })
  const clarify = (message: Localized) => {
    context.pending = request
    return output(message, { tone: "info" })
  }
  const action = (operation: Action, success: Localized, confirm?: Localized) =>
    output(success, {
      action: operation,
      confirmation: confirm && localize(language, confirm),
    })
  const tool = (
    name: ToolProposal["name"],
    args: ToolProposal["arguments"],
    message: Localized
  ) =>
    output(message, {
      proposal: { id: globalThis.crypto.randomUUID(), name, arguments: args },
    })
  if (entities.expired) return issue("expired")

  const blocked = unavailable(intent)
  if (blocked) return output(blocked, { tone: "info" })
  const report = shopReports(request, state, now)
  if (report !== undefined) {
    context.report = request
    return report
      ? output(report.text, { entries: report.entries })
      : issue("noRecords")
  }

  const orders = state.orders.filter((order) => active(order.status))
  const cart = orders.find((order) => order.id === state.activeOrderId)
  if (cart?.id !== context.cartId) {
    if (context.cartId) context.customerKey = undefined
    context.cartId = cart?.id
    context.cartProductId = undefined
    context.lastAdd = undefined
  }
  const profiles = () =>
    buildCustomerProfiles(
      state.invoices,
      state.payments,
      state.orders,
      state.customers
    )
  const requestedCustomer = entities.customer ?? ""
  const opening =
    intent === "openCart" || intent === "newCart" || intent === "selectCustomer"
  const matches =
    requestedCustomer && !nameRef.test(requestedCustomer) ? profiles() : []
  const exact = matches.filter(
    (profile) =>
      normalizeText(profile.name) === normalizeText(requestedCustomer)
  )
  const customerMatches = requestedCustomer
    ? nameRef.test(requestedCustomer)
      ? profiles().filter((profile) => {
          if (remembered.cartId && remembered.cartId !== cart?.id) return false
          return profile.key === context.customerKey
        })
      : exact.length
        ? exact
        : opening
          ? matches.filter((profile) => {
              const wanted = normalizeText(requestedCustomer)
              const name = normalizeText(profile.name)
              return (
                name.startsWith(wanted + " ") ||
                (wanted.length >= 4 &&
                  name.length === wanted.length + 1 &&
                  name.startsWith(wanted)) ||
                (Boolean(profile.phone) && profile.phone === requestedCustomer)
              )
            })
          : findCustomerProfiles(matches, requestedCustomer)
    : []
  const customer = customerMatches[0]
  const customerIssue = () =>
    customerMatches.length > 1
      ? issue(
          "customerAmbiguous",
          customerMatches.map((p) =>
            [p.name, p.phone, p.email].filter(Boolean).join(" · ")
          )
        )
      : issue(
          requestedCustomer && nameRef.test(requestedCustomer)
            ? "expired"
            : "customerMissing"
        )
  const requestedProduct = entities.product
  const productLookup =
    requestedProduct && !itemRef.test(requestedProduct)
      ? resolveProduct(
          {
            ...state,
            products: state.products.filter((product) => product.active),
          },
          requestedProduct
        )
      : undefined
  const product = productLookup?.ok
    ? productLookup.value
    : requestedProduct && !itemRef.test(requestedProduct)
      ? undefined
      : state.products.find(
          (entry) => entry.id === remembered.productId && entry.active
        )
  const productIssue = () =>
    productLookup && !productLookup.ok && productLookup.code === "ambiguous"
      ? issue("productAmbiguous", productLookup.candidates)
      : issue(
          !requestedProduct || itemRef.test(requestedProduct)
            ? "expired"
            : "productMissing"
        )
  const rememberProduct = () => {
    context.productId = product?.id
  }
  const rememberCustomer = () => {
    context.customerKey = customer?.key
  }
  const latest = sortInvoices(state.invoices)[0]
  const invoiceInContext = state.invoices.find(
    (invoice) => invoice.id === remembered.invoiceId
  )
  const cartReady =
    cart && ["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(cart.status)
  const cartText = (order: NonNullable<typeof cart>) =>
    output(
      [
        `${order.customerName}'s cart has ${order.items.length} lines and totals ${formatINR(order.totalPaise)}.`,
        `${order.customerName} ke cart mein ${order.items.length} lines hain, kul ${formatINR(order.totalPaise)}.`,
        `${order.customerName} के कार्ट में ${order.items.length} पंक्तियाँ हैं, कुल ${formatINR(order.totalPaise)}।`,
      ],
      {
        entries: order.items.map(
          (item) => `${item.name} · ${qtyLabel(item.quantity, item.unit)}`
        ),
      }
    )
  const opened = (name: string): Localized => [
    `${name}'s cart is ready. What would you like to add?`,
    `${name} ka cart taiyaar hai, sir. Kya jodein?`,
    `${name} का कार्ट तैयार है, सर। क्या जोड़ें?`,
  ]
  const invoiceText = (invoice: Invoice) => {
    context.invoiceId = invoice.id
    context.customerKey = customerKey(
      invoice.customerName,
      invoice.customerPhone
    )
    return output(
      [
        `Invoice ${invoice.number} for ${invoice.customerName} totals ${formatINR(invoice.totalPaise)}.`,
        `${invoice.customerName} ka invoice ${invoice.number} kul ${formatINR(invoice.totalPaise)} ka hai.`,
        `${invoice.customerName} का बिल ${invoice.number} कुल ${formatINR(invoice.totalPaise)} का है।`,
      ],
      {
        entries: invoice.items.map(
          (item) => `${item.name} · ${qtyLabel(item.quantity, item.unit)}`
        ),
      }
    )
  }
  const runCartCommand = (
    command: string,
    repeatable = false,
    targetOrder = cart
  ): ButlerTurn => {
    if (!targetOrder || !["DRAFT", "ON_HOLD"].includes(targetOrder.status))
      return issue("noCart")
    const parsed = parseCommand(command, {
      products: state.products,
      orders: [targetOrder],
      activeOrderId: targetOrder.id,
    })
    if (parsed.intent === "NEEDS_CLARIFICATION") {
      if (/between 0 and 100/i.test(parsed.message ?? ""))
        return issue("discount")
      const candidates = findProduct(
        entities.items ?? entities.product ?? command,
        state.products
      ).candidates
      if (candidates.length > 1)
        return issue(
          "productAmbiguous",
          candidates.map((p) => p.name)
        )
      if (parsed.productName && !parsed.productId)
        return issue("productMissing")
      return issue("missing")
    }
    if (
      ![
        "ADD_ITEM",
        "ADD_ITEM_WITH_DISCOUNT",
        "SET_ITEM_DISCOUNT",
        "CLEAR_ITEM_DISCOUNT",
      ].includes(parsed.intent)
    )
      return issue("missing")
    const productId = parsed.items?.at(-1)?.productId ?? parsed.productId
    const productLabel = state.products.find(
      (entry) => entry.id === productId
    )?.name
    const verifiedItems = parsed.items
      ?.map((item) =>
        `${formatQty(item.quantity ?? 0)} ${item.unit ?? ""} ${item.productName ?? ""}`.trim()
      )
      .join(", ")
    const label =
      verifiedItems ||
      (parsed.quantity != null && productLabel
        ? `${formatQty(parsed.quantity)} ${parsed.unit ?? ""} ${productLabel}`
        : productLabel)
    const discount = parsed.discountPercent
    const existingLine =
      parsed.intent === "ADD_ITEM" && productId && !parsed.items
        ? targetOrder.items.find(
            (entry) =>
              entry.productId === productId &&
              areUnitsCompatible(parsed.unit ?? entry.unit, entry.unit)
          )
        : undefined
    const mergedTotal =
      existingLine && parsed.quantity !== undefined
        ? Math.round(
            (existingLine.quantity +
              (convertQuantity(
                parsed.quantity,
                parsed.unit ?? existingLine.unit,
                existingLine.unit
              ) ?? 0)) *
              1000
          ) / 1000
        : undefined
    const mergedNote =
      mergedTotal !== undefined && existingLine
        ? ` (now ${qtyLabel(mergedTotal, existingLine.unit)})`
        : ""
    const response: Localized =
      parsed.intent === "SET_ITEM_DISCOUNT"
        ? [
            `I've set the discount on ${productLabel} to ${discount}%.`,
            `${productLabel} par ${discount}% chhoot laga di hai.`,
            `${productLabel} पर ${discount}% छूट लगा दी है।`,
          ]
        : parsed.intent === "CLEAR_ITEM_DISCOUNT"
          ? [
              `I've removed the item discount from ${productLabel}, sir.`,
              `${productLabel} ki item chhoot hata di hai, sir.`,
              `${productLabel} की छूट हटा दी है, सर।`,
            ]
          : discount
            ? [
                `${label ?? "The requested items"} added at ${discount}% off, sir.`,
                `${label ?? "Items"} ${discount}% chhoot par jod diye, sir.`,
                `${label ?? "सामान"} ${discount}% छूट पर जोड़ दिया है, सर।`,
              ]
            : [
                `${label ?? "The requested items"} added to ${targetOrder.customerName}'s cart${mergedNote}, sir.`,
                `${label ?? "Items"} ${targetOrder.customerName} ke cart mein jod diye${mergedNote}, sir.`,
                `${targetOrder.customerName} के कार्ट में ${label ?? "सामान"} जोड़ दिए${mergedNote}, सर।`,
              ]
    context.cartId = targetOrder.id
    context.cartProductId = productId
    context.productId = productId
    return action({ type: "command", command, repeatable }, response)
  }

  switch (intent) {
    case "greet":
      return output([
        "Good morning, sir. How may I assist you today?",
        "Namaste, sir. Aaj kis kaam mein madad karoon?",
        "नमस्ते, सर। आज किस काम में मदद करूँ?",
      ])
    case "help":
      return output([
        "I can manage carts, prepare bills, record payments and stock changes, and report on sales and dues, sir.",
        "Sir, main cart sambhal sakta hoon, bill taiyaar kar sakta hoon, payment aur stock darj kar sakta hoon, aur sale aur udhaar bata sakta hoon.",
        "सर, मैं कार्ट संभाल सकता हूँ, बिल तैयार कर सकता हूँ, भुगतान और स्टॉक दर्ज कर सकता हूँ और बिक्री व बकाया बता सकता हूँ।",
      ])
    case "openCart":
    case "newCart":
    case "selectCustomer":
    case "namedCart": {
      context.customerKey = undefined
      if (
        customerMatches.length > 1 ||
        (nameRef.test(requestedCustomer) && !customer)
      )
        return customerIssue()
      rememberCustomer()
      context.invoiceId = undefined
      context.lastAdd = undefined
      context.cartProductId = undefined
      const matching = orders.filter((order) =>
        entities.order
          ? normalizeText(order.code) === normalizeText(entities.order)
          : customer
            ? customer.openOrders.some((entry) => entry.id === order.id)
            : normalizeText(order.customerName) ===
              normalizeText(requestedCustomer)
      )
      if (matching.length > 1)
        return output(
          [
            "Which cart do you mean, sir? Use its order code.",
            "Sir, kaunsa cart chahiye? Order code batayein.",
            "सर, कौन-सा कार्ट चाहिए? ऑर्डर कोड बताइए।",
          ],
          { entries: matching.map((order) => order.code) }
        )
      if (intent === "namedCart")
        return matching[0] ? cartText(matching[0]) : issue("noCart")
      if (matching[0]) {
        context.customerKey =
          customer?.key ??
          customerKey(matching[0].customerName, matching[0].customerPhone)
        context.cartId = matching[0].id
        return action(
          { type: "switchCart", id: matching[0].id },
          opened(matching[0].customerName)
        )
      }
      if (entities.order) return issue("noCart")
      if (!requestedCustomer && intent === "newCart") {
        const walkInName = `Walk-in ${state.orders.length + 1}`
        return action({ type: "newCart", name: walkInName }, opened(walkInName))
      }
      if (
        !customer &&
        requestedCustomer &&
        (intent === "newCart" || /^(?:create|make) (?:a )?cart (?:for|named)\b/i.test(text))
      ) {
        return action({ type: "newCart", name: requestedCustomer }, opened(requestedCustomer))
      }
      if (!customer) return customerIssue()
      const name = customer.name
      return action(
        {
          type: "newCart",
          name,
          email: customer?.email,
          phone: customer?.phone,
        },
        opened(name)
      )
    }
    case "renameCart": {
      if (!cart || !active(cart.status)) return issue("noCart")
      const nextName = requestedCustomer.trim()
      if (!nextName) return issue("missing")
      return action(
        {
          type: "updateOrderCustomer",
          id: cart.id,
          patch: { customerName: nextName },
        },
        [
          `Renamed this cart to ${nextName}.`,
          `Cart ka naam ${nextName} kar diya.`,
          `कार्ट का नाम ${nextName} कर दिया है।`,
        ]
      )
    }
    case "customerPhone": {
      if (!cart || !active(cart.status)) return issue("noCart")
      if (!entities.phone)
        return clarify([
          `What phone number should I save for ${cart.customerName}?`,
          `${cart.customerName} ka phone number kya darj karoon?`,
          `${cart.customerName} का फ़ोन नंबर क्या दर्ज करूँ?`,
        ])
      return action(
        {
          type: "updateOrderCustomer",
          id: cart.id,
          patch: { customerPhone: entities.phone.trim() },
        },
        [
          `Saved phone number ${entities.phone.trim()} for ${cart.customerName}.`,
          `${cart.customerName} ka phone number ${entities.phone.trim()} save ho gaya.`,
          `${cart.customerName} का फ़ोन नंबर ${entities.phone.trim()} सहेजा गया।`,
        ]
      )
    }
    case "customerEmail": {
      if (!cart || !active(cart.status)) return issue("noCart")
      if (!entities.email)
        return clarify([
          `What email address should I save for ${cart.customerName}?`,
          `${cart.customerName} ka email address kya darj karoon?`,
          `${cart.customerName} का ईमेल क्या दर्ज करूँ?`,
        ])
      return action(
        {
          type: "updateOrderCustomer",
          id: cart.id,
          patch: { customerEmail: entities.email.trim() },
        },
        [
          `Saved email ${entities.email.trim()} for ${cart.customerName}.`,
          `${cart.customerName} ka email ${entities.email.trim()} save ho gaya.`,
          `${cart.customerName} का ईमेल ${entities.email.trim()} सहेजा गया।`,
        ]
      )
    }
    case "listCarts": {
      if (!orders.length)
        return output(
          [
            "There are no active carts open right now.",
            "Abhi koi active cart khula nahi hai.",
            "अभी कोई सक्रिय कार्ट खुला नहीं है।",
          ],
          { tone: "info" }
        )
      return output(
        [
          `${orders.length} active cart${orders.length === 1 ? "" : "s"} open.`,
          `${orders.length} active cart khule hain.`,
          `${orders.length} सक्रिय कार्ट खुले हैं।`,
        ],
        {
          entries: orders.map(
            (o) =>
              `${o.code} · ${o.customerName} · ${o.items.length} item${o.items.length === 1 ? "" : "s"} · ${formatINR(o.totalPaise)} · ${o.status.toLowerCase()}`
          ),
        }
      )
    }
    case "holdCart":
    case "resumeCart":
    case "pendingCart":
    case "urgentCart":
    case "readyCart": {
      const target = requestedCustomer
        ? orders.find(
            (o) =>
              normalizeText(o.customerName) === normalizeText(requestedCustomer) ||
              (customer?.openOrders.some((entry) => entry.id === o.id) ?? false)
          )
        : cart
      if (!target) return requestedCustomer ? issue("noCart") : issue("noCart")
      if (intent === "urgentCart") {
        return action(
          { type: "setPriority", id: target.id, priority: "URGENT" },
          [
            `Marked ${target.customerName}'s order as urgent.`,
            `${target.customerName} ka order urgent mark ho gaya.`,
            `${target.customerName} का ऑर्डर अर्जेंट चिह्नित हो गया।`,
          ]
        )
      }
      if (intent === "readyCart" && !target.items.length) {
        return output(
          [
            "Add at least one item before marking this cart ready.",
            "Ready mark karne se pehle kam se kam ek item jodiye.",
            "तैयार करने से पहले कम से कम एक सामान जोड़िए।",
          ],
          { tone: "info" }
        )
      }
      const actionType =
        intent === "holdCart"
          ? "holdCart"
          : intent === "resumeCart"
            ? "resumeCart"
            : intent === "pendingCart"
              ? "pendingCart"
              : "readyCart"
      const stateLabel =
        intent === "holdCart"
          ? "on hold"
          : intent === "resumeCart"
            ? "active again"
            : intent === "pendingCart"
              ? "pending"
              : "ready for billing"
      return action(
        { type: actionType, id: target.id },
        [
          `${target.customerName}'s cart is now ${stateLabel}.`,
          `${target.customerName} ka cart ab ${stateLabel} hai.`,
          `${target.customerName} का कार्ट अब ${stateLabel} है।`,
        ]
      )
    }
    case "newCustomer":
      if (customerMatches.length && exact.length)
        return output(
          [
            "That name is already in your customer list, sir.",
            "Yeh naam customer list mein pehle se hai, sir.",
            "यह नाम ग्राहक सूची में पहले से है, सर।",
          ],
          { tone: "info" }
        )
      return action({ type: "newCustomer", name: requestedCustomer }, [
        `${requestedCustomer} has been added to your customer list.`,
        `${requestedCustomer} customer list mein jud gaye.`,
        `${requestedCustomer} का नाम ग्राहक सूची में जुड़ गया है।`,
      ])
    case "repeatOrder": {
      if (!requestedCustomer) {
        const lastInvoice =
          sortInvoices(state.invoices).find(
            (inv) => !cart || inv.customerName === cart.customerName
          ) ?? latest
        if (!lastInvoice) return issue("noRecords")
        return action(
          { type: "repeatOrder", id: lastInvoice.id },
          opened(lastInvoice.customerName)
        )
      }
      if (customerMatches.length !== 1) return customerIssue()
      rememberCustomer()
      const purchase = customer.purchases[0]
      return purchase
        ? action({ type: "repeatOrder", id: purchase.invoiceId }, opened(customer.name))
        : issue("noRecords")
    }
    case "customerDetails":
    case "lastOrder":
    case "history":
    case "customerFavorites":
    case "customerOrderCount":
    case "customerDue": {
      if (customerMatches.length !== 1) return customerIssue()
      rememberCustomer()
      const purchase = customer.purchases[0]
      switch (intent) {
        case "customerDetails":
          return output(
            [
              `${customer.name} has ${customer.invoiceCount} invoices on record.`,
              `${customer.name} ke ${customer.invoiceCount} invoices darj hain.`,
              `${customer.name} के ${customer.invoiceCount} बिल दर्ज हैं।`,
            ],
            {
              entries: [customer.phone, customer.email].filter(
                (entry): entry is string => Boolean(entry)
              ),
            }
          )
        case "customerDue": {
          const amount = formatINR(Math.max(0, customer.outstandingPaise))
          return output([
            `${customer.name}'s outstanding balance is ${amount}, sir.`,
            `${customer.name} ka ${amount} udhaar baaki hai, sir.`,
            `${customer.name} का ${amount} उधार बाकी है, सर।`,
          ])
        }
        case "customerOrderCount":
          return output([
            `${customer.name} has ${customer.invoiceCount} billed orders and ${customer.openOrders.length} open carts.`,
            `${customer.name} ke ${customer.invoiceCount} billed orders aur ${customer.openOrders.length} khule carts hain.`,
            `${customer.name} के ${customer.invoiceCount} बिल वाले ऑर्डर और ${customer.openOrders.length} खुले कार्ट हैं।`,
          ])
        case "customerFavorites": {
          const ranked = [...customer.products].sort(
            (a, b) => b.orders - a.orders
          )
          if (!ranked[0]) return issue("noRecords")
          return output(
            [
              `${customer.name} buys ${ranked[0].name} most often, on ${ranked[0].orders} invoices.`,
              `${customer.name} ke sabse zyada, ${ranked[0].orders} bills mein ${ranked[0].name} tha.`,
              `${customer.name} के सबसे ज़्यादा, ${ranked[0].orders} बिलों में ${ranked[0].name} था।`,
            ],
            { entries: ranked.map((item) => `${item.name} · ${item.orders}`) }
          )
        }
        case "history":
          return purchase
            ? output(
                [
                  `I found ${customer.invoiceCount} purchases for ${customer.name}, sir.`,
                  `${customer.name} ki ${customer.invoiceCount} khareed darj hain.`,
                  `${customer.name} की ${customer.invoiceCount} खरीद दर्ज हैं।`,
                ],
                {
                  entries: customer.purchases.map(
                    (row) =>
                      `${row.number} · ${dateKeyInIst(row.createdAt)} · ${formatINR(row.totalPaise)} · ${row.outstandingPaise > 0 ? formatINR(row.outstandingPaise) + " due" : "Paid"}`
                  ),
                }
              )
            : issue("noRecords")
        default: {
          const invoice = state.invoices.find(
            (row) => row.id === purchase?.invoiceId
          )
          return invoice ? invoiceText(invoice) : issue("noInvoice")
        }
      }
    }
    case "add":
    case "addDiscounted": {
      const items = entities.items
      const quantity = spokenQuantity(items)
      if (
        intent === "add" &&
        !/[\d०-९]/u.test(items) &&
        quantity.quantity === undefined &&
        !findProduct(items, state.products).product
      )
        return null
      if (
        intent === "addDiscounted" &&
        (rupees(entities.percent) < 0 || rupees(entities.percent) > 100)
      )
        return issue("discount")
      if (/^\s*-/.test(items) || quantity.quantity === 0)
        return issue("quantity")
      const targetOrder = requestedCustomer
        ? orders.find(
            (o) =>
              normalizeText(o.customerName) === normalizeText(requestedCustomer) ||
              (customer?.openOrders.some((entry) => entry.id === o.id) ?? false)
          )
        : cartReady
          ? cart
          : undefined
      if (requestedCustomer && !targetOrder) return issue("noCart")
      const commandText = requestedCustomer && targetOrder
        ? `add ${items} to ${targetOrder.customerName} cart`
        : `add ${items}${intent === "addDiscounted" ? ` at ${rupees(entities.percent)}% discount` : ""}`
      return runCartCommand(commandText, true, targetOrder)
    }
    case "repeatItems": {
      if (!cartReady || remembered.lastAdd?.cartId !== cart.id)
        return issue("expired")
      const parsed = parseCommand(remembered.lastAdd.command, {
        products: state.products,
        orders: [cart],
        activeOrderId: cart.id,
      })
      const lines = (parsed.items ?? [parsed]).flatMap((line) =>
        line.productId && line.unit && line.quantity
          ? [
              {
                productId: line.productId,
                unit: line.unit,
                quantity: line.quantity,
                unitPricePaise: line.unitPricePaise,
                discountPercent: line.discountPercent ?? 0,
              },
            ]
          : []
      )
      if (lines.length !== (parsed.items?.length ?? 1))
        return issue("productMissing")
      return action(
        {
          type: "discount",
          discount: {
            kind: "ADD_ITEMS",
            orderId: cart.id,
            items: lines,
            mergeExisting: true,
          },
        },
        [
          "I've added the same quantities again, sir.",
          "Wahi quantities phir se jod di hain, sir.",
          "वही मात्राएँ फिर से जोड़ दी हैं, सर।",
        ],
        lines.some((line) => line.discountPercent > 20)
          ? [
              "Add the same quantities again with their discounts?",
              "Wahi quantities unke discounts ke saath phir se jod doon?",
              "वही मात्राएँ उनकी छूट के साथ फिर से जोड़ दूँ?",
            ]
          : undefined
      )
    }
    case "billDiscount":
    case "customerDiscount":
    case "flatDiscount": {
      if (!cartReady || !cart.items.length) return issue("noCart")
      if (
        intent === "customerDiscount" &&
        customerMatches.length === 0 &&
        findProduct(requestedCustomer, state.products).product
      ) {
        return runCartCommand(text)
      }
      if (
        intent === "customerDiscount" &&
        (customerMatches.length !== 1 ||
          !customer.openOrders.some((order) => order.id === cart.id))
      ) {
        return customerMatches.length !== 1
          ? customerIssue()
          : output(
              [
                "Please open that customer's cart before setting their bill discount.",
                "Bill discount se pehle us customer ka cart kholiye.",
                "बिल पर छूट से पहले उस ग्राहक का कार्ट खोलिए।",
              ],
              { tone: "info" }
            )
      }
      const percent = rupees(entities.percent)
      const amount = amountPaise(entities.amount)
      if (intent === "flatDiscount") {
        if (requestedProduct && !product) return productIssue()
        const lines = cart.items.filter(
          (item) =>
            item.productId &&
            item.productId ===
              (requestedProduct ? product?.id : context.cartProductId)
        )
        const item =
          lines.length === 1
            ? lines[0]
            : !requestedProduct && cart.items.length === 1
              ? cart.items[0]
              : undefined
        if (!item)
          return output(
            [
              "Which cart item should receive the fixed discount? Name it after ‘off on’.",
              "Sir, kis item par rakam ki chhoot chahiye? Naam batayein.",
              "सर, किस सामान पर रुपये की छूट चाहिए? नाम बताइए।",
            ],
            { tone: "info" }
          )
        if (
          !Number.isSafeInteger(amount) ||
          amount <= 0 ||
          amount > item.lineTotalPaise
        )
          return output(
            [
              "The discount must be within the item total, sir.",
              "Sir, chhoot item ki rakam se zyada nahi ho sakti.",
              "सर, छूट सामान की कुल रकम के भीतर होनी चाहिए।",
            ],
            { tone: "error" }
          )
        const value = formatINR(amount)
        return action(
          {
            type: "discount",
            discount: {
              kind: "SET_FIXED",
              orderId: cart.id,
              itemId: item.id,
              fixedDiscountPaise: amount,
            },
          },
          [
            `I've applied ${value} off ${item.name}.`,
            `${item.name} par ${value} chhoot lag gayi.`,
            `${item.name} पर ${value} की छूट लग गई है।`,
          ],
          [
            `Set the item discount on ${item.name} to ${value}?`,
            `${item.name} par ${value} ki item chhoot laga doon?`,
            `${item.name} पर ${value} की छूट लगा दूँ?`,
          ]
        )
      }
      if (!Number.isFinite(percent) || percent < 0 || percent > 100)
        return issue("discount")
      const rate = Math.round(percent * 100) / 100
      return action(
        {
          type: "discount",
          discount: {
            kind: "SET_BILL",
            orderId: cart.id,
            discountPercent: rate,
          },
        },
        [
          `${cart.customerName}'s cart now has a ${rate}% bill discount.`,
          `${cart.customerName} ke cart par ${rate}% bill discount lag gaya.`,
          `${cart.customerName} के कार्ट पर ${rate}% बिल छूट लग गई है।`,
        ],
        [
          `Set a ${rate}% bill discount on the current lines after item discounts?`,
          `Item discounts ke baad, in lines par ${rate}% bill discount laga doon?`,
          `सामान की छूट के बाद मौजूदा पंक्तियों पर ${rate}% बिल छूट लगा दूँ?`,
        ]
      )
    }
    case "lineDiscount":
    case "clearDiscount":
      if (!product) return productIssue()
      if (
        intent === "lineDiscount" &&
        (rupees(entities.percent) < 0 || rupees(entities.percent) > 100)
      )
        return issue("discount")
      return runCartCommand(
        intent === "lineDiscount"
          ? `give ${rupees(entities.percent)}% discount on ${product.name}`
          : `remove discount from ${product.name}`
      )
    case "multiplyQuantity": {
      if (!cartReady) return issue("noCart")
      const isDouble = /\b(?:double|twice|duguna|doguna)\b/i.test(text)
      const requestedQuery = requestedProduct ?? entities.items ?? ""
      const prodLookup =
        requestedQuery && !itemRef.test(requestedQuery)
          ? findProduct(requestedQuery, state.products)
          : undefined
      if (prodLookup && prodLookup.candidates.length > 1)
        return issue(
          "productAmbiguous",
          prodLookup.candidates.map((p) => p.name)
        )
      const targetId = prodLookup?.product?.id ?? context.cartProductId ?? cart.items.at(-1)?.productId
      const targetItem =
        cart.items.find((entry) => entry.productId === targetId) ??
        cart.items.at(-1)
      if (!targetItem) return issue("productMissing")
      const next = Math.round(targetItem.quantity * (isDouble ? 2 : 0.5) * 1000) / 1000
      if (!(next > 0)) return issue("quantity")
      context.cartProductId = targetItem.productId
      context.productId = targetItem.productId
      return action(
        { type: "quantity", orderId: cart.id, itemId: targetItem.id, quantity: next },
        [
          `Updated ${targetItem.name} to ${qtyLabel(next, targetItem.unit)}.`,
          `${targetItem.name} ab ${qtyLabel(next, targetItem.unit)} hai.`,
          `${targetItem.name} अब ${qtyLabel(next, targetItem.unit)} है।`,
        ]
      )
    }
    case "remove":
    case "changeQuantity":
    case "followQuantity": {
      const targetCart = requestedCustomer
        ? orders.find(
            (o) =>
              normalizeText(o.customerName) === normalizeText(requestedCustomer) ||
              (customer?.openOrders.some((entry) => entry.id === o.id) ?? false)
          )
        : cartReady
          ? cart
          : undefined
      if (!targetCart || !["DRAFT", "ON_HOLD"].includes(targetCart.status))
        return issue("noCart")
      const rawQty = entities.quantity ?? entities.items ?? ""
      const isRelativeHalf =
        intent === "followQuantity" &&
        /^(?:make it|actually make it|ise|इसे)\s+(?:half|aadha|adha|आधा)\b/i.test(text.trim())
      const quantity = spokenQuantity(rawQty)
      const rawLookup =
        intent === "remove" ? entities.items ?? requestedProduct ?? "" : ""
      const itemMatch =
        intent === "remove"
          ? findProduct(rawLookup, state.products)
          : undefined
      if (itemMatch && itemMatch.candidates.length > 1)
        return issue(
          "productAmbiguous",
          itemMatch.candidates.map((p) => p.name)
        )
      const productId =
        intent === "remove"
          ? (itemMatch?.product?.id ?? product?.id)
          : intent === "followQuantity"
            ? (context.cartProductId ?? targetCart.items.at(-1)?.productId)
            : product?.id
      const items = targetCart.items.filter(
        (entry) =>
          entry.productId === productId ||
          (intent === "remove" &&
            rawLookup &&
            normalizeText(entry.name) === normalizeText(rawLookup))
      )
      if (items.length > 1)
        return issue(
          "productAmbiguous",
          items.map(
            (item) => `${item.name} · ${qtyLabel(item.quantity, item.unit)}`
          )
        )
      const item = items[0]
      if (!item)
        return intent === "followQuantity"
          ? issue("expired")
          : intent !== "remove" && !product
            ? productIssue()
            : issue("productMissing")
      if (isRelativeHalf) {
        const next = Math.round((item.quantity / 2) * 1000) / 1000
        context.cartId = targetCart.id
        context.cartProductId = item.productId
        context.productId = item.productId
        return action(
          { type: "quantity", orderId: targetCart.id, itemId: item.id, quantity: next },
          [
            `Updated ${item.name} to ${qtyLabel(next, item.unit)}.`,
            `${item.name} ab ${qtyLabel(next, item.unit)} hai.`,
            `${item.name} अब ${qtyLabel(next, item.unit)} है।`,
          ]
        )
      }
      if (
        quantity.quantity !== undefined &&
        (quantity.quantity <= 0 || /(^|\s)-\s*\d/.test(rawQty))
      )
        return issue("quantity")
      if (intent !== "remove" && quantity.quantity === undefined)
        return issue("quantity")
      const unit = quantity.unit ?? item.unit
      if (!areUnitsCompatible(unit, item.unit)) return issue("quantity")
      const converted =
        quantity.quantity !== undefined
          ? convertQuantity(quantity.quantity, unit, item.unit)
          : item.quantity
      if (converted === undefined) return issue("quantity")
      if (intent === "remove" && converted > item.quantity)
        return issue("quantity")
      const next =
        intent === "remove"
          ? Math.max(0, Math.round((item.quantity - converted) * 1000) / 1000)
          : converted
      context.cartId = targetCart.id
      context.cartProductId = item.productId
      context.productId = item.productId
      return action(
        { type: "quantity", orderId: targetCart.id, itemId: item.id, quantity: next },
        next
          ? [
              `${qtyLabel(next, item.unit)} of ${item.name} remain in the cart.`,
              `Cart mein ${item.name} ab ${qtyLabel(next, item.unit)} hai.`,
              `कार्ट में ${item.name} अब ${qtyLabel(next, item.unit)} है।`,
            ]
          : [
              `${item.name} has been removed, sir.`,
              `${item.name} cart se hata diya, sir.`,
              `${item.name} कार्ट से हटा दिया है, सर।`,
            ]
      )
    }
    case "showCart":
    case "cartCount":
    case "cartTotal":
    case "discountedTotal":
    case "orderProfit":
      if (!cartReady) return issue("noCart")
      if (intent === "orderProfit") return output(orderProfit(cart))
      if (intent === "cartTotal" || intent === "discountedTotal") {
        const total = formatINR(cart.totalPaise)
        return output([
          `The cart total after discounts and tax is ${total}, sir.`,
          `Discount aur tax ke baad cart total ${total} hai, sir.`,
          `छूट और कर के बाद कार्ट का कुल ${total} है, सर।`,
        ])
      }
      return cartText(cart)
    case "cancelCart": {
      const target =
        requestedCustomer || entities.order
          ? (() => {
              if (customerMatches.length > 1) return customerIssue()
              const matching = orders.filter((order) =>
                entities.order
                  ? normalizeText(order.code) === normalizeText(entities.order)
                  : customer
                    ? customer.openOrders.some((entry) => entry.id === order.id)
                    : normalizeText(order.customerName) ===
                      normalizeText(requestedCustomer)
              )
              if (matching.length > 1)
                return output(
                  [
                    "Which cart do you mean, sir? Use its order code.",
                    "Sir, kaunsa cart chahiye? Order code batayein.",
                    "सर, कौन-सा कार्ट चाहिए? ऑर्डर कोड बताइए।",
                  ],
                  { entries: matching.map((order) => order.code) }
                )
              if (!matching[0]) {
                const invoiced = entities.order
                  ? state.orders.find(
                      (order) =>
                        normalizeText(order.code) ===
                          normalizeText(entities.order) &&
                        (Boolean(order.invoiceId) ||
                          state.invoices.some(
                            (entry) => entry.orderId === order.id
                          ))
                    )
                  : undefined
                if (invoiced)
                  return output(
                    [
                      "Cannot cancel an order that already has an invoice.",
                      "Jis order ka bill ban chuka hai use cancel nahi kar sakte.",
                      "जिस ऑर्डर का बिल बन चुका है उसे रद्द नहीं किया जा सकता।",
                    ],
                    { tone: "info" }
                  )
                const label = entities.order ?? requestedCustomer
                return output(
                  [
                    `I couldn't find an open cart for ${label}, sir.`,
                    `${label} ka koi khula cart nahi mila, sir.`,
                    `${label} का कोई खुला कार्ट नहीं मिला, सर।`,
                  ],
                  { tone: "info" }
                )
              }
              return matching[0]
            })()
          : (cart ?? issue("noCart"))
      if ("request" in target) return target
      if (
        target.invoiceId ||
        state.invoices.some((entry) => entry.orderId === target.id)
      ) {
        return output(
          [
            "Cannot cancel an order that already has an invoice.",
            "Jis order ka bill ban chuka hai use cancel nahi kar sakte.",
            "जिस ऑर्डर का बिल बन चुका है उसे रद्द नहीं किया जा सकता।",
          ],
          { tone: "info" }
        )
      }
      return action(
        { type: "cancelCart", id: target.id },
        [
          `${target.customerName}'s cart was removed.`,
          `${target.customerName} ka cart hata diya gaya.`,
          `${target.customerName} का कार्ट हटा दिया गया है।`,
        ],
        [
          `Remove ${target.customerName}'s cart?`,
          `${target.customerName} ka cart hata doon?`,
          `${target.customerName} का कार्ट हटा दूँ?`,
        ]
      )
    }
    case "undo":
    case "redo":
    case "clearCart":
      if (!cartReady) return issue("noCart")
      if (intent === "undo") {
        if (!cart.history.length)
          return output(
            [
              "There is nothing to undo in this cart.",
              "Is cart mein undo karne ko kuch nahi hai.",
              "इस कार्ट में वापस करने के लिए कुछ नहीं है।",
            ],
            { tone: "info" }
          )
        context.lastAdd = undefined
        context.cartProductId = undefined
        return action({ type: "undo", id: cart.id }, [
          "I've undone the last cart change, sir.",
          "Cart ka pichhla badlav wapas kar diya, sir.",
          "कार्ट का पिछला बदलाव वापस कर दिया, सर।",
        ])
      }
      if (intent === "redo") {
        if (!cart.redoHistory?.length)
          return output(
            [
              "There is nothing to redo in this cart.",
              "Is cart mein redo karne ko kuch nahi hai.",
              "इस कार्ट में फिर से करने के लिए कुछ नहीं है।",
            ],
            { tone: "info" }
          )
        return action({ type: "redo", id: cart.id }, [
          "I've redone the cart change, sir.",
          "Cart ka badlav phir se kar diya, sir.",
          "कार्ट का बदलाव फिर से कर दिया, सर।",
        ])
      }
      context.lastAdd = undefined
      context.cartProductId = undefined
      if (!["DRAFT", "ON_HOLD"].includes(cart.status))
        return output(
          [
            "This cart is locked and cannot be cleared.",
            "Yeh cart lock hai, ise khaali nahi kar sakte.",
            "यह कार्ट लॉक है, इसे खाली नहीं किया जा सकता।",
          ],
          { tone: "info" }
        )
      return action(
        { type: "clearCart", id: cart.id },
        [
          "The cart is empty now, sir.",
          "Cart ab khaali hai, sir.",
          "कार्ट अब खाली है, सर।",
        ],
        [
          `Clear all items from ${cart.customerName}'s cart?`,
          `${cart.customerName} ka cart khaali kar doon?`,
          `${cart.customerName} का कार्ट खाली कर दूँ?`,
        ]
      )
    case "paymentReminder": {
      if (customerMatches.length !== 1) return customerIssue()
      rememberCustomer()
      if (customer.outstandingPaise <= 0) return issue("noRecords")
      const recipient = customer.email
      if (!recipient)
        return output(
          [
            "Add the customer's email before preparing a reminder, sir.",
            "Reminder ke liye pehle customer ka email jodiye, sir.",
            "अनुस्मारक तैयार करने से पहले ग्राहक का ईमेल जोड़िए, सर।",
          ],
          { tone: "info" }
        )
      const balance = formatINR(customer.outstandingPaise)
      return action(
        {
          type: "paymentDraft",
          recipient,
          subject: `Balance reminder from ${state.shop.name}`,
          body: `Hello ${customer.name},

Our records show an outstanding balance of ${balance}. Please contact ${state.shop.name} if you have already paid or would like to review the balance.

Thank you,
${state.shop.name}`,
        },
        [
          "The payment reminder is open as a Gmail draft, sir.",
          "Payment reminder Gmail draft mein khul gaya, sir.",
          "भुगतान अनुस्मारक जीमेल ड्राफ़्ट में खुल गया है, सर।",
        ],
        [
          `Open a ${balance} payment reminder for ${recipient}?`,
          `${recipient} ke liye ${balance} ka reminder draft khol doon?`,
          `${recipient} के लिए ${balance} का अनुस्मारक ड्राफ़्ट खोल दूँ?`,
        ]
      )
    }
    case "payment":
    case "settle": {
      if (customerMatches.length !== 1) return customerIssue()
      rememberCustomer()
      const method = methods[entities.method?.toLowerCase()]
      const amount =
        intent === "settle"
          ? customer.outstandingPaise
          : amountPaise(entities.amount)
      if (intent === "payment" && !entities.amount) {
        return clarify([
          `How much did ${customer.name} pay, sir?`,
          `${customer.name} ne kitni payment di, sir?`,
          `${customer.name} ने कितनी रकम दी, सर?`,
        ])
      }
      if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        amount > customer.outstandingPaise
      ) {
        const due = formatINR(Math.max(0, customer.outstandingPaise))
        return output(
          [
            `The balance for ${customer.name} is ${due}. Please check the payment amount.`,
            `${customer.name} ka ${due} baaki hai. Payment ki rakam dekhiye.`,
            `${customer.name} का ${due} बाकी है। भुगतान की रकम देखिए।`,
          ],
          { tone: "error" }
        )
      }
      if (!method)
        return clarify([
          "Which payment method did they use, sir? Cash, UPI or card?",
          "Sir, payment cash, UPI ya card se aayi?",
          "सर, भुगतान नकद, यूपीआई या कार्ड से हुआ?",
        ])
      return tool(
        "record_customer_payment",
        {
          customer: customer.name,
          phone: customer.phone,
          method,
          amount_rupees: amount / 100,
        },
        [
          `May I record ${formatINR(amount)} from ${customer.name} by ${method}?`,
          `${customer.name} ka ${formatINR(amount)} ${method} payment darj kar doon?`,
          `${customer.name} का ${formatINR(amount)} का ${method} भुगतान दर्ज कर दूँ?`,
        ]
      )
    }
    case "generateBill": {
      let order = entities.order
        ? state.orders.find(
            (entry) =>
              normalizeText(entry.code) === normalizeText(entities.order)
          )
        : cart
      if (requestedCustomer) {
        if (customerMatches.length !== 1) return customerIssue()
        const candidates = orders.filter((entry) =>
          customer.openOrders.some(
            (customerOrder) => customerOrder.id === entry.id
          )
        )
        if (candidates.length > 1)
          return output(
            [
              "Which cart should I bill, sir? Give me the order code.",
              "Sir, kis cart ka bill banaoon? Order code batayein.",
              "सर, किस कार्ट का बिल बनाऊँ? ऑर्डर कोड बताइए।",
            ],
            { entries: candidates.map((entry) => entry.code) }
          )
        order = candidates[0]
      }
      if (!order) return issue("noCart")
      const existing = state.invoices.find(
        (invoice) => invoice.orderId === order.id
      )
      if (existing) return invoiceText(existing)
      if (!order.items.length)
        return output(
          [
            "This cart is empty. Add an item before billing, sir.",
            "Cart khaali hai. Bill se pehle item jodiye, sir.",
            "कार्ट खाली है। बिल बनाने से पहले सामान जोड़िए, सर।",
          ],
          { tone: "info" }
        )
      if (order.status !== "READY")
        return output(
          [
            "Mark the cart ready before generating its invoice, sir.",
            "Invoice banane se pehle cart ko ready mark kijiye.",
            "बिल बनाने से पहले कार्ट को तैयार चिह्नित कीजिए।",
          ],
          { tone: "info" }
        )
      return tool("generate_bill", { order: order.code }, [
        `Shall I issue the ${formatINR(order.totalPaise)} invoice for ${order.customerName}?`,
        `${order.customerName} ka ${formatINR(order.totalPaise)} ka bill jaari kar doon?`,
        `${order.customerName} का ${formatINR(order.totalPaise)} का बिल जारी कर दूँ?`,
      ])
    }
    case "findInvoice": {
      const query = entities.invoice.toUpperCase()
      const matches = state.invoices.filter(
        (invoice) =>
          invoice.number.toUpperCase() === query ||
          invoice.number.toUpperCase().endsWith("-" + query)
      )
      if (matches.length > 1)
        return output(
          [
            "More than one invoice matches. Please give the full number.",
            "Ek se zyada invoices mile. Poora number batayein.",
            "एक से ज़्यादा बिल मिले। पूरा नंबर बताइए।",
          ],
          { entries: matches.map((invoice) => invoice.number) }
        )
      return matches[0] ? invoiceText(matches[0]) : issue("noInvoice")
    }
    case "lastBill":
      return latest ? invoiceText(latest) : issue("noInvoice")
    case "finalBill": {
      const invoice =
        invoiceInContext ??
        state.invoices.find((entry) => entry.orderId === state.activeOrderId)
      return invoice ? invoiceText(invoice) : issue("noInvoice")
    }
    case "printBill":
    case "duplicateBill": {
      const invoice =
        invoiceInContext ??
        state.invoices.find((entry) => entry.orderId === state.activeOrderId)
      if (!invoice) return issue("noInvoice")
      const print = intent === "printBill"
      return action(
        { type: "invoiceFile", invoice, print },
        print
          ? [
              `I've opened invoice ${invoice.number} for printing, sir.`,
              `Invoice ${invoice.number} print ke liye khol diya, sir.`,
              `बिल ${invoice.number} प्रिंट के लिए खोल दिया है, सर।`,
            ]
          : [
              `I prepared a PDF copy of invoice ${invoice.number}.`,
              `Invoice ${invoice.number} ki PDF copy taiyaar hai.`,
              `बिल ${invoice.number} की पीडीएफ़ प्रति तैयार है।`,
            ],
        print
          ? [
              `Open invoice ${invoice.number} for printing?`,
              `Invoice ${invoice.number} print ke liye khol doon?`,
              `बिल ${invoice.number} प्रिंट के लिए खोल दूँ?`,
            ]
          : undefined
      )
    }
    case "sendBill": {
      if (customerMatches.length !== 1) return customerIssue()
      rememberCustomer()
      const invoice = state.invoices.find(
        (row) => row.id === customer.purchases[0]?.invoiceId
      )
      if (!invoice) return issue("noInvoice")
      const recipient = invoice.customerEmail ?? customer.email
      if (!recipient)
        return output(
          [
            `I need an email address for ${customer.name}. Add one in the customer or invoice details.`,
            `${customer.name} ka email chahiye. Customer ya invoice details mein jodiye.`,
            `${customer.name} का ईमेल चाहिए। ग्राहक या बिल की जानकारी में जोड़िए।`,
          ],
          { tone: "info" }
        )
      return action(
        { type: "sendBill", invoice, recipient },
        [
          `The draft for invoice ${invoice.number} is open in Gmail. Review it and send when ready, sir.`,
          `Invoice ${invoice.number} ka draft Gmail mein khul gaya. Dekhkar bhej dijiye, sir.`,
          `बिल ${invoice.number} का ड्राफ़्ट जीमेल में खुल गया है। देखकर भेज दीजिए, सर।`,
        ],
        [
          `Open the Gmail draft for ${recipient}?`,
          `${recipient} ke liye Gmail draft khol doon?`,
          `${recipient} के लिए जीमेल ड्राफ़्ट खोल दूँ?`,
        ]
      )
    }
    case "stockAdd":
    case "stockRemove":
    case "stockSet": {
      const lookupText = intent === "stockSet" ? (requestedProduct ?? "") : entities.items
      const match = findProduct(
        lookupText,
        state.products.filter((product) => product.active)
      )
      if (match.candidates.length > 1)
        return issue(
          "productAmbiguous",
          match.candidates.map((p) => p.name)
        )
      if (!match.product) return issue("productMissing")
      const qtySource = intent === "stockSet" ? (entities.quantity ?? "") : entities.items
      const { quantity, unit } = spokenQuantity(qtySource)
      const { product: stockProduct } = match
      if (
        quantity === undefined ||
        (intent === "stockSet" ? quantity < 0 : quantity <= 0) ||
        /^\s*-/.test(qtySource) ||
        (unit && !areUnitsCompatible(unit, stockProduct.stockUnit))
      )
        return issue("quantity")
      const normalized = convertQuantity(
        quantity,
        unit ?? stockProduct.stockUnit,
        stockProduct.stockUnit
      )
      if (normalized === undefined) return issue("quantity")
      if (intent === "stockRemove" && normalized > stockProduct.stock)
        return issue("insufficientStock")
      context.productId = stockProduct.id
      const label = qtyLabel(normalized, stockProduct.stockUnit)
      const mode =
        intent === "stockAdd" ? "add" : intent === "stockRemove" ? "remove" : "set"
      return tool(
        "update_inventory",
        { product: stockProduct.name, quantity: normalized, mode },
        mode === "set"
          ? [
              `Set ${stockProduct.name} stock to ${label}?`,
              `${stockProduct.name} ka stock ${label} set kar doon?`,
              `${stockProduct.name} का स्टॉक ${label} सेट कर दूँ?`,
            ]
          : [
              `Shall I ${mode} ${label} of ${stockProduct.name} ${mode === "add" ? "to" : "from"} stock?`,
              `${stockProduct.name} ka stock ${label} ${mode === "add" ? "badha" : "ghata"} doon?`,
              `${stockProduct.name} का स्टॉक ${label} ${mode === "add" ? "बढ़ा" : "घटा"} दूँ?`,
            ]
      )
    }
    case "waste": {
      if (!product) {
        return output(
          [
            "Tell me the product, quantity and reason, for example: Record 2 packets damaged milk.",
            "Product, quantity aur wajah batayein, jaise: Record 2 packets damaged milk.",
            "सामान, मात्रा और कारण बताइए, जैसे: 2 पैकेट दूध खराब दर्ज करें।",
          ],
          { tone: "info" }
        )
      }
      const qtyInfo = spokenQuantity(entities.quantity ?? "")
      if (!qtyInfo.quantity || qtyInfo.quantity <= 0) return issue("quantity")
      const unit = qtyInfo.unit ?? product.stockUnit
      if (!areUnitsCompatible(unit, product.stockUnit)) return issue("quantity")
      const reason = /\bexpired\b/i.test(text)
        ? "Expired"
        : /\bdamaged?\b/i.test(text)
          ? "Damaged"
          : "Waste"
      const label = qtyLabel(qtyInfo.quantity, unit)
      return action(
        { type: "waste", productId: product.id, quantity: qtyInfo.quantity, unit, reason },
        [
          `Recorded ${label} of ${product.name} as ${reason.toLowerCase()}.`,
          `${product.name} ka ${label} ${reason.toLowerCase()} darj ho gaya.`,
          `${product.name} का ${label} ${reason} दर्ज हो गया।`,
        ],
        [
          `Record ${label} of ${product.name} as ${reason.toLowerCase()}?`,
          `${product.name} ka ${label} ${reason.toLowerCase()} darj kar doon?`,
          `${product.name} का ${label} ${reason} दर्ज कर दूँ?`,
        ]
      )
    }
    case "batchReceive":
      return output(
        [
          "Provide the product, batch code, quantity, cost per unit, made date and expiry date (YYYY-MM-DD), e.g. 'Receive batch B-12 of Amul Milk, 20 packets, cost 20, made 2026-12-01, expiry 2026-12-20'.",
          "Batch jodne ke liye product, batch code, quantity, cost, made aur expiry date (YYYY-MM-DD) batayein.",
          "बैच जोड़ने के लिए सामान, बैच कोड, मात्रा, लागत, निर्माण और समाप्ति तिथि (YYYY-MM-DD) बताइए।",
        ],
        { tone: "info" }
      )
    case "stock":
    case "price":
    case "productProfit": {
      if (!product) return productIssue()
      rememberProduct()
      if (intent === "stock") {
        const quantity = qtyLabel(available(product), product.stockUnit)
        return output([
          `${product.name} has ${quantity} left in stock, sir.`,
          `${product.name} ka ${quantity} stock baaki hai, sir.`,
          `${product.name} का ${quantity} स्टॉक बचा है, सर।`,
        ])
      }
      if (intent === "price") {
        const price = formatINR(product.pricePaise)
        return output([
          `${product.name} is ${price} per ${product.unit}.`,
          `${product.name} ka daam ${price} prati ${product.unit} hai.`,
          `${product.name} का भाव ${price} प्रति ${product.unit} है।`,
        ])
      }
      if (product.costPaise === undefined)
        return output(
          [
            "The purchase cost is missing. Add it to calculate the catalogue margin.",
            "Purchase cost darj nahi hai. Margin ke liye cost jodiye.",
            "खरीद लागत दर्ज नहीं है। मार्जिन निकालने के लिए उसे जोड़िए।",
          ],
          { tone: "info" }
        )
      const difference = formatINR(product.pricePaise - product.costPaise)
      return output([
        `${product.name}'s catalogue price minus cost is ${difference} per ${product.unit}, before discounts.`,
        `${product.name} par discount se pehle daam aur cost ka fark ${difference} prati ${product.unit} hai.`,
        `छूट से पहले ${product.name} के बिक्री और खरीद भाव का अंतर ${difference} प्रति ${product.unit} है।`,
      ])
    }
    case "addProduct": {
      const fullSpec = parseProductCreation(text)
      if (fullSpec) {
        return action(
          { type: "command", command: text },
          [
            `${fullSpec.name} has been added to the catalogue, sir.`,
            `${fullSpec.name} catalogue mein jud gaya, sir.`,
            `${fullSpec.name} सूची में जुड़ गया है, सर।`,
          ]
        )
      }
      if (!requestedProduct)
        return output(
          [
            "Say the product name, selling price and unit, for example: Add a new product named Organic Honey, selling price 350 rupees per unit, purchase price 250 rupees, available stock 20 units, category groceries.",
            "Naya product jodne ke liye naam, selling price aur unit batayein, jaise: Add a new product named Honey, selling price 350 per unit.",
            "नया सामान जोड़ने के लिए नाम, बिक्री भाव और इकाई बताइए।",
          ],
          { tone: "info" }
        )
      if (!entities.productTerms)
        return clarify([
          `What is the selling price and unit for ${requestedProduct}, sir? For example, ₹80 per kg.`,
          `${requestedProduct} ka bikri daam aur unit kya hai, sir? Jaise ₹80 per kg.`,
          `${requestedProduct} का बिक्री भाव और इकाई क्या है, सर? जैसे ₹80 प्रति किलो।`,
        ])
      const commandText = /\b(?:selling\s*price|price|at)\b/i.test(entities.productTerms)
        ? `create product ${requestedProduct} ${entities.productTerms.replace(/^at\s+/i, "at ")}`
        : `create product ${requestedProduct} at ${entities.productTerms}`
      return action(
        {
          type: "command",
          command: commandText,
        },
        [
          `${requestedProduct} has been added to the catalogue, sir.`,
          `${requestedProduct} catalogue mein jud gaya, sir.`,
          `${requestedProduct} सूची में जुड़ गया है, सर।`,
        ]
      )
    }
    case "changePrice":
    case "changeCost":
    case "deleteProduct":
    case "activateProduct":
    case "deactivateProduct":
    case "renameProduct":
    case "changeCategory":
    case "addAlias":
    case "barcode":
    case "minStock": {
      const inactiveMatch =
        intent === "activateProduct" && requestedProduct
          ? state.products.find(
              (p) =>
                normalizeText(p.name) === normalizeText(requestedProduct) ||
                p.aliases.some(
                  (a) => normalizeText(a) === normalizeText(requestedProduct)
                ) ||
                normalizeText(p.name).includes(normalizeText(requestedProduct))
            )
          : undefined
      const targetProduct = inactiveMatch ?? product
      if (!targetProduct) return productIssue()
      context.productId = targetProduct.id
      if (intent === "barcode" && !entities.barcode)
        return clarify([
          `Please give me the 8- to 14-digit barcode for ${targetProduct.name}.`,
          `${targetProduct.name} ka 8 se 14 digit ka barcode batayein.`,
          `${targetProduct.name} का 8 से 14 अंकों का बारकोड बताइए।`,
        ])
      if (
        intent === "barcode" &&
        state.products.some(
          (p) => p.id !== targetProduct.id && p.barcode === entities.barcode
        )
      ) {
        return output(
          [
            "That barcode is already assigned. Please check the code on the product.",
            "Yeh barcode pehle se laga hai. Product ka code dekhiye.",
            "यह बारकोड पहले से दर्ज है। सामान पर लिखा कोड देखिए।",
          ],
          { tone: "error" }
        )
      }
      if (intent === "changePrice" && !entities.amount) {
        return clarify([
          `What is the new selling price for ${targetProduct.name}, sir?`,
          `${targetProduct.name} ka naya bikri daam kya hai, sir?`,
          `${targetProduct.name} का नया बिक्री भाव क्या है, सर?`,
        ])
      }
      const amount = amountPaise(entities.amount)
      if (["changePrice", "changeCost"].includes(intent) && (!Number.isSafeInteger(amount) || amount < 0))
        return issue("missing")
      const quantity = spokenQuantity(entities.quantity ?? "")
      if (
        intent === "minStock" &&
        (quantity.quantity === undefined ||
          /^\s*-/.test(entities.quantity) ||
          (quantity.unit &&
            !areUnitsCompatible(quantity.unit, targetProduct.stockUnit)))
      )
        return issue("quantity")
      const minimumStock =
        convertQuantity(
          quantity.quantity ?? 0,
          quantity.unit ?? targetProduct.stockUnit,
          targetProduct.stockUnit
        ) ?? 0
      const newAlias = entities.alias?.trim()
      const newName = entities.newName?.trim()
      const newCategory = entities.category?.trim()
      const patch: Partial<Product> =
        intent === "changePrice"
          ? { pricePaise: amount }
          : intent === "changeCost"
            ? { costPaise: amount }
            : intent === "barcode"
              ? { barcode: entities.barcode }
              : intent === "minStock"
                ? { minimumStock, reorderLevel: minimumStock }
                : intent === "renameProduct" && newName
                  ? { name: newName }
                  : intent === "changeCategory" && newCategory
                    ? { category: newCategory }
                    : intent === "addAlias" && newAlias
                      ? { aliases: [...new Set([...targetProduct.aliases, newAlias])] }
                      : intent === "activateProduct"
                        ? { active: true }
                        : { active: false }
      const value =
        intent === "minStock"
          ? qtyLabel(minimumStock, targetProduct.stockUnit)
          : intent === "barcode"
            ? entities.barcode
            : intent === "renameProduct"
              ? newName ?? ""
              : intent === "changeCategory"
                ? newCategory ?? ""
                : intent === "addAlias"
                  ? newAlias ?? ""
                  : formatINR(amount)
      const labelMap: Record<string, [string, string, string]> = {
        changePrice: ["selling price", "bikri daam", "बिक्री कीमत"],
        changeCost: ["purchase cost", "khareed daam", "खरीद लागत"],
        barcode: ["barcode", "barcode", "बारकोड संख्या"],
        minStock: ["minimum stock", "minimum stock", "न्यूनतम मात्रा"],
        renameProduct: ["name", "naam", "नाम"],
        changeCategory: ["category", "category", "श्रेणी"],
        addAlias: ["alias", "alias", "उपनाम"],
      }
      const change: Localized =
        intent === "deleteProduct" || intent === "deactivateProduct"
          ? [
              `Hide ${targetProduct.name} from the active catalogue?`,
              `${targetProduct.name} ko active catalogue se hata doon?`,
              `${targetProduct.name} को सक्रिय सूची से हटा दूँ?`,
            ]
          : intent === "activateProduct"
            ? [
                `Activate ${targetProduct.name} in the catalogue?`,
                `${targetProduct.name} ko active kar doon?`,
                `${targetProduct.name} को सक्रिय कर दूँ?`,
              ]
            : [
                `Confirm the ${labelMap[intent][0]} for ${targetProduct.name} as ${value}?`,
                `${targetProduct.name} ka ${labelMap[intent][1]} ${value} kar doon?`,
                `${targetProduct.name} की ${labelMap[intent][2]} ${value} कर दूँ?`,
              ]
      return action(
        { type: "patchProduct", id: targetProduct.id, patch },
        intent === "deleteProduct" || intent === "deactivateProduct"
          ? [
              `${targetProduct.name} is now hidden from the catalogue.`,
              `${targetProduct.name} active catalogue se hat gaya.`,
              `${targetProduct.name} सक्रिय सूची से हटा दिया गया है।`,
            ]
          : intent === "activateProduct"
            ? [
                `${targetProduct.name} is active in the catalogue again.`,
                `${targetProduct.name} catalogue mein phir se active hai.`,
                `${targetProduct.name} सूची में फिर से सक्रिय है।`,
              ]
            : [
                `The change for ${targetProduct.name} is saved as ${value}, sir.`,
                `${targetProduct.name} ke liye ${value} darj ho gaya, sir.`,
                `${targetProduct.name} के लिए ${value} दर्ज हो गया है, सर।`,
              ],
        change
      )
    }
    case "navigate": {
      const view = normalizeSectionName(entities.section)
      return action({ type: "view", view }, [
        `Opened ${view}, sir.`,
        `${view} khol diya, sir.`,
        `${view} खोल दिया है, सर।`,
      ])
    }
    case "theme": {
      const nextTheme = (entities.theme?.toLowerCase() ?? "dark") as "dark" | "light" | "system"
      return action({ type: "shopTheme", theme: nextTheme }, [
        `Switched theme to ${nextTheme} mode.`,
        `Theme ${nextTheme} mode mein kar di.`,
        `थीम ${nextTheme} मोड में बदल दी है।`,
      ])
    }
    case "setOwner": {
      const ownerName = requestedCustomer.trim()
      if (!ownerName) return issue("missing")
      return action({ type: "shopOwner", ownerName }, [
        `Updated owner name to ${ownerName}.`,
        `Owner naam ${ownerName} kar diya.`,
        `मालिक का नाम ${ownerName} कर दिया है।`,
      ])
    }
    case "dashboard":
      return action({ type: "view", view: "dashboard" }, [
        "The dashboard is open, sir.",
        "Dashboard khol diya, sir.",
        "डैशबोर्ड खोल दिया है, सर।",
      ])
    case "expenses":
    case "recordExpense":
    case "drawer":
    case "close":
    case "reconcile":
    case "downloadBills":
    case "exportDay":
    case "backup": {
      const date = dateKeyInIst(new Date(now))
      const onDay = (at: string) => dateKeyInIst(at) === date
      const expenses = (state.expenses ?? []).filter((expense) =>
        onDay(expense.at)
      )
      const invoices = state.invoices.filter((invoice) =>
        onDay(invoice.createdAt)
      )
      const payments = state.payments.filter((payment) =>
        onDay(payment.createdAt)
      )
      const expenseTotal = formatINR(
        expenses.reduce((sum, expense) => sum + expense.amountPaise, 0)
      )
      const cash = formatINR(
        payments
          .filter((payment) => payment.method === "cash")
          .reduce((sum, payment) => sum + payment.amountPaise, 0)
      )
      if (intent === "expenses")
        return output(
          [
            `Today's recorded expenses total ${expenseTotal}, sir.`,
            `Aaj ${expenseTotal} ka kharcha darj hai, sir.`,
            `आज ${expenseTotal} का खर्च दर्ज है, सर।`,
          ],
          {
            entries: expenses.map(
              (expense) =>
                `${expense.description} · ${formatINR(expense.amountPaise)}`
            ),
          }
        )
      if (intent === "recordExpense") {
        const amount = amountPaise(entities.amount)
        if (!Number.isSafeInteger(amount) || amount <= 0)
          return issue("missing")
        const description = entities.expense
        const value = formatINR(amount)
        return action(
          { type: "expense", description, amountPaise: amount },
          [
            `I've recorded ${value} for ${description}, sir.`,
            `${description} ka ${value} kharcha darj ho gaya, sir.`,
            `${description} का ${value} खर्च दर्ज हो गया है, सर।`,
          ],
          [
            `Record ${value} for ${description}?`,
            `${description} ka ${value} kharcha darj kar doon?`,
            `${description} का ${value} खर्च दर्ज कर दूँ?`,
          ]
        )
      }
      if (["drawer", "close", "reconcile"].includes(intent)) {
        const existing = (state.closings ?? []).find(
          (entry) => entry.date === date
        )
        if (existing) {
          const counted = formatINR(existing.countedPaise)
          const expected = formatINR(
            existing.openingPaise +
              existing.receivedPaise -
              existing.payoutsPaise
          )
          return output([
            `Today's closing records ${counted} counted against ${expected} expected, sir.`,
            `Aaj closing mein ${counted} gina gaya, expected ${expected} tha.`,
            `आज के हिसाब में ${expected} अपेक्षित था और ${counted} गिना गया, सर।`,
          ])
        }
        if (intent === "drawer")
          return output(
            [
              `Cash receipts are ${cash}. I need your opening float and cash payouts to calculate the drawer balance.`,
              `Cash receipts ${cash} hain. Galle ke hisaab ke liye opening cash aur cash payments chahiye.`,
              `दर्ज नकद प्राप्ति ${cash} है। गल्ले की अपेक्षित रकम के लिए शुरुआती नकद और नकद भुगतान चाहिए।`,
            ],
            { tone: "info" }
          )
        if (intent === "close")
          return output(
            [
              `Cash receipts are ${cash}. Please give opening cash, cash payouts and the amount counted, for example “Opening ₹1000, cash payouts ₹200, counted ₹1500”.`,
              `Cash receipts ${cash} hain. Batayein “Opening ₹1000, cash kharcha ₹200, galla ₹1500”, apni asli rakam ke saath.`,
              `नकद प्राप्ति ${cash} है। अपनी रकम के साथ कहिए “Opening ₹1000, cash payouts ₹200, counted ₹1500”।`,
            ],
            { tone: "info" }
          )
        const openingPaise = amountPaise(entities.opening)
        const payoutsPaise = amountPaise(entities.payouts)
        const countedPaise = amountPaise(entities.counted)
        const receivedPaise = payments
          .filter((payment) => payment.method === "cash")
          .reduce((sum, payment) => sum + payment.amountPaise, 0)
        const expected = openingPaise + receivedPaise - payoutsPaise
        if (
          ![openingPaise, payoutsPaise, countedPaise, expected].every(
            (value) => Number.isSafeInteger(value) && value >= 0
          )
        )
          return issue("missing")
        const difference = formatINR(countedPaise - expected)
        return action(
          {
            type: "close",
            closing: {
              date,
              at: new Date(now).toISOString(),
              openingPaise,
              payoutsPaise,
              countedPaise,
              receivedPaise,
            },
          },
          [
            `I've recorded today's closing. The drawer difference is ${difference}, sir.`,
            `Aaj ki closing darj hai. Galle ka fark ${difference} hai, sir.`,
            `आज का हिसाब दर्ज है। गल्ले का अंतर ${difference} है, सर।`,
          ],
          [
            `Expected cash is ${formatINR(expected)}, counted ${formatINR(countedPaise)}, difference ${difference}. Save today's closing?`,
            `Expected cash ${formatINR(expected)}, gina ${formatINR(countedPaise)}, fark ${difference}. Closing darj kar doon?`,
            `अपेक्षित नकद ${formatINR(expected)}, गिना हुआ ${formatINR(countedPaise)}, अंतर ${difference}। आज का हिसाब दर्ज कर दूँ?`,
          ]
        )
      }
      const [name, data] =
        intent === "backup"
          ? [`digivoice-backup-${date}.json`, { state }]
          : intent === "downloadBills"
            ? [`invoices-${date}.json`, invoices]
            : [
                `business-${date}.json`,
                {
                  date,
                  invoices,
                  payments,
                  expenses,
                  stockChanges: (state.stockChanges ?? []).filter((entry) =>
                    onDay(entry.at)
                  ),
                },
              ]
      return action({ type: "export", name, data }, [
        `The download for ${name} has started, sir.`,
        `${name} ka download shuru ho gaya, sir.`,
        `${name} डाउनलोड होना शुरू हो गया है, सर।`,
      ])
    }
    case "supplierReminder":
      return tool(
        "add_priority_item",
        {
          title: localize(language, [
            "Pay supplier",
            "Supplier ko payment deni hai",
            "सप्लायर का भुगतान करें",
          ]),
          due_label: dateKeyInIst(new Date(now + 86_400_000)),
          priority: "NORMAL",
        },
        [
          "Shall I add a supplier payment task for tomorrow to your priority list?",
          "Kal ke liye supplier payment ka kaam list mein jod doon?",
          "कल के लिए सप्लायर के भुगतान का काम सूची में जोड़ दूँ?",
        ]
      )
    default:
      return issue("unsupported")
  }
}
