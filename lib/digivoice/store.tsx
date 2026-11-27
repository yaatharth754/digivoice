"use client"

import * as React from "react"

import {
  buildInvoiceNumber,
  categoryBreakdown,
  clockTime,
  computeBill,
  formatINR,
  formatQty,
  isSale,
  lineTotalPaise,
  pendingByPriority,
  pendingOrders,
  priorityWeight,
  recalculateOrder,
  revenueInPeriod,
  salesInPeriod,
  topProducts,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { parseCommand } from "@/lib/digivoice/parser"
import { createSeedState } from "@/lib/digivoice/seed"
import type {
  AppState,
  CommandOutcome,
  ConfirmationRequest,
  EmailEvent,
  EmailStatus,
  Intent,
  Invoice,
  Language,
  Order,
  OrderItem,
  ParsedCommand,
  Priority,
  PriorityTask,
  Product,
  Unit,
  VoiceCommandLog,
} from "@/lib/digivoice/types"

export type AppView =
  | "dashboard"
  | "counter"
  | "queue"
  | "catalogue"
  | "invoices"
  | "insights"
  | "settings"

export type NoticeTone = "success" | "error" | "info"

export interface AppNotice {
  id: string
  tone: NoticeTone
  message: string
}

export interface ActionResult<T = undefined> {
  ok: boolean
  message: string
  data?: T
}

export interface QueryAnswer {
  answer: string
  sources: string[]
  period: string
}

const STORAGE_KEY = "digivoice.state.v1"
const MAX_ACTIVE_CARTS = 5

let counter = 0
export function uid(prefix = "id") {
  counter += 1
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`
}

export const isActiveCart = (order: Order) =>
  ["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)

export const isEditable = (order: Order | undefined) =>
  Boolean(order && ["DRAFT", "ON_HOLD"].includes(order.status))

export function sortActiveOrders(orders: Order[]) {
  return orders
    .filter(isActiveCart)
    .slice()
    .sort((a, b) => {
      const priority = priorityWeight(a.priority) - priorityWeight(b.priority)
      if (priority !== 0) return priority
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    })
}

function nextOrderCode(orders: Order[]) {
  const max = orders.reduce((value, order) => {
    const match = /ORD-(\d+)/.exec(order.code)
    return match ? Math.max(value, Number(match[1])) : value
  }, 1000)
  return `ORD-${max + 1}`
}

function snapshot(order: Order, label: string): Order {
  return {
    ...order,
    history: [
      ...order.history,
      {
        label,
        items: order.items.map((item) => ({ ...item })),
        at: Date.now(),
      },
    ].slice(-10),
  }
}

function statusRank(status: Order["status"]) {
  return {
    READY: 0,
    PENDING: 1,
    ON_HOLD: 2,
    DRAFT: 3,
    FINALIZED: 4,
    CANCELLED: 5,
  }[status]
}

function periodLabel(period: ParsedCommand["dateRange"]) {
  return {
    today: "Today",
    yesterday: "Yesterday",
    week: "This week",
    month: "This month",
    all: "All time",
  }[period ?? "today"]
}

function invoiceGreeting(order: Order, number: string, shopName: string) {
  return `Namaste ${order.customerName}, thank you for shopping at ${shopName}. Your invoice ${number} is attached.`
}

interface InternalInvoiceResult {
  state: AppState
  invoice?: Invoice
  error?: string
  idempotent?: boolean
}

function createInvoiceFor(state: AppState, orderId: string): InternalInvoiceResult {
  const order = state.orders.find((entry) => entry.id === orderId)
  if (!order) return { state, error: "I couldn't find that order." }

  const existing = state.invoices.find((invoice) => invoice.orderId === order.id)
  if (existing) {
    return { state, invoice: existing, idempotent: true }
  }

  if (order.items.length === 0) {
    return { state, error: "Cannot generate an invoice for an empty order." }
  }

  if (order.status !== "READY" && order.status !== "FINALIZED") {
    return {
      state,
      error: "Mark the order ready before generating an invoice.",
    }
  }

  const now = new Date().toISOString()
  const invoice: Invoice = {
    id: uid("inv"),
    number: buildInvoiceNumber(state.shop.invoicePrefix, state.invoices),
    orderId: order.id,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    items: order.items.map((item) => ({ ...item })),
    subtotalPaise: order.subtotalPaise,
    discountPaise: order.discountPaise,
    taxPaise: order.taxPaise,
    totalPaise: order.totalPaise,
    taxLabel: state.shop.taxLabel,
    taxPercent: state.shop.taxPercent,
    createdAt: now,
    emailStatus: "NOT_SENT",
  }

  return {
    state: {
      ...state,
      invoices: [invoice, ...state.invoices],
      orders: state.orders.map((entry) =>
        entry.id === order.id
          ? {
              ...entry,
              status: "FINALIZED",
              finalizedAt: now,
              updatedAt: now,
              invoiceId: invoice.id,
            }
          : entry
      ),
    },
    invoice,
  }
}

interface InternalEmailResult {
  state: AppState
  event?: EmailEvent
  error?: string
  duplicate?: boolean
}

function sendInvoiceFor(
  state: AppState,
  invoiceId: string,
  recipientInput?: string
): InternalEmailResult {
  const invoice = state.invoices.find((entry) => entry.id === invoiceId)
  if (!invoice) {
    return { state, error: "Generate the invoice first before sending it." }
  }
  const order = state.orders.find((entry) => entry.id === invoice.orderId)
  const recipient = (
    recipientInput ||
    invoice.customerEmail ||
    order?.customerEmail ||
    ""
  )
    .trim()
    .toLowerCase()

  if (!recipient || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient)) {
    return {
      state,
      error:
        "This customer has no email address. Add one to the order before sending.",
    }
  }

  const existing = state.emailEvents.find(
    (event) =>
      event.invoiceId === invoice.id &&
      event.recipient.toLowerCase() === recipient &&
      ["PENDING", "SENT", "DELIVERED"].includes(event.status)
  )
  if (existing) {
    return { state, event: existing, duplicate: true }
  }

  const now = new Date().toISOString()
  const event: EmailEvent = {
    id: uid("em"),
    invoiceId: invoice.id,
    recipient,
    subject: `Invoice ${invoice.number} from ${state.shop.name}`,
    status: "SENT",
    providerId: `demo_${uid("resend")}`,
    at: now,
  }

  return {
    state: {
      ...state,
      emailEvents: [event, ...state.emailEvents],
      invoices: state.invoices.map((entry) =>
        entry.id === invoice.id
          ? { ...entry, emailStatus: "SENT", customerEmail: recipient }
          : entry
      ),
      orders: order
        ? state.orders.map((entry) =>
            entry.id === order.id
              ? { ...entry, customerEmail: recipient }
              : entry
          )
        : state.orders,
    },
    event,
  }
}

function selectFallbackOrder(state: AppState) {
  const nextActive = sortActiveOrders(state.orders)[0]
  return nextActive?.id ?? state.activeOrderId
}

interface DigiVoiceContextValue {
  state: AppState
  hydrated: boolean
  view: AppView
  setView: (view: AppView) => void
  confirmation: ConfirmationRequest | null
  clearConfirmation: () => void
  lastOutcome: CommandOutcome | null
  notice: AppNotice | null
  notify: (message: string, tone?: NoticeTone) => void
  dismissNotice: () => void
  activeOrder?: Order
  activeCarts: Order[]
  todayRevenue: number
  todaySalesCount: number
  pendingCount: number
  requestConfirmation: (
    action: ConfirmationRequest["action"],
    orderId?: string,
    email?: string
  ) => ConfirmationRequest | null
  confirmAction: (approved: boolean) => CommandOutcome | null
  runCommand: (raw: string) => CommandOutcome
  answerQuestion: (question: string) => QueryAnswer
  switchOrder: (orderId: string) => ActionResult
  createOrder: (customerName?: string, email?: string) => ActionResult<Order>
  addItem: (
    productId: string,
    quantity: number,
    unit?: Unit,
    unitPricePaise?: number,
    discountPercent?: number
  ) => ActionResult<Order>
  setItemQuantity: (orderId: string, itemId: string, quantity: number) => ActionResult
  setItemDiscount: (orderId: string, itemId: string, discount: number) => ActionResult
  removeItem: (orderId: string, itemId: string) => ActionResult
  undoOrder: (orderId: string) => ActionResult
  holdOrder: (orderId: string) => ActionResult
  markReady: (orderId: string) => ActionResult
  setPriority: (orderId: string, priority: Priority) => ActionResult
  cancelOrder: (orderId: string) => ActionResult
  generateInvoice: (orderId: string) => ActionResult<Invoice>
  sendInvoiceEmail: (
    invoiceId: string,
    recipient?: string
  ) => ActionResult<EmailEvent>
  updateOrderCustomer: (
    orderId: string,
    patch: { customerName?: string; customerEmail?: string; customerPhone?: string; notes?: string }
  ) => ActionResult
  addTask: (title: string, priority?: Priority) => ActionResult
  toggleTask: (taskId: string) => ActionResult
  removeTask: (taskId: string) => ActionResult
  updateShop: (patch: Partial<AppState["shop"]>) => ActionResult
  addProduct: (product: {
    name: string
    aliases: string[]
    category: string
    price: number
    unit: Unit
    stock: number
    stockUnit: Unit
    hsn: string
  }) => ActionResult<Product>
  updateProduct: (productId: string, patch: Partial<Product>) => ActionResult
  toggleProduct: (productId: string) => ActionResult
  resetDemo: () => void
}

const DigiVoiceContext = React.createContext<DigiVoiceContextValue | null>(null)

export function DigiVoiceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<AppState>(() => createSeedState())
  const stateRef = React.useRef(state)
  const [hydrated, setHydrated] = React.useState(false)
  const [view, setView] = React.useState<AppView>("dashboard")
  const [confirmation, setConfirmation] = React.useState<ConfirmationRequest | null>(null)
  const [lastOutcome, setLastOutcome] = React.useState<CommandOutcome | null>(null)
  const [notice, setNotice] = React.useState<AppNotice | null>(null)

  const commit = React.useCallback((next: AppState) => {
    stateRef.current = next
    setState(next)
  }, [])

  const notify = React.useCallback((message: string, tone: NoticeTone = "info") => {
    setNotice({ id: uid("notice"), tone, message })
  }, [])

  const dismissNotice = React.useCallback(() => setNotice(null), [])

  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored) as { state?: AppState } | AppState
        const candidate =
          parsed && typeof parsed === "object" && "state" in parsed
            ? parsed.state
            : (parsed as AppState)
        if (candidate?.products?.length && candidate?.orders?.length) {
          stateRef.current = candidate
          setState(candidate)
        }
      }
    } catch {
      // A corrupt local snapshot should never stop the counter from opening.
    }
    setHydrated(true)
  }, [])

  React.useEffect(() => {
    if (!hydrated) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ state }))
    } catch {
      // Storage can be full or disabled; the in-memory session still works.
    }
  }, [state, hydrated])

  React.useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4800)
    return () => window.clearTimeout(timer)
  }, [notice])

  const activeOrder = React.useMemo(
    () => state.orders.find((order) => order.id === state.activeOrderId),
    [state.orders, state.activeOrderId]
  )

  const activeCarts = React.useMemo(() => sortActiveOrders(state.orders), [state.orders])

  const todayRevenue = React.useMemo(
    () => revenueInPeriod(state.orders, "today"),
    [state.orders]
  )

  const todaySalesCount = React.useMemo(
    () => salesInPeriod(state.orders, "today").length,
    [state.orders]
  )

  const pendingCount = React.useMemo(() => pendingOrders(state.orders).length, [state.orders])

  const switchOrder = React.useCallback(
    (orderId: string): ActionResult => {
      const order = stateRef.current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "That order no longer exists." }
      commit({ ...stateRef.current, activeOrderId: order.id })
      setView("counter")
      return { ok: true, message: `Opened ${order.customerName}'s cart.` }
    },
    [commit]
  )

  const createOrder = React.useCallback(
    (customerName?: string, email?: string): ActionResult<Order> => {
      const current = stateRef.current
      if (sortActiveOrders(current.orders).length >= MAX_ACTIVE_CARTS) {
        return {
          ok: false,
          message: `You already have ${MAX_ACTIVE_CARTS} active carts. Finalize or cancel one before opening another.`,
        }
      }
      const now = new Date().toISOString()
      const name = customerName?.trim() || `Walk-in ${current.orders.length + 1}`
      const order: Order = {
        id: uid("ord"),
        code: nextOrderCode(current.orders),
        customerName: name,
        customerEmail: email?.trim() || undefined,
        status: "DRAFT",
        priority: "NORMAL",
        items: [],
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
        createdAt: now,
        updatedAt: now,
        history: [],
      }
      commit({
        ...current,
        orders: [order, ...current.orders],
        activeOrderId: order.id,
      })
      setView("counter")
      return { ok: true, message: `Opening a new cart for ${name}.`, data: order }
    },
    [commit]
  )

  const addItem = React.useCallback(
    (
      productId: string,
      quantity: number,
      unit?: Unit,
      unitPricePaise?: number,
      discountPercent = 0
    ): ActionResult<Order> => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === current.activeOrderId)
      if (!order) return { ok: false, message: "Open or create a cart first." }
      if (!isEditable(order)) {
        return {
          ok: false,
          message: `Cannot add items to a ${order.status.toLowerCase()} order.`,
        }
      }
      const product = current.products.find((entry) => entry.id === productId)
      if (!product) return { ok: false, message: "That product is not in the catalogue." }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return { ok: false, message: "Quantity must be greater than zero." }
      }

      const itemUnit = unit ?? product.unit
      const price = unitPricePaise ?? product.pricePaise
      const existing = order.items.find(
        (item) => item.productId === product.id && item.unit === itemUnit
      )

      let items: OrderItem[]
      if (existing) {
        items = order.items.map((item) =>
          item.id === existing.id
            ? {
                ...item,
                quantity: Math.round((item.quantity + quantity) * 1000) / 1000,
                unitPricePaise: price,
                discountPercent,
              }
            : item
        )
      } else {
        items = [
          ...order.items,
          {
            id: uid("oi"),
            productId: product.id,
            name: product.name,
            quantity,
            unit: itemUnit,
            productUnit: product.unit,
            unitPricePaise: price,
            discountPercent,
            taxPercent: current.shop.taxPercent,
            lineTotalPaise: lineTotalPaise(quantity, itemUnit, price, product.unit),
          },
        ]
      }

      const nextOrder = recalculateOrder(
        snapshot({ ...order, items, updatedAt: new Date().toISOString() }, "Add item"),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? nextOrder : entry
        ),
      })
      const stockWarning =
        product.stock <= 0
          ? " Stock is at zero — restock soon."
          : quantity > product.stock
            ? ` Only ${formatQty(product.stock)} ${UNIT_META[product.stockUnit].short} in stock.`
            : ""
      return {
        ok: true,
        message: `Added ${formatQty(quantity)} ${UNIT_META[itemUnit].short} ${product.name}.${stockWarning}`,
        data: nextOrder,
      }
    },
    [commit]
  )

  const setItemQuantity = React.useCallback(
    (orderId: string, itemId: string, quantity: number): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (!isEditable(order)) {
        return { ok: false, message: "Items are locked in this order." }
      }
      const item = order.items.find((entry) => entry.id === itemId)
      if (!item) return { ok: false, message: "Item not found." }
      const items =
        quantity <= 0
          ? order.items.filter((entry) => entry.id !== itemId)
          : order.items.map((entry) =>
              entry.id === itemId
                ? {
                    ...entry,
                    quantity: Math.round(quantity * 1000) / 1000,
                  }
                : entry
            )
      const nextOrder = recalculateOrder(
        snapshot(
          { ...order, items, updatedAt: new Date().toISOString() },
          quantity <= 0 ? "Remove item" : "Change quantity"
        ),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? nextOrder : entry
        ),
      })
      return { ok: true, message: quantity <= 0 ? "Item removed." : "Quantity updated." }
    },
    [commit]
  )

  const setItemDiscount = React.useCallback(
    (orderId: string, itemId: string, discount: number): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (!isEditable(order)) {
        return { ok: false, message: "Items are locked in this order." }
      }
      const value = Math.min(100, Math.max(0, discount))
      const items = order.items.map((entry) =>
        entry.id === itemId ? { ...entry, discountPercent: value } : entry
      )
      const nextOrder = recalculateOrder(
        snapshot(
          { ...order, items, updatedAt: new Date().toISOString() },
          "Change discount"
        ),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? nextOrder : entry
        ),
      })
      return { ok: true, message: `Discount set to ${value}%.` }
    },
    [commit]
  )

  const removeItem = React.useCallback(
    (orderId: string, itemId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (!isEditable(order)) {
        return { ok: false, message: "Items are locked in this order." }
      }
      const item = order.items.find((entry) => entry.id === itemId)
      if (!item) return { ok: false, message: "Item not found." }
      const nextOrder = recalculateOrder(
        snapshot(
          {
            ...order,
            items: order.items.filter((entry) => entry.id !== itemId),
            updatedAt: new Date().toISOString(),
          },
          `Remove ${item.name}`
        ),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? nextOrder : entry
        ),
      })
      return { ok: true, message: `${item.name} removed from the cart.` }
    },
    [commit]
  )

  const undoOrder = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      const last = order.history.at(-1)
      if (!last) return { ok: false, message: "There is nothing to undo in this cart." }
      const restored = recalculateOrder(
        {
          ...order,
          items: last.items.map((item) => ({ ...item })),
          history: order.history.slice(0, -1),
          updatedAt: new Date().toISOString(),
        },
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? restored : entry
        ),
      })
      return { ok: true, message: `Undid “${last.label}”.` }
    },
    [commit]
  )

  const holdOrder = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (!["DRAFT", "ON_HOLD", "READY", "PENDING"].includes(order.status)) {
        return { ok: false, message: "This order can no longer be held." }
      }
      const nextStatus = order.status === "ON_HOLD" ? "DRAFT" : "ON_HOLD"
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id
            ? { ...entry, status: nextStatus, updatedAt: new Date().toISOString() }
            : entry
        ),
      })
      return {
        ok: true,
        message:
          nextStatus === "ON_HOLD"
            ? `${order.customerName}'s cart is on hold.`
            : `${order.customerName}'s cart is active again.`,
      }
    },
    [commit]
  )

  const markReady = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (order.status === "FINALIZED") {
        return { ok: false, message: "This order is already finalized." }
      }
      if (order.items.length === 0) {
        return { ok: false, message: "Cannot finalize an order with no items." }
      }
      if (!["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)) {
        return { ok: false, message: "This order cannot be marked ready." }
      }
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id
            ? {
                ...entry,
                status: "READY",
                updatedAt: new Date().toISOString(),
              }
            : entry
        ),
      })
      return {
        ok: true,
        message: `${order.customerName}'s order is packed and ready for billing.`,
      }
    },
    [commit]
  )

  const setPriority = React.useCallback(
    (orderId: string, priority: Priority): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id
            ? { ...entry, priority, updatedAt: new Date().toISOString() }
            : entry
        ),
      })
      return { ok: true, message: `${order.customerName} marked ${priority}.` }
    },
    [commit]
  )

  const cancelOrder = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (order.invoiceId) {
        return {
          ok: false,
          message: "Cannot cancel an order that already has an invoice.",
        }
      }
      const next: AppState = {
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id
            ? { ...entry, status: "CANCELLED", updatedAt: new Date().toISOString() }
            : entry
        ),
      }
      if (next.activeOrderId === order.id) {
        next.activeOrderId = selectFallbackOrder(next)
      }
      commit(next)
      return { ok: true, message: `${order.customerName}'s order was cancelled.` }
    },
    [commit]
  )

  const generateInvoice = React.useCallback(
    (orderId: string): ActionResult<Invoice> => {
      const result = createInvoiceFor(stateRef.current, orderId)
      if (result.error || !result.invoice) {
        return { ok: false, message: result.error ?? "Could not generate invoice." }
      }
      commit(result.state)
      const reply = result.idempotent
        ? `Invoice ${result.invoice.number} already exists for this order.`
        : `Invoice ${result.invoice.number} generated for ${formatINR(result.invoice.totalPaise)}.`
      return { ok: true, message: reply, data: result.invoice }
    },
    [commit]
  )

  const sendInvoiceEmail = React.useCallback(
    (invoiceId: string, recipient?: string): ActionResult<EmailEvent> => {
      const result = sendInvoiceFor(stateRef.current, invoiceId, recipient)
      if (result.error || !result.event) {
        return { ok: false, message: result.error ?? "Could not send the invoice." }
      }
      commit(result.state)
      const invoice = result.state.invoices.find((entry) => entry.id === invoiceId)
      const message = result.duplicate
        ? `This invoice was already emailed to ${result.event.recipient}.`
        : `Invoice ${invoice?.number ?? ""} sent to ${result.event.recipient}.`
      if (!result.duplicate) {
        const eventId = result.event.id
        const invoiceRef = invoiceId
        window.setTimeout(() => {
          const latest = stateRef.current
          commit({
            ...latest,
            emailEvents: latest.emailEvents.map((event) =>
              event.id === eventId ? { ...event, status: "DELIVERED" } : event
            ),
            invoices: latest.invoices.map((entry) =>
              entry.id === invoiceRef ? { ...entry, emailStatus: "DELIVERED" } : entry
            ),
          })
        }, 2400)
      }
      return { ok: true, message, data: result.event }
    },
    [commit]
  )

  const updateOrderCustomer = React.useCallback(
    (
      orderId: string,
      patch: {
        customerName?: string
        customerEmail?: string
        customerPhone?: string
        notes?: string
      }
    ): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (order.status === "FINALIZED" || order.status === "CANCELLED") {
        return { ok: false, message: "This order is locked." }
      }
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id
            ? { ...entry, ...patch, updatedAt: new Date().toISOString() }
            : entry
        ),
      })
      return { ok: true, message: "Customer details saved." }
    },
    [commit]
  )

  const pushVoiceLog = React.useCallback(
    (log: VoiceCommandLog) => {
      const latest = stateRef.current
      commit({
        ...latest,
        voiceLogs: [log, ...latest.voiceLogs].slice(0, 60),
      })
    },
    [commit]
  )

  const runCommand = React.useCallback(
    (raw: string): CommandOutcome => {
      const current = stateRef.current
      const parsed = parseCommand(raw, {
        products: current.products,
        orders: current.orders,
        activeOrderId: current.activeOrderId,
      })
      const now = new Date().toISOString()
      let next = current
      let outcome: CommandOutcome = {
        ok: false,
        intent: parsed.intent,
        reply: "",
        entities: parsed.entities,
        confidence: parsed.confidence,
        language: parsed.language,
        suggestions: parsed.suggestions,
      }

      const setOutcome = (
        patch: Partial<CommandOutcome> & { reply: string; intent?: Intent }
      ) => {
        outcome = { ...outcome, ...patch }
      }

      const orderById = (id?: string) =>
        next.orders.find((entry) => entry.id === (id ?? next.activeOrderId))
      const editableOrder = (id?: string) => {
        const order = orderById(id)
        if (!order) {
          setOutcome({ ok: false, reply: "Open or create a cart first." })
          return undefined
        }
        if (!isEditable(order)) {
          setOutcome({
            ok: false,
            reply: `Cannot change items in a ${order.status.toLowerCase()} order.`,
            orderId: order.id,
          })
          return undefined
        }
        return order
      }
      const replaceOrder = (updated: Order) => {
        next = {
          ...next,
          orders: next.orders.map((entry) =>
            entry.id === updated.id ? updated : entry
          ),
        }
      }

      switch (parsed.intent) {
        case "CREATE_ORDER": {
          if (sortActiveOrders(next.orders).length >= MAX_ACTIVE_CARTS) {
            setOutcome({
              ok: false,
              reply: `You already have ${MAX_ACTIVE_CARTS} active carts. Finalize or cancel one first.`,
            })
            break
          }
          const createdAt = new Date().toISOString()
          const order: Order = {
            id: uid("ord"),
            code: nextOrderCode(next.orders),
            customerName: parsed.customerName?.trim() || `Walk-in ${next.orders.length + 1}`,
            customerEmail: parsed.email,
            status: "DRAFT",
            priority: parsed.priority ?? "NORMAL",
            items: [],
            subtotalPaise: 0,
            discountPaise: 0,
            taxPaise: 0,
            totalPaise: 0,
            createdAt,
            updatedAt: createdAt,
            history: [],
          }
          next = {
            ...next,
            orders: [order, ...next.orders],
            activeOrderId: order.id,
          }
          setOutcome({
            ok: true,
            reply: `New cart opened for ${order.customerName}. Say “add 2 kg rice” to begin.`,
            orderId: order.id,
          })
          setView("counter")
          break
        }

        case "SWITCH_ORDER": {
          const target = orderById(parsed.orderId)
          if (!target) {
            setOutcome({
              ok: false,
              reply: "I couldn't find that cart. Try a customer name from the order chips.",
            })
            break
          }
          next = { ...next, activeOrderId: target.id }
          setOutcome({
            ok: true,
            reply: `Switched to ${target.customerName}'s cart (${formatINR(target.totalPaise)}).`,
            orderId: target.id,
          })
          break
        }

        case "ADD_ITEM": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          let product = parsed.productId
            ? next.products.find((entry) => entry.id === parsed.productId)
            : undefined
          const quantity = parsed.quantity

          if (quantity === undefined || quantity <= 0) {
            setOutcome({
              ok: false,
              reply: parsed.message ?? "How much should I add?",
              suggestions: parsed.suggestions,
            })
            break
          }

          if (!product && parsed.productName) {
            if (parsed.unitPricePaise === undefined) {
              setOutcome({
                ok: false,
                reply: `What is the price per ${parsed.unit ?? "unit"} for ${parsed.productName}?`,
                suggestions: [
                  `add ${formatQty(quantity)} ${parsed.unit ?? "piece"} ${parsed.productName} at 100 rupees`,
                ],
              })
              break
            }
            const created: Product = {
              id: uid("p"),
              name: parsed.productName
                .split(" ")
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(" "),
              aliases: [parsed.productName],
              category: "Uncategorised",
              pricePaise: parsed.unitPricePaise,
              unit: parsed.unit ?? "piece",
              stock: 0,
              stockUnit: parsed.unit ?? "piece",
              hsn: "—",
              active: true,
              createdVia: "voice",
              pendingVerification: true,
            }
            next = { ...next, products: [created, ...next.products] }
            product = created
          }

          if (!product) {
            setOutcome({
              ok: false,
              reply: "Which product should I add?",
              suggestions: next.products
                .slice(0, 3)
                .map((entry) => `add 1 ${entry.unit} ${entry.name}`),
            })
            break
          }

          const unit = parsed.unit ?? product.unit
          const price = parsed.unitPricePaise ?? product.pricePaise
          const existing = order.items.find(
            (item) => item.productId === product.id && item.unit === unit
          )
          if (existing) {
            setOutcome({
              ok: false,
              reply: `${product.name} is already in the cart at ${formatQty(existing.quantity)} ${UNIT_META[existing.unit].short}. Would you like to update it to ${formatQty(quantity)} ${UNIT_META[unit].short} instead?`,
              suggestions: [
                `update ${product.name} to ${formatQty(quantity)} ${unit}`,
                `remove ${product.name}`,
              ],
              orderId: order.id,
            })
            break
          }

          const item: OrderItem = {
            id: uid("oi"),
            productId: product.id,
            name: product.name,
            quantity,
            unit,
            productUnit: product.unit,
            unitPricePaise: price,
            discountPercent: parsed.discountPercent ?? 0,
            taxPercent: next.shop.taxPercent,
            lineTotalPaise: lineTotalPaise(quantity, unit, price, product.unit),
          }
          const updated = recalculateOrder(
            snapshot(
              {
                ...order,
                items: [...order.items, item],
                updatedAt: new Date().toISOString(),
              },
              `Add ${product.name}`
            ),
            next.shop.taxPercent
          )
          replaceOrder(updated)
          const stockWarning =
            product.stock < quantity
              ? ` Only ${formatQty(product.stock)} ${UNIT_META[product.stockUnit].short} left in stock.`
              : ""
          setOutcome({
            ok: true,
            reply: `Added ${formatQty(quantity)} ${UNIT_META[unit].short} ${product.name} to ${order.customerName}'s cart.${stockWarning}`,
            detail: product.pendingVerification
              ? "New product saved from voice. Verify its category and stock in Catalogue."
              : undefined,
            orderId: order.id,
            entities: { ...parsed.entities, total: updated.totalPaise / 100 },
          })
          break
        }

        case "UPDATE_ITEM":
        case "CORRECT_ACTION": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          const item =
            order.items.find(
              (entry) =>
                (parsed.productId && entry.productId === parsed.productId) ||
                (parsed.productName &&
                  entry.name.toLowerCase() === parsed.productName.toLowerCase())
            ) ?? (parsed.corrections ? order.items.at(-1) : undefined)
          if (!item) {
            setOutcome({
              ok: false,
              reply: "Which item should I change?",
              suggestions: order.items
                .slice(0, 3)
                .map(
                  (entry) =>
                    `change ${entry.name} to ${formatQty(entry.quantity)} ${entry.unit}`
                ),
            })
            break
          }
          const quantity = parsed.quantity ?? item.quantity
          const unit = parsed.unit ?? item.unit
          const price = parsed.unitPricePaise ?? item.unitPricePaise
          if (
            quantity === item.quantity &&
            unit === item.unit &&
            price === item.unitPricePaise &&
            parsed.discountPercent === undefined
          ) {
            setOutcome({
              ok: false,
              reply: `Tell me the new quantity for ${item.name}, for example “change ${item.name} to 2 ${item.unit}”.`,
              suggestions: [
                `change ${item.name} to ${formatQty(item.quantity + 1)} ${item.unit}`,
                `remove ${item.name}`,
              ],
            })
            break
          }
          const updated = recalculateOrder(
            snapshot(
              {
                ...order,
                items: order.items.map((entry) =>
                  entry.id === item.id
                    ? {
                        ...entry,
                        quantity: Math.round(quantity * 1000) / 1000,
                        unit,
                        unitPricePaise: price,
                        discountPercent:
                          parsed.discountPercent ?? entry.discountPercent,
                      }
                    : entry
                ),
                updatedAt: new Date().toISOString(),
              },
              `Update ${item.name}`
            ),
            next.shop.taxPercent
          )
          replaceOrder(updated)
          setOutcome({
            ok: true,
            reply: `Updated ${item.name} to ${formatQty(quantity)} ${UNIT_META[unit].short}. New total ${formatINR(updated.totalPaise)}.`,
            orderId: order.id,
          })
          break
        }

        case "REMOVE_ITEM": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          const item =
            order.items.find(
              (entry) =>
                (parsed.productId && entry.productId === parsed.productId) ||
                (parsed.productName &&
                  entry.name.toLowerCase() === parsed.productName.toLowerCase())
            ) ?? undefined
          if (!item) {
            setOutcome({
              ok: false,
              reply: "Which item should I remove?",
              suggestions: order.items
                .slice(0, 3)
                .map((entry) => `remove ${entry.name}`),
            })
            break
          }
          const updated = recalculateOrder(
            snapshot(
              {
                ...order,
                items: order.items.filter((entry) => entry.id !== item.id),
                updatedAt: new Date().toISOString(),
              },
              `Remove ${item.name}`
            ),
            next.shop.taxPercent
          )
          replaceOrder(updated)
          setOutcome({
            ok: true,
            reply: `Removed ${item.name}. New total ${formatINR(updated.totalPaise)}.`,
            orderId: order.id,
          })
          break
        }

        case "HOLD_ORDER": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no cart to hold." })
            break
          }
          if (!["DRAFT", "ON_HOLD", "READY", "PENDING"].includes(order.status)) {
            setOutcome({ ok: false, reply: "This order can no longer be held." })
            break
          }
          const hold = order.status !== "ON_HOLD"
          replaceOrder({
            ...order,
            status: hold ? "ON_HOLD" : "DRAFT",
            updatedAt: new Date().toISOString(),
          })
          setOutcome({
            ok: true,
            reply: `${order.customerName}'s cart ${hold ? "is on hold" : "is active again"}.`,
            orderId: order.id,
          })
          break
        }

        case "SET_PRIORITY": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "Which order should I reprioritise?" })
            break
          }
          const priority = parsed.priority
          if (!priority) {
            setOutcome({ ok: false, reply: "Which priority — LOW, NORMAL, HIGH or URGENT?" })
            break
          }
          replaceOrder({
            ...order,
            priority,
            updatedAt: new Date().toISOString(),
          })
          setOutcome({
            ok: true,
            reply: `${order.customerName}'s order is now ${priority}.`,
            orderId: order.id,
          })
          break
        }

        case "MARK_READY": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no cart to mark ready." })
            break
          }
          if (order.items.length === 0) {
            setOutcome({ ok: false, reply: "Cannot finalize an order with no items." })
            break
          }
          replaceOrder({
            ...order,
            status: "READY",
            updatedAt: new Date().toISOString(),
          })
          setOutcome({
            ok: true,
            reply: `${order.customerName}'s order is packed and ready for billing.`,
            orderId: order.id,
          })
          break
        }

        case "FINALIZE_ORDER": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no active cart to finalize." })
            break
          }
          const existingInvoice = next.invoices.find(
            (invoice) => invoice.orderId === order.id
          )
          if (existingInvoice) {
            setOutcome({
              ok: true,
              reply: `Order already finalized with invoice ${existingInvoice.number}.`,
              orderId: order.id,
              invoiceId: existingInvoice.id,
            })
            break
          }
          if (order.items.length === 0) {
            setOutcome({ ok: false, reply: "Cannot finalize an order with no items." })
            break
          }
          replaceOrder({
            ...order,
            status: "READY",
            updatedAt: new Date().toISOString(),
          })
          setOutcome({
            ok: true,
            reply: `${order.customerName}'s order is ready. Say “generate invoice” to create the bill.`,
            orderId: order.id,
            entities: { ...parsed.entities, total: order.totalPaise / 100 },
          })
          break
        }

        case "GENERATE_INVOICE": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no order to invoice." })
            break
          }
          const existing = next.invoices.find(
            (invoice) => invoice.orderId === order.id
          )
          if (existing) {
            setOutcome({
              ok: true,
              reply: `Invoice ${existing.number} already exists for this order.`,
              orderId: order.id,
              invoiceId: existing.id,
            })
            break
          }
          if (order.status !== "READY") {
            setOutcome({
              ok: false,
              reply:
                order.status === "FINALIZED"
                  ? "This order is already finalized."
                  : "Mark the order ready before generating an invoice.",
            })
            break
          }
          const confirmationId = uid("confirm")
          const confirmation: ConfirmationRequest = {
            id: confirmationId,
            action: "GENERATE_INVOICE",
            title: `Generate invoice ${next.shop.invoicePrefix} for ${order.customerName}?`,
            description: `${order.items.length} item${order.items.length === 1 ? "" : "s"} · Total ${formatINR(order.totalPaise)}. This locks the order and creates an immutable invoice.`,
            destructive: false,
            orderId: order.id,
          }
          setOutcome({
            ok: false,
            reply: `Please confirm to generate an invoice for ${formatINR(order.totalPaise)}.`,
            confirmation,
            orderId: order.id,
          })
          break
        }

        case "SEND_INVOICE": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no order to email." })
            break
          }
          const invoice = next.invoices.find(
            (entry) => entry.id === order.invoiceId || entry.orderId === order.id
          )
          if (!invoice) {
            setOutcome({
              ok: false,
              reply: "Generate the invoice first before sending it.",
              orderId: order.id,
            })
            break
          }
          const email =
            parsed.email ||
            invoice.customerEmail ||
            order.customerEmail ||
            ""
          if (!email) {
            setOutcome({
              ok: false,
              reply:
                "This customer has no email address. Add one to the order before sending.",
              orderId: order.id,
            })
            break
          }
          const duplicate = next.emailEvents.find(
            (event) =>
              event.invoiceId === invoice.id &&
              event.recipient.toLowerCase() === email.toLowerCase() &&
              ["PENDING", "SENT", "DELIVERED"].includes(event.status)
          )
          if (duplicate) {
            setOutcome({
              ok: true,
              reply: `Invoice ${invoice.number} was already emailed to ${duplicate.recipient}.`,
              orderId: order.id,
              invoiceId: invoice.id,
            })
            break
          }
          const confirmation: ConfirmationRequest = {
            id: uid("confirm"),
            action: "SEND_INVOICE",
            title: `Send ${invoice.number} to ${email}?`,
            description: `The email includes the invoice summary, shop details and grand total ${formatINR(invoice.totalPaise)}.`,
            destructive: false,
            orderId: order.id,
            invoiceId: invoice.id,
            email,
          }
          setOutcome({
            ok: false,
            reply: `Please confirm sending invoice ${invoice.number} to ${email}.`,
            confirmation,
            orderId: order.id,
            invoiceId: invoice.id,
          })
          break
        }

        case "CANCEL_ORDER": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no cart to cancel." })
            break
          }
          if (order.invoiceId) {
            setOutcome({
              ok: false,
              reply: "Cannot cancel an order that already has an invoice.",
            })
            break
          }
          const confirmation: ConfirmationRequest = {
            id: uid("confirm"),
            action: "CANCEL_ORDER",
            title: `Cancel ${order.customerName}'s order?`,
            description: `The cart holds ${order.items.length} item${order.items.length === 1 ? "" : "s"} worth ${formatINR(order.totalPaise)}. This cannot be undone.`,
            destructive: true,
            orderId: order.id,
          }
          setOutcome({
            ok: false,
            reply: `Please confirm cancelling ${order.customerName}'s order.`,
            confirmation,
            orderId: order.id,
          })
          break
        }

        case "UNDO_ACTION": {
          const order = orderById(parsed.orderId)
          if (!order) {
            setOutcome({ ok: false, reply: "There is no cart to undo." })
            break
          }
          const last = order.history.at(-1)
          if (!last) {
            setOutcome({ ok: false, reply: "There is nothing to undo in this cart." })
            break
          }
          const restored = recalculateOrder(
            {
              ...order,
              items: last.items.map((item) => ({ ...item })),
              history: order.history.slice(0, -1),
              updatedAt: new Date().toISOString(),
            },
            next.shop.taxPercent
          )
          replaceOrder(restored)
          setOutcome({
            ok: true,
            reply: `Undid “${last.label}”. Total is now ${formatINR(restored.totalPaise)}.`,
            orderId: order.id,
          })
          break
        }

        case "QUERY_SALES": {
          const answer = buildQueryAnswer(parsed, next)
          setOutcome({
            ok: true,
            reply: answer.answer,
            detail: answer.sources.join(" · "),
          })
          break
        }

        case "LIST_PRODUCTS": {
          const active = next.products.filter((product) => product.active)
          setOutcome({
            ok: true,
            reply: `The catalogue has ${active.length} active products across ${new Set(active.map((product) => product.category)).size} categories. Ask “show top products” for the best sellers.`,
            suggestions: active.slice(0, 3).map((product) => `add 1 ${product.unit} ${product.name}`),
          })
          break
        }

        default: {
          setOutcome({
            ok: false,
            reply: parsed.message ?? "I couldn't understand that command.",
            suggestions: parsed.suggestions,
            intent: "NEEDS_CLARIFICATION",
          })
        }
      }

      if (outcome.confirmation) {
        setConfirmation(outcome.confirmation)
      } else {
        setConfirmation(null)
      }

      const status: VoiceCommandLog["status"] = outcome.confirmation
        ? "AWAITING_CONFIRMATION"
        : outcome.ok
          ? "SUCCESS"
          : outcome.intent === "NEEDS_CLARIFICATION"
            ? "CLARIFICATION"
            : "ERROR"

      const log: VoiceCommandLog = {
        id: uid("vc"),
        raw,
        edited: raw,
        language: parsed.language,
        intent: outcome.intent,
        entities: outcome.entities,
        status,
        result: outcome.reply,
        error: outcome.ok ? undefined : outcome.reply,
        confidence: outcome.confidence,
        at: now,
        orderId: outcome.orderId,
      }

      next = {
        ...next,
        voiceLogs: [log, ...next.voiceLogs].slice(0, 60),
      }

      commit(next)
      setLastOutcome(outcome)
      notify(outcome.reply, outcome.ok ? "success" : outcome.confirmation ? "info" : "error")
      return outcome
    },
    [commit, notify]
  )

  const confirmAction = React.useCallback(
    (approved: boolean): CommandOutcome | null => {
      const pending = confirmation
      if (!pending) return null
      const now = new Date().toISOString()
      let outcome: CommandOutcome = {
        ok: false,
        intent:
          pending.action === "GENERATE_INVOICE"
            ? "GENERATE_INVOICE"
            : pending.action === "SEND_INVOICE"
              ? "SEND_INVOICE"
              : "CANCEL_ORDER",
        reply: "",
        entities: {},
        confidence: 1,
        language: "English",
        orderId: pending.orderId,
        invoiceId: pending.invoiceId,
      }

      if (!approved) {
        outcome = {
          ...outcome,
          ok: false,
          reply: "Action cancelled. Nothing was changed.",
        }
      } else if (pending.action === "GENERATE_INVOICE" && pending.orderId) {
        const result = createInvoiceFor(stateRef.current, pending.orderId)
        if (result.error || !result.invoice) {
          outcome = { ...outcome, ok: false, reply: result.error ?? "Could not generate invoice." }
        } else {
          commit(result.state)
          outcome = {
            ...outcome,
            ok: true,
            reply: `Invoice ${result.invoice.number} generated for ${formatINR(result.invoice.totalPaise)}.`,
            invoiceId: result.invoice.id,
          }
        }
      } else if (pending.action === "SEND_INVOICE" && pending.invoiceId) {
        const result = sendInvoiceFor(
          stateRef.current,
          pending.invoiceId,
          pending.email
        )
        if (result.error || !result.event) {
          outcome = { ...outcome, ok: false, reply: result.error ?? "Could not send invoice." }
        } else {
          commit(result.state)
          outcome = {
            ...outcome,
            ok: true,
            reply: result.duplicate
              ? `Invoice already sent to ${result.event.recipient}.`
              : `Invoice emailed to ${result.event.recipient}.`,
            invoiceId: pending.invoiceId,
          }
          if (!result.duplicate) {
            const eventId = result.event.id
            const invoiceId = pending.invoiceId
            window.setTimeout(() => {
              const latest = stateRef.current
              commit({
                ...latest,
                emailEvents: latest.emailEvents.map((event) =>
                  event.id === eventId ? { ...event, status: "DELIVERED" } : event
                ),
                invoices: latest.invoices.map((entry) =>
                  entry.id === invoiceId ? { ...entry, emailStatus: "DELIVERED" } : entry
                ),
              })
            }, 2400)
          }
        }
      } else if (pending.action === "CANCEL_ORDER" && pending.orderId) {
        const current = stateRef.current
        const order = current.orders.find((entry) => entry.id === pending.orderId)
        if (!order) {
          outcome = { ...outcome, ok: false, reply: "Order not found." }
        } else if (order.invoiceId) {
          outcome = {
            ...outcome,
            ok: false,
            reply: "Cannot cancel an order that already has an invoice.",
          }
        } else {
          const next: AppState = {
            ...current,
            orders: current.orders.map((entry) =>
              entry.id === order.id
                ? {
                    ...entry,
                    status: "CANCELLED",
                    updatedAt: new Date().toISOString(),
                  }
                : entry
            ),
          }
          if (next.activeOrderId === order.id) {
            next.activeOrderId = selectFallbackOrder(next)
          }
          commit(next)
          outcome = {
            ...outcome,
            ok: true,
            reply: `${order.customerName}'s order was cancelled.`,
          }
        }
      }

      const log: VoiceCommandLog = {
        id: uid("vc"),
        raw: approved ? "confirm" : "cancel",
        language: "English",
        intent: outcome.intent,
        entities: { action: pending.action },
        status: outcome.ok ? "SUCCESS" : "ERROR",
        result: outcome.reply,
        error: outcome.ok ? undefined : outcome.reply,
        confidence: 1,
        at: now,
        orderId: outcome.orderId,
      }

      commit({
        ...stateRef.current,
        voiceLogs: [log, ...stateRef.current.voiceLogs].slice(0, 60),
      })
      setLastOutcome(outcome)
      setConfirmation(null)
      notify(outcome.reply, outcome.ok ? "success" : "info")
      return outcome
    },
    [commit, confirmation, notify]
  )

  const requestConfirmation = React.useCallback(
    (
      action: ConfirmationRequest["action"],
      orderId?: string,
      email?: string
    ): ConfirmationRequest | null => {
      const current = stateRef.current
      const order = current.orders.find(
        (entry) => entry.id === (orderId ?? current.activeOrderId)
      )
      if (!order) {
        notify("Open an order first.", "error")
        return null
      }
      let confirmation: ConfirmationRequest | null = null
      if (action === "GENERATE_INVOICE") {
        const existing = current.invoices.find((invoice) => invoice.orderId === order.id)
        if (existing) {
          notify(`Invoice ${existing.number} already exists for this order.`, "info")
          return null
        }
        if (order.status !== "READY") {
          notify("Mark the order ready before generating an invoice.", "error")
          return null
        }
        confirmation = {
          id: uid("confirm"),
          action,
          title: `Generate invoice for ${order.customerName}?`,
          description: `${order.items.length} items · Total ${formatINR(order.totalPaise)}. This creates an immutable invoice.`,
          destructive: false,
          orderId: order.id,
        }
      } else if (action === "SEND_INVOICE") {
        const invoice = current.invoices.find(
          (entry) => entry.id === order.invoiceId || entry.orderId === order.id
        )
        if (!invoice) {
          notify("Generate the invoice first.", "error")
          return null
        }
        const recipient = email || invoice.customerEmail || order.customerEmail
        if (!recipient) {
          notify("Add a customer email before sending the invoice.", "error")
          return null
        }
        confirmation = {
          id: uid("confirm"),
          action,
          title: `Send ${invoice.number} to ${recipient}?`,
          description: `The customer receives the invoice summary and a copy for their records.`,
          destructive: false,
          orderId: order.id,
          invoiceId: invoice.id,
          email: recipient,
        }
      } else {
        if (order.invoiceId) {
          notify("Cannot cancel an order that already has an invoice.", "error")
          return null
        }
        confirmation = {
          id: uid("confirm"),
          action,
          title: `Cancel ${order.customerName}'s order?`,
          description: `${order.items.length} items worth ${formatINR(order.totalPaise)} will be discarded.`,
          destructive: true,
          orderId: order.id,
        }
      }
      setConfirmation(confirmation)
      return confirmation
    },
    [notify]
  )

  const answerQuestion = React.useCallback(
    (question: string, sourceState?: AppState): QueryAnswer => {
      const current = sourceState ?? stateRef.current
      const parsed = parseCommand(question, {
        products: current.products,
        orders: current.orders,
        activeOrderId: current.activeOrderId,
      })
      return buildQueryAnswer(parsed, current)
    },
    []
  )

  const addTask = React.useCallback(
    (title: string, priority: Priority = "NORMAL"): ActionResult => {
      if (!title.trim()) return { ok: false, message: "Give the task a title." }
      const task: PriorityTask = {
        id: uid("task"),
        title: title.trim(),
        priority,
        done: false,
        createdAt: new Date().toISOString(),
      }
      commit({ ...stateRef.current, tasks: [task, ...stateRef.current.tasks] })
      return { ok: true, message: "Task added to the priority queue." }
    },
    [commit]
  )

  const toggleTask = React.useCallback(
    (taskId: string): ActionResult => {
      const current = stateRef.current
      const task = current.tasks.find((entry) => entry.id === taskId)
      if (!task) return { ok: false, message: "Task not found." }
      commit({
        ...current,
        tasks: current.tasks.map((entry) =>
          entry.id === taskId ? { ...entry, done: !entry.done } : entry
        ),
      })
      return { ok: true, message: task.done ? "Task reopened." : "Task done." }
    },
    [commit]
  )

  const removeTask = React.useCallback(
    (taskId: string): ActionResult => {
      commit({
        ...stateRef.current,
        tasks: stateRef.current.tasks.filter((entry) => entry.id !== taskId),
      })
      return { ok: true, message: "Task removed." }
    },
    [commit]
  )

  const updateShop = React.useCallback(
    (patch: Partial<AppState["shop"]>): ActionResult => {
      commit({
        ...stateRef.current,
        shop: { ...stateRef.current.shop, ...patch },
      })
      return { ok: true, message: "Shop settings saved." }
    },
    [commit]
  )

  const addProduct = React.useCallback(
    (input: {
      name: string
      aliases: string[]
      category: string
      price: number
      unit: Unit
      stock: number
      stockUnit: Unit
      hsn: string
    }): ActionResult<Product> => {
      if (!input.name.trim()) return { ok: false, message: "Product name is required." }
      if (!Number.isFinite(input.price) || input.price < 0) {
        return { ok: false, message: "Enter a valid price." }
      }
      const product: Product = {
        id: uid("p"),
        name: input.name.trim(),
        aliases: input.aliases.map((alias) => alias.trim()).filter(Boolean),
        category: input.category.trim() || "Uncategorised",
        pricePaise: Math.round(input.price * 100),
        unit: input.unit,
        stock: Math.max(0, input.stock),
        stockUnit: input.stockUnit,
        hsn: input.hsn.trim() || "—",
        active: true,
        createdVia: "manual",
      }
      commit({
        ...stateRef.current,
        products: [product, ...stateRef.current.products],
      })
      return { ok: true, message: `${product.name} added to the catalogue.`, data: product }
    },
    [commit]
  )

  const updateProduct = React.useCallback(
    (productId: string, patch: Partial<Product>): ActionResult => {
      const current = stateRef.current
      if (!current.products.some((product) => product.id === productId)) {
        return { ok: false, message: "Product not found." }
      }
      commit({
        ...current,
        products: current.products.map((product) =>
          product.id === productId ? { ...product, ...patch } : product
        ),
      })
      return { ok: true, message: "Product updated." }
    },
    [commit]
  )

  const toggleProduct = React.useCallback(
    (productId: string): ActionResult => {
      const current = stateRef.current
      const product = current.products.find((entry) => entry.id === productId)
      if (!product) return { ok: false, message: "Product not found." }
      commit({
        ...current,
        products: current.products.map((entry) =>
          entry.id === productId ? { ...entry, active: !entry.active } : entry
        ),
      })
      return {
        ok: true,
        message: `${product.name} ${product.active ? "hidden from" : "visible in"} the catalogue.`,
      }
    },
    [commit]
  )

  const resetDemo = React.useCallback(() => {
    const seeded = createSeedState()
    commit(seeded)
    setConfirmation(null)
    setLastOutcome(null)
    setView("dashboard")
    notify("Demo shop reset with fresh orders and invoices.", "success")
  }, [commit, notify])

  const value = React.useMemo<DigiVoiceContextValue>(
    () => ({
      state,
      hydrated,
      view,
      setView,
      confirmation,
      clearConfirmation: () => setConfirmation(null),
      lastOutcome,
      notice,
      notify,
      dismissNotice,
      activeOrder,
      activeCarts,
      todayRevenue,
      todaySalesCount,
      pendingCount,
      requestConfirmation,
      confirmAction,
      runCommand,
      answerQuestion,
      switchOrder,
      createOrder,
      addItem,
      setItemQuantity,
      setItemDiscount,
      removeItem,
      undoOrder,
      holdOrder,
      markReady,
      setPriority,
      cancelOrder,
      generateInvoice,
      sendInvoiceEmail,
      updateOrderCustomer,
      addTask,
      toggleTask,
      removeTask,
      updateShop,
      addProduct,
      updateProduct,
      toggleProduct,
      resetDemo,
    }),
    [
      state,
      hydrated,
      view,
      confirmation,
      lastOutcome,
      notice,
      notify,
      dismissNotice,
      activeOrder,
      activeCarts,
      todayRevenue,
      todaySalesCount,
      pendingCount,
      requestConfirmation,
      confirmAction,
      runCommand,
      answerQuestion,
      switchOrder,
      createOrder,
      addItem,
      setItemQuantity,
      setItemDiscount,
      removeItem,
      undoOrder,
      holdOrder,
      markReady,
      setPriority,
      cancelOrder,
      generateInvoice,
      sendInvoiceEmail,
      updateOrderCustomer,
      addTask,
      toggleTask,
      removeTask,
      updateShop,
      addProduct,
      updateProduct,
      toggleProduct,
      resetDemo,
    ]
  )

  return <DigiVoiceContext.Provider value={value}>{children}</DigiVoiceContext.Provider>
}

