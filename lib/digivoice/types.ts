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
  | "VOICE_PLAN"
  | "CREATE_PRODUCT"
  | "CREATE_ORDER"
  | "OPEN_CUSTOMER_CART"
  | "ADD_ITEM"
  | "ADD_ITEM_WITH_DISCOUNT"
  | "SET_ITEM_DISCOUNT"
  | "CLEAR_ITEM_DISCOUNT"
  | "UPDATE_ITEM"
  | "REMOVE_ITEM"
  | "CLEAR_CART"
  | "REDO_ACTION"
  | "REPEAT_ORDER"
  | "RENAME_CART"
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
  | "SHOW_SECTION"
  | "FINALIZE_ORDER"
  | "MARK_READY"
  | "NEEDS_CLARIFICATION"

export type Language = "English" | "Hindi" | "Hinglish"

export const PAYMENT_METHODS = ["cash", "upi", "card", "other"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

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

export interface Batch {
  code: string
  made: string
  expiry: string
  quantity: number
  costPaise: number
}

export interface Product {
  batches?: Batch[]
  leadDays?: number
  seasonalPercent?: number
  id: string
  name: string
  aliases: string[]
  category: string
  /** Price in paise for one `unit`. */
  pricePaise: number
  /** Purchase cost in paise for one `unit`. Optional for older records. */
  costPaise?: number
  unit: Unit
  stock: number
  stockUnit: Unit
  hsn: string
  active: boolean
  createdVia: "seed" | "voice" | "manual"
  pendingVerification?: boolean
  minimumStock?: number
  reorderLevel?: number
  supplier?: string
  barcode?: string
}

export interface OrderItem {
  allocations?: { code?: string; quantity: number; costPaise?: number }[]
  soldCostPaise?: number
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
  /** Snapshot of the purchase cost in paise for one productUnit. */
  costPaise?: number
  discountPercent: number
  fixedDiscountPaise?: number
  billDiscountPercent?: number
  taxPercent: number
  /** Deterministic line total in paise. */
  lineTotalPaise: number
}

export interface UndoSnapshot {
  label: string
  items: OrderItem[]
  customerName?: string
  customerPhone?: string
  customerEmail?: string
  notes?: string
  priority?: Priority
  status?: OrderStatus
  delivery?: Order["delivery"]
  at: number
}

export interface Order {
  delivery?: "Preparing" | "Dispatched" | "Delivered"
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
  redoHistory?: UndoSnapshot[]
  invoiceId?: string
}

export interface CreditNote {
  id: string
  at: string
  itemIds: string[]
  amountPaise: number
  refundPaise: number
  reason: string
}

export interface Invoice {
  credits?: CreditNote[]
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

export interface Payment {
  reference?: string
  refundFor?: string
  transactionId?: string
  id: string
  invoiceId?: string
  orderId?: string
  customerName: string
  customerPhone?: string
  amountPaise: number
  method: PaymentMethod
  note?: string
  createdAt: string
  createdVia: "manual" | "voice"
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

export interface CustomerContact {
  name: string
  phone?: string
  email?: string
}

export interface StockChange {
  productId?: string
  invoiceId?: string
  reason?: string
  lossPaise?: number
  product: string
  before: number
  after: number
  unit: Unit
  at: string
}

export interface ShopExpense {
  id: string
  description: string
  amountPaise: number
  at: string
}

export interface ShopClosing {
  date: string
  at: string
  openingPaise: number
  receivedPaise: number
  payoutsPaise: number
  countedPaise: number
}

export interface AppState {
  closings?: ShopClosing[]
  customers?: CustomerContact[]
  stockChanges?: StockChange[]
  expenses?: ShopExpense[]
  shop: Shop
  products: Product[]
  orders: Order[]
  activeOrderId: string
  invoices: Invoice[]
  emailEvents: EmailEvent[]
  tasks: PriorityTask[]
  payments: Payment[]
  voiceLogs: VoiceCommandLog[]
  dailySales: DailySalesPoint[]
}

export type DiscountActionKind = "ADD_ITEMS" | "SET_ITEM" | "CLEAR_ITEM" | "SET_FIXED" | "SET_BILL"

/** A discount write captured exactly, so confirmation can re-validate it. */
export interface DiscountLineInput {
  productId: string
  quantity: number
  unit: Unit
  /** Optional explicit price per catalogue unit, in paise. */
  unitPricePaise?: number
  discountPercent: number
}

export interface DiscountPendingAction {
  kind: DiscountActionKind
  orderId: string
  items?: DiscountLineInput[]
  itemId?: string
  productId?: string
  discountPercent?: number
  fixedDiscountPaise?: number
  mergeExisting?: boolean
}

export interface ConfirmationRequest {
  tenders?: {method:PaymentMethod; amountPaise:number}[]
  id: string
  action:
    | "FINALIZE_ORDER"
    | "GENERATE_INVOICE"
    | "SEND_INVOICE"
    | "CANCEL_ORDER"
    | "APPLY_DISCOUNT"
  title: string
  description: string
  destructive: boolean
  orderId?: string
  invoiceId?: string
  email?: string
  discountAction?: DiscountPendingAction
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
  section?: "counter" | "catalogue" | "invoices" | "customers" | "queue" | "dashboard" | "insights" | "settings"
  intent: Intent
  language: Language
  confidence: number
  entities: Record<string, string | number | boolean | undefined>
  productId?: string
  productName?: string
  quantity?: number
  unit?: Unit
  unitPricePaise?: number
  costPaise?: number
  stock?: number
  stockUnit?: Unit
  category?: string
  hsn?: string
  barcode?: string
  minimumStock?: number
  supplier?: string
  aliases?: string[]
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
  addItem?: {
    productId?: string
    productName?: string
    quantity?: number
    unit?: Unit
    unitPricePaise?: number
    discountPercent?: number
  }
  /** Two or more item lines parsed from one atomic add command. */
  items?: {
    productId?: string
    productName?: string
    quantity?: number
    unit?: Unit
    unitPricePaise?: number
    discountPercent?: number
  }[]
  message?: string
  suggestions?: string[]
}
