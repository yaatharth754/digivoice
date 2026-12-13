import { z } from "zod"

/**
 * Allowlisted Digi AI tools.
 *
 * The local engine proposes these names. Only this file decides which names
 * and argument shapes the authenticated Next.js backend will execute. There is
 * deliberately no delete, SQL, shell, filesystem or HTTP tool.
 */

const period = z.preprocess(
  (value) => (value === null || value === "" ? undefined : value),
  z.enum(["today", "yesterday", "week", "month", "all"]).default("today")
)

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(max).optional()
  )

const requiredText = (max: number) => z.string().trim().min(1).max(max)

const numberArg = (minimum: number, maximum?: number) =>
  z
    .preprocess(
      (value) =>
        typeof value === "string" && value.trim() !== "" ? Number(value) : value,
      z.number().refine(Number.isFinite, "Enter a valid number.")
    )
    .refine((value) => value >= minimum, `Must be at least ${minimum}.`)
    .refine(
      (value) => maximum === undefined || value <= maximum,
      maximum === undefined ? "" : `Must be at most ${maximum}.`
    )

const noArguments = z.object({}).strip()

export const toolSchemas = {
  get_today_sales: z.object({ period }).strip(),
  get_daily_profit: z.object({ period }).strip(),
  get_inventory: z.object({ query: optionalText(120) }).strip(),
  get_low_stock_items: z
    .object({
      threshold: z.preprocess(
        (value) =>
          value === null || value === "" ? undefined : value,
        numberArg(0, 1_000_000).optional()
      ),
    })
    .strip(),
  get_pending_deliveries: noArguments,
  get_customer_details: z.object({ query: requiredText(120) }).strip(),
  get_customer_outstanding: z.object({ query: requiredText(120) }).strip(),
  get_recent_transactions: z
    .object({
      limit: z.preprocess(
        (value) =>
          value === null || value === "" ? undefined : value,
        numberArg(1, 20)
          .refine(Number.isInteger, "Use a whole number.")
          .default(5)
      ),
    })
    .strip(),
  get_priority_list: noArguments,
  get_business_summary: noArguments,
  add_priority_item: z
    .object({
      title: requiredText(180),
      priority: z.preprocess(
        (value) => (value === null || value === "" ? undefined : value),
        z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL")
      ),
      due_label: optionalText(60),
    })
    .strip(),
  update_inventory: z
    .object({
      product: requiredText(120),
      quantity: numberArg(0, 1_000_000),
      mode: z.preprocess(
        (value) => (value === null || value === "" ? undefined : value),
        z.enum(["set", "add", "remove"]).default("set")
      ),
    })
    .strip(),
  generate_bill: z.object({ order: optionalText(120) }).strip(),
  create_delivery: z.object({ order: requiredText(120) }).strip(),
  update_delivery_status: z
    .object({
      tracking: z
        .string()
        .trim()
        .regex(
          /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i,
          "Enter a complete tracking number."
        ),
      to: z.enum([
        "Processing",
        "Dispatched",
        "Out for delivery",
        "Delivered",
        "Cancelled",
        "Failed",
      ]),
    })
    .strip(),
  record_customer_payment: z
    .object({
      customer: requiredText(120),
      phone: optionalText(30),
      amount_rupees: numberArg(0.01, 100_000_000),
      method: z.preprocess(
        (value) => (value === null || value === "" ? undefined : value),
        z.enum(["cash", "upi", "card", "other"]).default("cash")
      ),
      note: optionalText(200),
    })
    .strict(),
} as const

export type ToolName = keyof typeof toolSchemas
export type ToolArguments = {
  [K in ToolName]: z.infer<(typeof toolSchemas)[K]>
}

export const TOOL_NAMES = Object.keys(toolSchemas) as ToolName[]
export const WRITE_TOOLS = new Set<ToolName>([
  "add_priority_item",
  "update_inventory",
  "generate_bill",
  "create_delivery",
  "update_delivery_status",
  "record_customer_payment",
])

export function isToolName(value: unknown): value is ToolName {
  return typeof value === "string" && (TOOL_NAMES as string[]).includes(value)
}

export function isWriteTool(name: ToolName) {
  return WRITE_TOOLS.has(name)
}

export type ParsedArguments<K extends ToolName> =
  | { ok: true; data: ToolArguments[K] }
  | { ok: false; error: string }

export function parseToolArguments<K extends ToolName>(
  name: K,
  value: unknown
): ParsedArguments<K> {
  const result = toolSchemas[name].safeParse(value ?? {})
  if (result.success) return { ok: true, data: result.data as ToolArguments[K] }
  const issue = result.error.issues[0]
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : ""
  return {
    ok: false,
    error: `${where}${issue?.message ?? "The tool arguments are not valid."}`,
  }
}

export const actionRequestSchema = z
  .object({
    tool: z.string().min(1).max(80),
    arguments: z.unknown().optional(),
    confirmed: z.boolean().optional(),
    expectedRevision: z.number().int().min(0).optional(),
  })
  .strip()

export type ActionRequest = z.infer<typeof actionRequestSchema>
