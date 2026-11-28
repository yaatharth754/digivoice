export const UNITS = [
  "kg",
  "g",
  "litre",
  "ml",
  "piece",
  "dozen",
  "packet",
  "box",
  "bundle",
] as const

export type Unit = (typeof UNITS)[number]

export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const
export type Priority = (typeof PRIORITIES)[number]

export const ORDER_STATUSES = [
  "DRAFT",
  "ON_HOLD",
  "PENDING",
  "READY",
  "FINALIZED",
  "CANCELLED",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export type EmailStatus =
  | "NOT_SENT"
  | "PENDING"
  | "SENT"
  | "DELIVERED"
  | "BOUNCED"
  | "FAILED"

export type Intent =
  | "CREATE_PRODUCT"
  | "CREATE_ORDER"
  | "ADD_ITEM"
  | "UPDATE_ITEM"
  | "REMOVE_ITEM"
  | "SWITCH_ORDER"
  | "MARK_PENDING"
  | "RESUME_ORDER"
  | "HOLD_ORDER"
  | "SET_PRIORITY"
  | "GENERATE_INVOICE"
  | "SEND_INVOICE"
  | "QUERY_SALES"
  | "UNDO_ACTION"
  | "CORRECT_ACTION"
  | "CANCEL_ORDER"
  | "LIST_PRODUCTS"
  | "FINALIZE_ORDER"
  | "MARK_READY"
  | "NEEDS_CLARIFICATION"

export type Language = "English" | "Hindi" | "Hinglish"

export interface Shop {
  maxActiveCarts?: number
  id: string
  name: string
  ownerName: string
  address: string
  gstin: string
  phone: string
  email: string
  taxPercent: number
  taxLabel: string
  invoicePrefix: string
  upiId: string
  avatarSeed: string
  avatarVariant: number
  notes: string
}

export interface Product {
  id: string
  name: string
  aliases: string[]
  category: string
  /** Price in paise for one `unit`. */
  pricePaise: number
  unit: Unit
  stock: number
  stockUnit: Unit
  hsn: string
  active: boolean
  createdVia: "seed" | "voice" | "manual"
  pendingVerification?: boolean
}

export interface OrderItem {
  id: string
  productId?: string
  name: string
  /** Quantity in the spoken/display unit. */
  quantity: number
  unit: Unit
  /** The catalogue's pricing unit, e.g. kg for rice. */
  productUnit: Unit
  /** Price in paise for one productUnit. */
  unitPricePaise: number
  discountPercent: number
  taxPercent: number
  /** Deterministic line total in paise. */
  lineTotalPaise: number
}

export interface UndoSnapshot {
  label: string
  items: OrderItem[]
  at: number
}

export interface Order {
  id: string
  code: string
  customerName: string
  customerPhone?: string
  customerEmail?: string
  status: OrderStatus
  priority: Priority
  items: OrderItem[]
  subtotalPaise: number
  discountPaise: number
  taxPaise: number
  totalPaise: number
  createdAt: string
  updatedAt: string
  finalizedAt?: string
  notes?: string
  history: UndoSnapshot[]
  invoiceId?: string
}

export interface Invoice {
  shop?: Shop
  id: string
  number: string
  orderId: string
  customerName: string
  customerPhone?: string
  customerEmail?: string
  items: OrderItem[]
  subtotalPaise: number
  discountPaise: number
  taxPaise: number
  totalPaise: number
  taxLabel: string
  taxPercent: number
  createdAt: string
  emailStatus: EmailStatus
  pdfUrl?: string
}

export interface EmailEvent {
  id: string
  invoiceId: string
  recipient: string
  subject: string
  status: EmailStatus
  providerId?: string
  error?: string
  at: string
}

export interface PriorityTask {
  id: string
  title: string
  priority: Priority
  done: boolean
  dueLabel?: string
  createdAt: string
}

export interface VoiceCommandLog {
  id: string
  raw: string
  edited?: string
  language: Language
  intent: Intent
  entities: Record<string, string | number | boolean | undefined>
  status: "SUCCESS" | "ERROR" | "AWAITING_CONFIRMATION" | "CLARIFICATION"
  result: string
  error?: string
  confidence: number
  at: string
  orderId?: string
}

export interface DailySalesPoint {
  /** YYYY-MM-DD */
  date: string
  groceryPaise: number
  dairyPaise: number
  householdPaise: number
  totalPaise: number
  orders: number
}

export interface AppState {
  shop: Shop
  products: Product[]
  orders: Order[]
  activeOrderId: string
  invoices: Invoice[]
  emailEvents: EmailEvent[]
  tasks: PriorityTask[]
  voiceLogs: VoiceCommandLog[]
  dailySales: DailySalesPoint[]
}

export interface ConfirmationRequest {
  id: string
  action: "FINALIZE_ORDER" | "GENERATE_INVOICE" | "SEND_INVOICE" | "CANCEL_ORDER"
  title: string
  description: string
  destructive: boolean
  orderId?: string
  invoiceId?: string
  email?: string
}

export interface CommandOutcome {
  ok: boolean
  intent: Intent
  reply: string
  detail?: string
  entities: Record<string, string | number | boolean | undefined>
  confidence: number
  language: Language
  confirmation?: ConfirmationRequest
  suggestions?: string[]
  orderId?: string
  invoiceId?: string
}

export interface ParsedCommand {
  intent: Intent
  language: Language
  confidence: number
  entities: Record<string, string | number | boolean | undefined>
  productId?: string
  productName?: string
  quantity?: number
  unit?: Unit
  unitPricePaise?: number
  discountPercent?: number
  customerName?: string
  orderId?: string
  priority?: Priority
  email?: string
  customRange?: [string, string]
  dateRange?: "today" | "yesterday" | "week" | "month" | "all"
  queryType?: "revenue" | "orders" | "top-products" | "pending" | "product" | "category"
  queryProduct?: string
  queryCategory?: string
  corrections?: boolean
  message?: string
  suggestions?: string[]
}
