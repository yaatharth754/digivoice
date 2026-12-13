import type { AppState } from "../digivoice/types"
import { invoiceDues, formatINR } from "../digivoice/billing"
import { available } from "../digivoice/transactions"
import { retrieveDocuments, type RagDocument } from "./rag"
import { phoneticKey } from "./resolve"
import { operation } from "./voice-tools"

// Rank locally before sending any record context to a provider.
export function voiceRecords(state: AppState, query: string) {
  const docs: (RagDocument & { matchText: string })[] = []
  function add(
    kind: RagDocument["kind"],
    title: string,
    text: string,
    matchText = title
  ) {
    docs.push({
      id: kind + ":" + docs.length,
      kind,
      title,
      text: text.slice(0, 320),
      matchText,
    })
  }
  const summary = (order: AppState["orders"][number]) =>
    order.code +
    " " +
    order.customerName +
    " " +
    order.status +
    " " +
    order.items
      .map((item) => item.quantity + " " + item.unit + " " + item.name)
      .join(", ")
  for (const p of state.products)
    add(
      "product",
      p.name,
      [
        p.name,
        p.aliases.join(" "),
        p.category,
        p.active ? "active" : "inactive",
        available(p),
        p.stockUnit,
        formatINR(p.pricePaise) + " per " + p.unit,
        (p.batches ?? [])
          .filter((b) => b.quantity > 0)
          .slice(0, 3)
          .map((b) => `batch ${b.code} ${b.quantity} exp ${b.expiry}`)
          .join(" "),
      ]
        .filter(Boolean)
        .join(" ")
    )
  for (const order of state.orders)
    if (!order.invoiceId && order.status !== "CANCELLED")
      add("order", order.customerName, summary(order))
  for (const c of state.customers ?? []) add("customer", c.name, c.name)
  const dues = invoiceDues(state.invoices, state.payments)
  for (const i of state.invoices)
    add(
      "invoice",
      i.number,
      [
        i.number,
        i.customerName,
        "balance",
        formatINR(dues.get(i.id) ?? 0),
      ].join(" "),
      i.customerName
    )
  for (const t of state.tasks) if (!t.done) add("task", t.title, t.title)
  const cart = state.orders.find((o) => o.id === state.activeOrderId)
  const qKey = /[\u0900-\u097F]/.test(query) ? phoneticKey(query) : ""
  const qWords = qKey ? qKey.split(" ").filter((w) => w.length >= 3) : []
  const phoneticHits = qWords.length
    ? docs
        .filter((d) => {
          const words = phoneticKey(d.matchText)
            .split(" ")
            .filter((w) => w.length >= 3)
          return (
            words.length > 0 &&
            (words.every((w) => qWords.includes(w)) || qWords.includes(words[0]))
          )
        })
        .map((d) => d.text)
    : []
  const records = [
    ...phoneticHits,
    ...retrieveDocuments(docs, query, { limit: 8 })
      .filter((r) => r.score > 0)
      .map((r) => r.doc.text),
  ]
  const unique = [...new Set(records)]
  if (cart) unique.unshift("Selected: " + summary(cart).slice(0, 310))
  return unique.slice(0, 9)
}

const TOOL_HINTS: Record<string, string> = {
  shop_settings: "dukaan store owner malik gstin upi tax naam rakh",
  create_product: "naya item product saman daam rate price per kg stock",
  edit_product: "price daam keemat cost barcode reorder minimum active",
  stock: "inventory stock maal badha badhao ghata ghatao kam jodo",
  customer: "grahak customer register add phone email",
  open_cart: "cart order kholo banao bill customer naam",
  cart_item: "cart item jodo add hatao remove quantity",
  discount: "discount chhoot chhut riayat percent off bill",
  cart_status: "hold rok resume ready taiyar urgent cancel remove delete hatao cart deliver",
  checkout: "checkout bill banao finalize cash upi credit udhaar",
  payment: "payment jama paid diya diye udhaar udhar baaki paisa cash upi card",
  return_item: "return wapas refund invoice line",
  task: "task reminder kaam todo yaad priority",
  expense: "expense kharcha bill electricity transport",
  close_day: "close closing cash drawer hisab reconcile",
  invoice_file: "invoice bill pdf email gmail download",
  export_records: "export download json backup",
}

export function relevantTools(query: string) {
  const schemas = operation.options
  const docs = schemas.map((schema): RagDocument => {
    const id = schema.shape.tool.value
    return {
      id,
      kind: "task",
      title: id,
      text: [
        schema.description,
        Object.keys(schema.shape).join(" "),
        TOOL_HINTS[id] ?? "",
      ].join(" "),
    }
  })
  const selected = new Set<string>([
    "report",
    "clarify",
    "navigate",
    "set_theme",
    "shop_settings",
  ])
  for (const { doc } of retrieveDocuments(docs, query, { limit: 10 }))
    selected.add(doc.id)
  // Retain dependencies for multi-step plans. Low recall falls back to the full small registry.
  const groups = [
    [
      "open_cart",
      "cart_item",
      "cart_status",
      "discount",
      "checkout",
      "payment",
      "invoice_file",
      "cart_details",
      "customer",
    ],
    ["stock", "edit_product", "create_product", "receive_batch", "waste"],
  ]
  for (const group of groups)
    if (group.some((id) => selected.has(id)))
      group.forEach((id) => selected.add(id))
  return schemas.filter(
    (s) =>
      selected.has(s.shape.tool.value) ||
      selected.size < 9 ||
      /[^\x00-\x7f]/.test(query) ||
      /\b(and|then|aur|phir)\b/i.test(query)
  )
}
