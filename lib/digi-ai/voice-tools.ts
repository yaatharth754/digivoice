import { z } from "zod"
import { UNITS, PRIORITIES, PAYMENT_METHODS } from "../digivoice/types"

const name = z.string().trim().min(1).max(120)
const price = z.number().min(0).max(10000000).multipleOf(0.01)
const quantity = z.number().positive().max(1000000)
const percent = z.number().min(0).max(100)
const unit = z.enum(UNITS)
const product = name
const method = z.enum(PAYMENT_METHODS)
const invoice = name.describe(
  "Exact invoice number, or current for an invoice just generated"
)
const payment = z.strictObject({
  method,
  amount: price.positive(),
  reference: name.optional(),
})
function tool<N extends string, S extends z.ZodRawShape>(
  id: N,
  description: string,
  fields: S
) {
  return z
    .strictObject({ tool: z.literal(id), ...fields })
    .describe(description)
}

export const operation = z.discriminatedUnion("tool", [
  tool("navigate", "Open a screen, dikhao, kholo, jao", {
    view: z.enum([
      "dashboard",
      "counter",
      "queue",
      "catalogue",
      "customers",
      "invoices",
      "settings",
      "insights",
    ]),
  }),
  tool("set_theme", "Change appearance, light or dark mode", {
    theme: z.enum(["light", "dark", "system"]),
  }),
  tool(
    "shop_settings",
    "Edit shop profile, owner name, dukaan, invoice settings or tax",
    {
      name: name.optional(),
      ownerName: name.optional(),
      address: name.optional(),
      email: z.email().optional(),
      phone: name.optional(),
      gstin: name.optional(),
      upiId: name.optional(),
      invoicePrefix: name.optional(),
      taxLabel: name.optional(),
      taxPercent: percent.optional(),
      notes: name.optional(),
      maxActiveCarts: z.int().min(1).max(50).optional(),
    }
  ),
  tool(
    "create_product",
    "Create new inventory item with opening stock, naya saman, दाम",
    {
      name,
      price,
      unit,
      stock: z.number().min(0).max(1000000),
      cost: price.optional(),
      category: name.optional(),
      barcode: name.optional(),
      hsn: name.optional(),
      aliases: z.array(name).max(12).optional(),
      minimumStock: z.number().nonnegative().optional(),
      reorderLevel: z.number().nonnegative().optional(),
      supplier: name.optional(),
    }
  ),
  tool(
    "edit_product",
    "Change catalogue name, price, cost, category, aliases, HSN, reorder, seasonal demand, active status or barcode",
    {
      product,
      name: name.optional(),
      price: price.optional(),
      cost: price.optional(),
      category: name.optional(),
      aliases: z.array(name).max(12).optional(),
      hsn: name.optional(),
      supplier: name.optional(),
      active: z.boolean().optional(),
      barcode: name.optional(),
      minimumStock: z.number().nonnegative().optional(),
      reorderLevel: z.number().nonnegative().optional(),
      leadDays: z.int().min(0).max(365).optional(),
      seasonalPercent: z.int().min(1).max(500).optional(),
    }
  ),
  tool("stock", "Adjust inventory quantity, maal badhao, घटाओ", {
    product,
    unit,
    quantity: z.number().min(0).max(1000000),
    mode: z.enum(["add", "remove", "set"]),
  }),
  tool("receive_batch", "Receive dated batch with expiry and cost", {
    product,
    code: name,
    quantity,
    made: z.iso.date(),
    expiry: z.iso.date(),
    cost: price,
  }),
  tool("waste", "Discard damaged or expired stock", {
    product,
    code: name.optional(),
    quantity,
    unit: unit.optional(),
    reason: name,
  }),
  tool("customer", "Register a new customer, grahak", {
    name,
    phone: name.optional(),
    email: z.email().optional(),
  }),
  tool("open_cart", "Open existing or create named order, cart banao, ग्राहक", {
    customer: name,
    create: z.boolean(),
  }),
  tool("cart_details", "Rename active cart, edit customer details or notes", {
    customerName: name.optional(),
    customerEmail: z.email().optional(),
    customerPhone: name.optional(),
    notes: name.optional(),
  }),
  tool(
    "cart_item",
    "Add, set quantity or remove a product on active cart, jodo, hatao, जोड़ो",
    {
      product,
      mode: z.enum(["add", "set", "remove"]),
      quantity: quantity.optional(),
      unit: unit.optional(),
    }
  ),
  tool("discount", "Percent off active bill or one product, chhoot", {
    product: name.optional(),
    percent,
  }),
  tool(
    "cart_status",
    "Hold, resume, cancel/remove, mark ready, priority or delivery stage of current or named order",
    {
      order: name.optional(),
      status: z
        .enum(["DRAFT", "PENDING", "ON_HOLD", "READY", "CANCELLED"])
        .optional(),
      priority: z.enum(PRIORITIES).optional(),
      delivery: z.enum(["Preparing", "Dispatched", "Delivered"]).optional(),
    }
  ),
  tool(
    "checkout",
    "Mark ready and generate invoice for active cart, bill banao. Leave unpaid amount on credit",
    { payments: z.array(payment).max(4) }
  ),
  tool("payment", "Collect customer dues, jama, paid, भुगतान", {
    customer: name,
    ...payment.shape,
  }),
  tool("return_item", "Return a full invoice line and record refund", {
    invoice,
    product,
    reason: name,
    method,
  }),
  tool("task", "Add, complete or remove a queue task or reminder", {
    title: name,
    mode: z.enum(["add", "complete", "remove"]),
    priority: z.enum(PRIORITIES).optional(),
    due: name.optional(),
  }),
  tool("expense", "Record expense, kharcha", {
    description: name,
    amount: price.positive(),
  }),
  tool("close_day", "Reconcile cash drawer, day closing", {
    opening: price,
    payouts: price,
    counted: price,
  }),
  tool("invoice_file", "Download PDF or open invoice email draft", {
    invoice,
    mode: z.enum(["pdf", "email"]),
  }),
  tool("export_records", "Download JSON records", {
    section: z.enum([
      "invoices",
      "products",
      "orders",
      "customers",
      "payments",
      "expenses",
    ]),
  }),
  tool(
    "report",
    "Read live shop report, sales, profit, stock, due, purchase history, pending, expiry, reorder, briefing",
    {
      topic: z.enum([
        "sales",
        "profit",
        "stock",
        "low_stock",
        "out_of_stock",
        "valuation",
        "forecast",
        "dues",
        "customer_history",
        "orders",
        "briefing",
        "expiry",
        "reorder",
        "tasks",
        "cart",
        "expenses",
      ]),
      query: name.optional(),
      period: z.enum(["today", "yesterday", "week", "month", "all"]).optional(),
    }
  ),
  tool(
    "clarify",
    "Request missing information without performing any actions",
    { question: z.string().trim().min(1).max(300) }
  ),
])
export type Operation = z.infer<typeof operation>
export const planSchema = z.array(operation).min(1).max(12)
export const readOnly = (op: Operation) =>
  ["navigate", "set_theme", "report", "clarify"].includes(op.tool)