export function useDigiVoice() {
  const context = React.useContext(DigiVoiceContext)
  if (!context) throw new Error("useDigiVoice must be used inside DigiVoiceProvider")
  return context
}

function buildQueryAnswer(parsed: ParsedCommand, state: AppState): QueryAnswer {
  const period = parsed.dateRange ?? "today"
  const label = periodLabel(period)
  const sales = salesInPeriod(state.orders, period)
  const revenue = revenueInPeriod(state.orders, period)
  const pending = pendingOrders(state.orders)
  const sources = ["Finalized orders ledger", "Invoice register", "Catalogue"]

  const normalized = JSON.stringify(parsed.entities).toLowerCase()
  let queryType = parsed.queryType
  if (!queryType) {
    if (normalized.includes("top") || normalized.includes("best")) queryType = "top-products"
    else if (normalized.includes("pending")) queryType = "pending"
    else if (normalized.includes("order")) queryType = "orders"
    else queryType = "revenue"
  }

  if (queryType === "top-products") {
    const top = topProducts(state.orders, period, 5)
    if (top.length === 0) {
      return {
        answer: `No finalized sales found for ${label.toLowerCase()}.`,
        sources,
        period: label,
      }
    }
    return {
      answer: `Top sellers for ${label.toLowerCase()}:\n${top
        .map(
          (product, index) =>
            `${index + 1}. ${product.name} — ${formatQty(product.quantity)} ${UNIT_META[product.unit].short} · ${formatINR(product.revenuePaise)}`
        )
        .join("\n")}`,
      sources,
      period: label,
    }
  }

  if (queryType === "pending") {
    const byPriority = pendingByPriority(state.orders)
    const oldest = pending
      .slice()
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      )[0]
    return {
      answer: `There are ${pending.length} active orders. URGENT ${byPriority.URGENT}, HIGH ${byPriority.HIGH}, NORMAL ${byPriority.NORMAL}, LOW ${byPriority.LOW}.${
        oldest
          ? ` The oldest is ${oldest.customerName} (${oldest.code}) waiting since ${clockTime(oldest.createdAt)}.`
          : ""
      }`,
      sources,
      period: "Live queue",
    }
  }

  if (queryType === "orders") {
    return {
      answer: `${label} has ${sales.length} finalized order${sales.length === 1 ? "" : "s"} worth ${formatINR(revenue)}.${
        sales.length > 0
          ? ` The average bill is ${formatINR(Math.round(revenue / sales.length))}.`
          : ""
      }`,
      sources,
      period: label,
    }
  }

  if (queryType === "product") {
    const queryName = parsed.queryProduct ?? String(parsed.entities.product ?? "")
    const product =
      state.products.find(
        (entry) => entry.name.toLowerCase() === queryName.toLowerCase()
      ) ??
      state.products.find((entry) =>
        entry.aliases.some((alias) =>
          queryName.toLowerCase().includes(alias.toLowerCase())
        )
      )
    if (!product) {
      return {
        answer: `I couldn't find “${queryName}” in the catalogue.`,
        sources,
        period: label,
      }
    }
    let quantity = 0
    let amount = 0
    for (const order of sales) {
      for (const item of order.items) {
        if (item.productId === product.id) {
          quantity += item.quantity
          amount += item.lineTotalPaise
        }
      }
    }
    return {
      answer: `${product.name} sold ${formatQty(quantity)} ${UNIT_META[product.unit].short} for ${formatINR(amount)} ${label.toLowerCase()}. Current price is ${formatINR(product.pricePaise)} per ${UNIT_META[product.unit].short}, with ${formatQty(product.stock)} ${UNIT_META[product.stockUnit].short} in stock.`,
      sources,
      period: label,
    }
  }

  if (queryType === "category") {
    const categories = categoryBreakdown(state.products, state.orders, period)
    const wanted = parsed.queryCategory ?? ""
    const match = categories.find((entry) =>
      entry.name.toLowerCase().includes(wanted.toLowerCase())
    )
    return {
      answer: match
        ? `${match.name} brought in ${formatINR(Math.round(match.amount * 100))} ${label.toLowerCase()} across finalized orders.`
        : `${label} category mix: ${categories
            .slice(0, 4)
            .map((entry) => `${entry.name} ${formatINR(Math.round(entry.amount * 100))}`)
            .join(" · ")}`,
      sources,
      period: label,
    }
  }

  return {
    answer: `${label} revenue is ${formatINR(revenue)} from ${sales.length} finalized order${sales.length === 1 ? "" : "s"}. ${
      sales.length > 0
        ? `The average bill is ${formatINR(Math.round(revenue / sales.length))}. `
        : ""
    }${pending.length} order${pending.length === 1 ? " is" : "s are"} still open.`,
    sources,
    period: label,
  }
}

export { isSale }
