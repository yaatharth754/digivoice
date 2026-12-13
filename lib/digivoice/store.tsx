"use client"

import * as React from "react"
import Link from "next/link"
import { planButlerTurn } from "@/lib/digi-ai/butler-turn"
import { recognizeButler } from "@/lib/digi-ai/butler-knowledge"
import { dateKeyInIst } from "@/lib/digi-ai/periods"
import { matchDeliveryReport } from "./delivery"
import { downloadFile } from "./invoice-file"
import { invoiceGmailUrl } from "./gmail"

import {

  dailyLedger, billedLine, dayKey,
  categoryBreakdown,
  clockTime,
  normalizeCustomerName,
  customerKey,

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
  areUnitsCompatible,
  convertQuantity,
} from "@/lib/digivoice/billing"
import { detectLanguage, parseCommand } from "@/lib/digivoice/parser"
import {
  applyDiscountAction,
  formatPercent,
  requiresDiscountConfirmation,
  STANDARD_DISCOUNT_LIMIT_PERCENT,
  validateDiscountPercent,
} from "@/lib/digivoice/discounts"
import {
  buildCustomerProfiles,
  buildRepeatLines,
  type CustomerProfile,
} from "@/lib/digivoice/customer-360"
import { normalizeAppState } from "@/lib/digivoice/normalize"
import { createSeedState } from "@/lib/digivoice/seed"
import type {
  AppState,
  CommandOutcome,
  ConfirmationRequest,
  DiscountLineInput,
  ShopClosing,
  DiscountPendingAction,
  Intent,
  Invoice,
  Order,
  OrderItem,
  ParsedCommand,
  Payment,
  PaymentMethod,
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
  | "customers"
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


let counter = 0
export function uid(prefix = "id") {
  counter += 1
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`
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

export { nextOrderCode } from "./billing"
import { nextOrderCode } from "./billing"

function cloneSnapshotItems(items: OrderItem[]): OrderItem[] {
  return items.map((item) => ({
    ...item,
    ...(item.allocations
      ? { allocations: item.allocations.map((entry) => ({ ...entry })) }
      : {}),
  }))
}

function captureSnapshot(order: Order, label: string): Order["history"][number] {
  return {
    label,
    items: cloneSnapshotItems(order.items),
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    notes: order.notes,
    priority: order.priority,
    status: order.status,
    delivery: order.delivery,
    at: Date.now(),
  }
}

function snapshot(previous: Order, order: Order, label: string): Order {
  return {
    ...order,
    history: [...order.history, captureSnapshot(previous, label)].slice(-10),
    redoHistory: [],
  }
}

function applySnapshotEntry(
  order: Order,
  entry: Order["history"][number],
  taxPercent: number
): Order {
  return recalculateOrder(
    {
      ...order,
      items: cloneSnapshotItems(entry.items),
      ...(entry.customerName !== undefined ? { customerName: entry.customerName } : {}),
      ...(entry.customerPhone !== undefined ? { customerPhone: entry.customerPhone } : {}),
      ...(entry.customerEmail !== undefined ? { customerEmail: entry.customerEmail } : {}),
      ...(entry.notes !== undefined ? { notes: entry.notes } : {}),
      ...(entry.priority !== undefined ? { priority: entry.priority } : {}),
      ...(entry.status !== undefined ? { status: entry.status } : {}),
      ...(entry.delivery !== undefined ? { delivery: entry.delivery } : {}),
      updatedAt: new Date().toISOString(),
    },
    taxPercent
  )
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

import {createInvoiceFor,collect,validProduct,available,type Tender} from './transactions'

function selectFallbackOrder(state: AppState) {
  const nextActive = sortActiveOrders(state.orders)[0]
  return nextActive?.id ?? state.activeOrderId
}

interface DigiVoiceContextValue {
  shared: boolean
  state: AppState
  historyKey: string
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
  customers: CustomerProfile[]
  registerCustomer: (name: string) => ActionResult
  clearCart: (orderId: string) => ActionResult
  applyCartDiscount: (action: DiscountPendingAction) => ActionResult
  recordExpense: (description: string, amountPaise: number) => ActionResult
  closeDay: (closing: ShopClosing) => ActionResult
  repeatOrder: (invoiceId: string) => ActionResult<Order>
  todayRevenue: number
  todaySalesCount: number
  pendingCount: number
  requestConfirmation: (
    action: ConfirmationRequest["action"],
    orderId?: string,
    email?: string,tenders?: Tender[]
  ) => ConfirmationRequest | null
  confirmAction: (approved: boolean,tenders?:Tender[]) => Promise<CommandOutcome | null>
  runCommand: (raw: string, original?: string) => CommandOutcome
  answerQuestion: (question: string) => QueryAnswer
  switchOrder: (orderId: string) => ActionResult
  createOrder: (customerName?: string, email?: string, phone?: string, reuse?: boolean) => ActionResult<Order>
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
  redoOrder: (orderId: string) => ActionResult
  holdOrder: (orderId: string) => ActionResult
  markPending: (orderId: string) => ActionResult
  resumeOrder: (orderId: string) => ActionResult
  markReady: (orderId: string) => ActionResult
  setPriority: (orderId: string, priority: Priority) => ActionResult
  cancelOrder: (orderId: string) => ActionResult
  generateInvoice: (orderId: string) => ActionResult<Invoice>
  importDeliveryReport: (invoiceId: string, report: string) => ActionResult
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
    cost?: number
    unit: Unit
    stock: number
    stockUnit: Unit
    hsn: string
    minimumStock?: number
    reorderLevel?: number
    supplier?: string
    barcode?: string
  }) => ActionResult<Product>
  updateProduct: (productId: string, patch: Partial<Product>) => ActionResult
  toggleProduct: (productId: string) => ActionResult
  transact: (apply:(state:AppState)=>AppState,message:string)=>ActionResult
  recordPayment: (input: {
    customerName: string
    customerPhone?: string
    amount: number
    method: PaymentMethod
    invoiceId?: string
    note?: string
    createdVia?: Payment["createdVia"]
  }) => ActionResult<Payment>
  /** Current saved workspace revision for optimistic tool writes. */
  getWorkspaceRevision: () => number
  getWorkspaceSnapshot: () => AppState
  waitForWorkspaceSave: () => Promise<boolean>
  /** Adopt a snapshot already saved by the authenticated tool API. */
  adoptWorkspace: (revision: number, snapshot: AppState) => void
  resetDemo: () => void
}

const DigiVoiceContext = React.createContext<DigiVoiceContextValue | null>(null)

export function DigiVoiceProvider({ children, shared = false, storageKey = STORAGE_KEY }: { children: React.ReactNode; shared?: boolean; storageKey?: string }) {
  const [state, setState] = React.useState<AppState>(() => normalizeAppState(createSeedState()))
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

  const localSnapshot = React.useRef<string | null>(null)
  const [historyKey, setHistoryKey] = React.useState(shared ? "" : "digivoice.history." + storageKey)
  const workspaceOwner = React.useRef<string | null>(null)
  const revision = React.useRef(0)
  const saved = React.useRef<AppState | null>(null)
  const saving = React.useRef(false)
  const [storageError, setStorageError] = React.useState("")
  const [retry, setRetry] = React.useState(0)
  React.useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        if (shared) {
          const response = await fetch("/api/workspace", { cache: "no-store" })
          if (response.status === 401) throw new Error("Sign in again to open your shop.")
          if (!response.ok) {
            const { error } = await response.json().catch(() => ({}))
            throw new Error(error ?? "Shared storage could not be opened. Check the database connection.")
          }
          const data = await response.json()
          const blank = createSeedState()
          const next = normalizeAppState(data.snapshot ?? { ...blank, products: blank.products.map(p => ({...p, stock: 0})), orders: [], invoices: [], tasks: [], payments: [], voiceLogs: [],
            dailySales: [], emailEvents: [], activeOrderId: "", shop: { ...blank.shop, name: "My shop", ownerName: "Owner", notes: "", avatarSeed: "Owner:0", address: "", email: "", phone: "", gstin: "", upiId: "" } })
          if (cancelled) return
          workspaceOwner.current = data.owner ?? null
          if (data.owner) setHistoryKey("digivoice.history.owner." + data.owner)
          revision.current = data.revision
          saved.current = next
          commit(next)
        } else {
          const stored = localStorage.getItem(storageKey)
          localSnapshot.current = stored
          if (stored) {
            const parsed = JSON.parse(stored)
            const candidate = parsed.state ?? parsed
            if (!candidate.shop || !Array.isArray(candidate.orders) || !Array.isArray(candidate.products)) throw new Error("The saved workspace is unreadable.")
            commit(normalizeAppState(candidate))
          }
        }
        if (!cancelled) setHydrated(true)
      } catch (error) {
        if (!cancelled) setStorageError(error instanceof Error ? error.message : "Could not load shop records.")
      }
    }
    void load()
    return () => { cancelled = true }
  }, [shared, commit, storageKey])

  React.useEffect(() => {
    if (!hydrated || storageError || saving.current || saved.current === state) return
    if (!shared) {
      try {
        if (localStorage.getItem(storageKey) !== localSnapshot.current) throw new Error("Another device or tab saved first. Export your unsaved changes, then reload.")
        const snapshot = JSON.stringify({ state })
        localStorage.setItem(storageKey, snapshot)
        localSnapshot.current = snapshot
        saved.current = state
      } catch (error) {
        const message = error instanceof Error && error.message.startsWith("Another device") ? error.message : "Browser storage is full or unavailable. Export your unsaved records before leaving."
        queueMicrotask(() => setStorageError(message))
      }
      return
    }
    async function save() {
      saving.current = true
      try {
        while (saved.current !== stateRef.current) {
          const snapshot = stateRef.current
          const response = await fetch("/api/workspace", { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ revision: revision.current, snapshot, owner: workspaceOwner.current }) })
          if (response.status === 401) throw new Error("Sign in again. Export your unsaved changes before leaving.")
          if (response.status === 409) throw new Error("Another device saved first. Export your unsaved changes, then reload the latest records.")
          if (!response.ok) throw new Error("Could not save to the database. Check the connection and retry.")
          revision.current = (await response.json()).revision
          saved.current = snapshot
        }
      } catch (error) { setStorageError(error instanceof Error ? error.message : "Could not save records.") }
      finally { saving.current = false }
    }
    void save()
  }, [state, hydrated, shared, retry, storageError, storageKey])

  React.useEffect(() => {
    if (!shared || !hydrated || storageError) return
    let cancelled = false
    const refresh = async () => {
      if (document.hidden || saving.current || saved.current !== stateRef.current) return
      try {
        const response = await fetch("/api/workspace", { cache: "no-store" })
        if (!response.ok) return
        const data = await response.json()
        if (cancelled || saving.current || saved.current !== stateRef.current) return
        if ((data.owner ?? null) !== workspaceOwner.current) { location.reload(); return }
        if (data.revision <= revision.current) return
        revision.current = data.revision
        const normalized = normalizeAppState(data.snapshot)
        saved.current = normalized
        commit(normalized)
      } catch { /* The next save or refresh retries the connection. */ }
    }
    window.addEventListener("focus", refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => { cancelled = true; window.removeEventListener("focus", refresh); window.clearInterval(timer) }
  }, [shared, hydrated, storageError, commit])

  React.useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hydrated && saved.current !== stateRef.current) event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [hydrated])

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
    (customerName?: string, email?: string, phone?: string, reuse = false): ActionResult<Order> => {
      const current = stateRef.current
      if (reuse && customerName) {
        const matches = sortActiveOrders(current.orders).filter(order =>
          customerKey(order.customerName,order.customerPhone) === customerKey(customerName,phone))
        if (matches.length > 1) return {ok:false,message:"Please select a cart by order code."}
        if (matches.length === 1) {
          commit({...current,activeOrderId:matches[0].id})
          setView("counter")
          return {ok:true,message:"Cart selected.",data:matches[0]}
        }
      }
      if (sortActiveOrders(current.orders).length >= (current.shop.maxActiveCarts ?? 5)) {
        return {
          ok: false,
          message: `You already have ${current.shop.maxActiveCarts ?? 5} active carts. Finalize or cancel one before opening another.`,
        }
      }
      const now = new Date().toISOString()
      const name = customerName?.trim() || `Walk-in ${current.orders.length + 1}`
      const order: Order = {
        id: uid("ord"),
        code: nextOrderCode(current.orders),
        customerName: name,
        customerEmail: email?.trim() || undefined,
        customerPhone: phone?.trim() || undefined,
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

      if (!product.active) return { ok: false, message: "This product is inactive." }
      const itemUnit = unit ?? product.unit
      if (!areUnitsCompatible(itemUnit, product.unit)) {
        return { ok: false, message: "Choose a compatible measurement unit." }
      }
      const existing =
        order.items.find(
          (item) => item.productId === product.id && item.unit === itemUnit
        ) ??
        order.items.find(
          (item) =>
            item.productId === product.id &&
            areUnitsCompatible(itemUnit, item.unit)
        )

      let items: OrderItem[]
      let resolvedUnit = itemUnit
      if (existing) {
        const addedQty = convertQuantity(quantity, itemUnit, existing.unit)
        if (addedQty === undefined) {
          return { ok: false, message: "Choose a compatible measurement unit." }
        }
        resolvedUnit = existing.unit
        const price = unitPricePaise ?? existing.unitPricePaise
        const mergedDiscount = discountPercent > 0 ? discountPercent : existing.discountPercent
        items = order.items.map((item) =>
          item.id === existing.id
            ? {
                ...item,
                quantity: Math.round((item.quantity + addedQty) * 1000) / 1000,
                unitPricePaise: price,
                costPaise: product.costPaise ?? item.costPaise,
                discountPercent: mergedDiscount,
              }
            : item
        )
      } else {
        const price = unitPricePaise ?? product.pricePaise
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
            costPaise: product.costPaise,
            discountPercent,
            taxPercent: current.shop.taxPercent,
            lineTotalPaise: lineTotalPaise(quantity, itemUnit, price, product.unit),
          },
        ]
      }

      const nextOrder = recalculateOrder(
        snapshot(order, { ...order, items, updatedAt: new Date().toISOString() }, "Add item"),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? nextOrder : entry
        ),
      })
      const stockWarning =
        available(product) <= 0
          ? " Stock is at zero — restock soon."
          : nextOrder.items.filter(i=>i.productId===product.id).reduce((sum,i)=>sum+i.quantity*UNIT_META[i.unit].factor,0)>available(product)*UNIT_META[product.stockUnit].factor
            ? ` Only ${formatQty(available(product))} ${UNIT_META[product.stockUnit].short} in stock.`
            : ""
      return {
        ok: true,
        message: `Added ${formatQty(quantity)} ${UNIT_META[itemUnit].short} ${product.name}.${resolvedUnit !== itemUnit ? "" : ""}${stockWarning}`,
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
      if (!Number.isFinite(quantity) || quantity < 0) {
        return { ok: false, message: "Quantity cannot be negative." }
      }
      const items =
        quantity === 0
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
        snapshot(order,
          { ...order, items, updatedAt: new Date().toISOString() },
          quantity === 0 ? "Remove item" : "Change quantity"
        ),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? nextOrder : entry
        ),
      })
      return { ok: true, message: quantity === 0 ? "Item removed." : "Quantity updated." }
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
      const item = order.items.find((entry) => entry.id === itemId)
      if (!item) return { ok: false, message: "Item not found." }
      const checked = validateDiscountPercent(discount, { allowZero: true })
      if (!checked.ok) return { ok: false, message: checked.message }
      if (requiresDiscountConfirmation(checked.percent)) {
        setConfirmation({
          id: uid("confirm"),
          action: "APPLY_DISCOUNT",
          title: `Set ${item.name} discount to ${formatPercent(checked.percent)}?`,
          description: `That is ${formatPercent(checked.percent)} off ${item.name}, above the usual ${STANDARD_DISCOUNT_LIMIT_PERCENT}% limit. Confirm to update the line.`,
          destructive: false,
          orderId: order.id,
          discountAction: {
            kind: "SET_ITEM",
            orderId: order.id,
            itemId: item.id,
            discountPercent: checked.percent,
          },
        })
        return {
          ok: false,
          message: `Confirm the ${formatPercent(checked.percent)} discount on ${item.name}.`,
        }
      }
      const value = checked.percent
      const items = order.items.map((entry) =>
        entry.id === itemId ? { ...entry, discountPercent: value, fixedDiscountPaise: undefined } : entry
      )
      const nextOrder = recalculateOrder(
        snapshot(order,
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
        snapshot(order,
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
      if (!isActiveCart(order) || order.invoiceId) {
        return { ok: false, message: "This cart is locked." }
      }
      const last = order.history.at(-1)
      if (!last) return { ok: false, message: "There is nothing to undo in this cart." }
      const redoEntry = captureSnapshot(order, last.label)
      const restored = applySnapshotEntry(
        {
          ...order,
          history: order.history.slice(0, -1),
          redoHistory: [...(order.redoHistory ?? []), redoEntry].slice(-10),
        },
        last,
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

  const redoOrder = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (!isActiveCart(order) || order.invoiceId) {
        return { ok: false, message: "This cart is locked." }
      }
      const nextRedo = order.redoHistory?.at(-1)
      if (!nextRedo) return { ok: false, message: "There is nothing to redo in this cart." }
      const undoEntry = captureSnapshot(order, nextRedo.label)
      const restored = applySnapshotEntry(
        {
          ...order,
          history: [...order.history, undoEntry].slice(-10),
          redoHistory: (order.redoHistory ?? []).slice(0, -1),
        },
        nextRedo,
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? restored : entry
        ),
      })
      return { ok: true, message: `Redid “${nextRedo.label}”.` }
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
      const updated = snapshot(
        order,
        { ...order, status: nextStatus, updatedAt: new Date().toISOString() },
        nextStatus === "ON_HOLD" ? "Hold cart" : "Resume cart"
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? updated : entry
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

  const markPending = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order || !isActiveCart(order)) {
        return { ok: false, message: "Choose an active cart." }
      }
      const updated = snapshot(
        order,
        { ...order, status: "PENDING", updatedAt: new Date().toISOString() },
        "Mark pending"
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? updated : entry
        ),
      })
      return { ok: true, message: `${order.customerName}'s cart is now pending.` }
    },
    [commit]
  )

  const resumeOrder = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order || !isActiveCart(order)) {
        return { ok: false, message: "Choose an active cart." }
      }
      const updated = snapshot(
        order,
        { ...order, status: "DRAFT", updatedAt: new Date().toISOString() },
        "Resume cart"
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? updated : entry
        ),
      })
      return { ok: true, message: `${order.customerName}'s cart is active again.` }
    },
    [commit]
  )

  const markReady = React.useCallback(
    (orderId: string): ActionResult => {
      const current = stateRef.current
      const order = current.orders.find((entry) => entry.id === orderId)
      if (!order) return { ok: false, message: "Order not found." }
      if (!isActiveCart(order)) {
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
      if (!isActiveCart(order)) {
        return { ok: false, message: "This order is locked." }
      }
      const updated = snapshot(
        order,
        { ...order, priority, updatedAt: new Date().toISOString() },
        `Set priority ${priority}`
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? updated : entry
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

  const importDeliveryReport = React.useCallback((invoiceId: string, report: string): ActionResult => {
    const current = stateRef.current
    const match = matchDeliveryReport(report, invoiceId, current.emailEvents)
    if (!match) return { ok: false, message: "This file has no matching SMTP delivery report for this invoice and recipient." }
    if (current.emailEvents.some(e => e.providerId === match.sent.providerId && e.status === match.status)) return { ok: true, message: "Receipt already recorded." }
    const event = { ...match.sent, id: uid("em"), at: new Date().toISOString(), status: match.status, error: match.error }
    commit({ ...current, emailEvents: [event, ...current.emailEvents], invoices: current.invoices.map(i => i.id === invoiceId ? { ...i, emailStatus: event.status } : i) })
    return { ok: true, message: "Recorded " + event.status.toLowerCase() + " for " + event.recipient + "." }
  }, [commit])

  const openInvoiceInGmail = React.useCallback((invoiceId: string, recipient?: string): ActionResult => {
    const current = stateRef.current
    const invoice = current.invoices.find(entry => entry.id === invoiceId)
    if (!invoice) return { ok: false, message: "Generate the invoice first." }
    try {
      const link = document.createElement("a")
      link.href = invoiceGmailUrl(invoice, current.shop, recipient ?? invoice.customerEmail ?? "")
      link.target = "_blank"
      link.rel = "noopener noreferrer"
      link.click()
      return { ok: true, message: "Review and send the invoice in Gmail. Attach the PDF there if needed." }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Could not open Gmail." }
    }
  }, [])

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
      const updated = snapshot(
        order,
        { ...order, ...patch, updatedAt: new Date().toISOString() },
        "Update customer details"
      )
      commit({
        ...current,
        orders: current.orders.map((entry) =>
          entry.id === order.id ? updated : entry
        ),
      })
      return { ok: true, message: "Customer details saved." }
    },
    [commit]
  )

  const runCommand = React.useCallback(
    (raw: string, original?: string): CommandOutcome => {
      const current = stateRef.current
      const cartRequest = recognizeButler(raw)
      if (cartRequest && ["openCart","newCart"].includes(cartRequest.intent) && !/\band add\b/i.test(raw)) {
        const turn = planButlerTurn(raw, current)
        const action = turn?.action
        const result = action?.type === "switchCart" ? switchOrder(action.id)
          : action?.type === "newCart" ? createOrder(action.name, action.email, action.phone, true) : undefined
        const outcome: CommandOutcome = {
          intent:"OPEN_CUSTOMER_CART", language:detectLanguage(raw), confidence:1,
          entities:cartRequest.entities,ok: Boolean(result?.ok),
          reply: result && !result.ok ? result.message : turn?.message ?? "Please specify the customer.",
          orderId: result?.ok ? stateRef.current.activeOrderId : undefined,
        }
        setLastOutcome(outcome)
        notify(outcome.reply,outcome.ok ? "success" : "info")
        return outcome
      }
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

      switch (parsed.intent==="ADD_ITEM" && parsed.items?.length ? "ADD_ITEM_WITH_DISCOUNT" : parsed.intent) {
        case "CREATE_PRODUCT": {
          const name = parsed.productName?.trim()
          if (!name || !parsed.unit || parsed.unitPricePaise === undefined) { setOutcome({ ok: false, reply: "Specify product name, price and unit." }); break }
          if (next.products.some(p => [p.name, ...p.aliases].some(alias => alias.toLowerCase() === name.toLowerCase()))) {
            setOutcome({ ok: false, reply: "This product already exists in the catalogue." }); break
          }
          const product: Product = {
            id: uid("p"),
            name,
            aliases: parsed.aliases ?? [],
            category: parsed.category || "Uncategorised",
            unit: parsed.unit,
            pricePaise: parsed.unitPricePaise,
            ...(parsed.costPaise !== undefined ? { costPaise: parsed.costPaise } : {}),
            stock: parsed.stock ?? 0,
            stockUnit: parsed.stockUnit ?? parsed.unit,
            hsn: parsed.hsn || "",
            ...(parsed.minimumStock !== undefined
              ? { minimumStock: parsed.minimumStock, reorderLevel: parsed.minimumStock }
              : {}),
            ...(parsed.barcode ? { barcode: parsed.barcode } : {}),
            ...(parsed.supplier ? { supplier: parsed.supplier } : {}),
            active: true,
            createdVia: "voice",
            pendingVerification: true,
          }
          if (!validProduct(product)) {
            setOutcome({ ok: false, reply: "Check the product price, stock and units." })
            break
          }
          next = {
            ...next,
            products: [product, ...next.products],
            stockChanges: product.stock > 0 ? [
              ...(next.stockChanges ?? []),
              { productId: product.id, product: product.name, before: 0, after: product.stock, unit: product.stockUnit, reason: "Opening stock", at: new Date().toISOString() },
            ] : next.stockChanges,
          }
          setOutcome({ ok: true, reply: `${name} added to the catalogue${product.stock > 0 ? ` with ${formatQty(product.stock)} ${UNIT_META[product.stockUnit].short} in stock` : " for verification"}.` })
          break
        }
        case "CREATE_ORDER": {
          if (sortActiveOrders(next.orders).length >= (next.shop.maxActiveCarts ?? 5)) {
            setOutcome({
              ok: false,
              reply: `You already have ${next.shop.maxActiveCarts ?? 5} active carts. Finalize or cancel one first.`,
            })
            break
          }
          const createdAt = new Date().toISOString()
          let order: Order = {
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
          let addedName = ""
          if(parsed.items?.length){
            const items=parsed.items.map(line=>({productId:line.productId!,unit:line.unit!,quantity:line.quantity!,discountPercent:line.discountPercent??0,unitPricePaise:line.unitPricePaise}))
            if(items.some(i=>requiresDiscountConfirmation(i.discountPercent))){
              setOutcome({ok:false,reply:"Open the cart first and confirm the large discounts separately."})
              break
            }
            const added=applyDiscountAction({...next,orders:[order,...next.orders],activeOrderId:order.id},{orderId:order.id,kind:"ADD_ITEMS",mergeExisting:true,items})
            if (added.ok) { next = added.state; setView("counter") }
            setOutcome({ok:added.ok,reply:added.message,orderId:added.ok?order.id:undefined})
            break
          }
          if (parsed.addItem?.productId) {
            const product = next.products.find(
              (entry) => entry.id === parsed.addItem?.productId && entry.active
            )
            const quantity = parsed.addItem.quantity ?? 1
            const unit = parsed.addItem.unit ?? product?.unit
            if (
              product &&
              unit &&
              quantity > 0 &&
              areUnitsCompatible(unit, product.unit)
            ) {
              if (requiresDiscountConfirmation(parsed.addItem.discountPercent ?? 0)) {
                setOutcome({ ok: false, reply: "Open the cart first and confirm the large discount separately." })
                break
              }
              const price = parsed.addItem.unitPricePaise ?? product.pricePaise
              const item: OrderItem = {
                id: uid("oi"),
                productId: product.id,
                name: product.name,
                quantity,
                unit,
                productUnit: product.unit,
                unitPricePaise: price,
                costPaise: product.costPaise,
                discountPercent: parsed.addItem.discountPercent ?? 0,
                taxPercent: next.shop.taxPercent,
                lineTotalPaise: lineTotalPaise(quantity, unit, price, product.unit),
              }
              order = recalculateOrder(
                snapshot(
                  order,
                  {
                    ...order,
                    items: [item],
                    updatedAt: new Date().toISOString(),
                  },
                  `Add ${product.name}`
                ),
                next.shop.taxPercent
              )
              addedName = ` and added ${formatQty(quantity)} ${UNIT_META[unit].short} ${product.name}`
            } else {
              setOutcome({
                ok: false,
                reply:
                  product && unit && !areUnitsCompatible(unit, product.unit)
                    ? `${product.name} is sold by the ${product.unit}, not ${unit}.`
                    : "Specify an active product with a positive quantity in a compatible unit.",
              })
              break
            }
          }
          next = {
            ...next,
            orders: [order, ...next.orders],
            activeOrderId: order.id,
          }
          setOutcome({
            ok: true,
            reply: `New cart opened for ${order.customerName}${addedName}. Say “add 2 kg rice” to add more.`,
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
          setView("counter")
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
          if (!Number.isFinite(quantity) || quantity <= 0 || !areUnitsCompatible(unit, product.unit)) {
            setOutcome({ ok: false, reply: "Enter a positive quantity in a compatible unit." })
            break
          }
          const result = applyDiscountAction(next, {
            kind: "ADD_ITEMS",
            orderId: order.id,
            mergeExisting: true,
            items: [{
              productId: product.id,
              quantity,
              unit,
              unitPricePaise: parsed.unitPricePaise,
              discountPercent: parsed.discountPercent ?? 0,
            }],
          })
          if (!result.ok) {
            setOutcome({ ok: false, reply: result.message, orderId: order.id })
            break
          }
          next = result.state
          const updated = next.orders.find((entry) => entry.id === order.id)!
          const productLines = updated.items.filter((item) => item.productId === product.id)
          const line =
            productLines.find((item) => item.unit === unit) ??
            productLines.find((item) => areUnitsCompatible(unit, item.unit))!
          const combined =
            line.quantity > (convertQuantity(quantity, unit, line.unit) ?? quantity)
              ? ` Cart now has ${formatQty(line.quantity)} ${UNIT_META[line.unit].short} of ${product.name}.`
              : ""
          const required = productLines.reduce(
            (sum, item) => sum + item.quantity * UNIT_META[item.unit].factor, 0
          )
          const stockWarning =
            available(product) * UNIT_META[product.stockUnit].factor < required
              ? ` Only ${formatQty(available(product))} ${UNIT_META[product.stockUnit].short} left in stock.`
              : ""
          setOutcome({
            ok: true,
            reply: `Added ${formatQty(quantity)} ${UNIT_META[unit].short} ${product.name} to ${order.customerName}'s cart.${combined}${stockWarning}`,
            detail: product.pendingVerification
              ? "New product saved from voice. Verify its category and stock in Catalogue."
              : undefined,
            orderId: order.id,
            entities: { ...parsed.entities, total: updated.totalPaise / 100 },
          })
          break
        }

        case "ADD_ITEM_WITH_DISCOUNT": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          const lines: DiscountLineInput[] = []
          if (parsed.items && parsed.items.length > 1) {
            for (const line of parsed.items) {
              if (!line.productId) {
                setOutcome({
                  ok: false,
                  reply: "Which products should I add?",
                  suggestions: next.products
                    .slice(0, 3)
                    .map((entry) => `add 1 ${entry.unit} ${entry.name} at 5% discount`),
                })
                break
              }
              lines.push({
                productId: line.productId,
                quantity: line.quantity ?? 0,
                unit: line.unit ?? "piece",
                unitPricePaise: line.unitPricePaise,
                discountPercent: line.discountPercent ?? 0,
              })
            }
          } else if (parsed.productId && parsed.quantity !== undefined) {
            lines.push({
              productId: parsed.productId,
              quantity: parsed.quantity,
              unit: parsed.unit ?? "piece",
              unitPricePaise: parsed.unitPricePaise,
              discountPercent: parsed.discountPercent ?? 0,
            })
          }
          if (lines.length === 0 || (parsed.items && lines.length!==parsed.items.length)) {
            setOutcome({
              ok: false,
              reply: parsed.message ?? "Which product and quantity should get the discount?",
              suggestions: parsed.suggestions,
            })
            break
          }
          const action: DiscountPendingAction = {
            kind: "ADD_ITEMS",
            orderId: order.id,
            items: lines,
            mergeExisting: true,
          }
          const highest = Math.max(...lines.map((line) => line.discountPercent))
          const summary = lines
            .map((line) => {
              const product = next.products.find((entry) => entry.id === line.productId)
              return `${line.quantity} ${line.unit} ${product?.name ?? "item"}${line.discountPercent?" "+formatPercent(line.discountPercent):""}`
            })
            .join(", ")
          if (requiresDiscountConfirmation(highest)) {
            const confirmation: ConfirmationRequest = {
              id: uid("confirm"),
              action: "APPLY_DISCOUNT",
              title: `Apply a ${formatPercent(highest)} discount?`,
              description: `${summary}. Discounts above ${STANDARD_DISCOUNT_LIMIT_PERCENT}% need your confirmation before they are written to the cart.`,
              destructive: false,
              orderId: order.id,
              discountAction: action,
            }
            setOutcome({
              ok: false,
              reply: `Confirm the ${formatPercent(highest)} discount before I add ${summary}.`,
              confirmation,
              orderId: order.id,
            })
            break
          }
          const result = applyDiscountAction(next, action)
          if (!result.ok) {
            setOutcome({ ok: false, reply: result.message, orderId: order.id })
            break
          }
          next = result.state
          setOutcome({
            ok: true,
            reply: `Added ${summary} to ${order.customerName}'s cart.`,
            orderId: order.id,
          })
          break
        }

        case "SET_ITEM_DISCOUNT": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          const item = order.items.find(
            (entry) =>
              (parsed.productId && entry.productId === parsed.productId) ||
              (parsed.productName &&
                entry.name.toLowerCase() === parsed.productName.toLowerCase())
          )
          if (!item) {
            setOutcome({
              ok: false,
              reply: `${parsed.productName ?? "That item"} is not in this cart. Add it first, then set the discount.`,
              suggestions: order.items
                .slice(0, 3)
                .map((entry) => `give 5% discount on ${entry.name}`),
              orderId: order.id,
            })
            break
          }
          const checked = validateDiscountPercent(parsed.discountPercent, {
            allowZero: true,
          })
          if (!checked.ok) {
            setOutcome({
              ok: false,
              reply: checked.message,
              suggestions: [`give 5% discount on ${item.name}`, `remove discount from ${item.name}`],
              orderId: order.id,
            })
            break
          }
          const action: DiscountPendingAction = {
            kind: "SET_ITEM",
            orderId: order.id,
            itemId: item.id,
            discountPercent: checked.percent,
          }
          if (requiresDiscountConfirmation(checked.percent)) {
            const confirmation: ConfirmationRequest = {
              id: uid("confirm"),
              action: "APPLY_DISCOUNT",
              title: `Set ${item.name} discount to ${formatPercent(checked.percent)}?`,
              description: `That is ${formatPercent(checked.percent)} off ${item.name}, above the usual ${STANDARD_DISCOUNT_LIMIT_PERCENT}% limit. Confirm to update the line.`,
              destructive: false,
              orderId: order.id,
              discountAction: action,
            }
            setOutcome({
              ok: false,
              reply: `Confirm the ${formatPercent(checked.percent)} discount on ${item.name}.`,
              confirmation,
              orderId: order.id,
            })
            break
          }
          const result = applyDiscountAction(next, action)
          if (!result.ok) {
            setOutcome({ ok: false, reply: result.message, orderId: order.id })
            break
          }
          next = result.state
          setOutcome({
            ok: true,
            reply: result.message,
            orderId: order.id,
          })
          break
        }

        case "CLEAR_ITEM_DISCOUNT": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          const item = order.items.find(
            (entry) =>
              (parsed.productId && entry.productId === parsed.productId) ||
              (parsed.productName &&
                entry.name.toLowerCase() === parsed.productName.toLowerCase())
          )
          if (!item) {
            setOutcome({
              ok: false,
              reply: `${parsed.productName ?? "That item"} is not in this cart, so it has no discount to remove.`,
              orderId: order.id,
            })
            break
          }
          const result = applyDiscountAction(next, {
            kind: "CLEAR_ITEM",
            orderId: order.id,
            itemId: item.id,
          })
          if (!result.ok) {
            setOutcome({ ok: false, reply: result.message, orderId: order.id })
            break
          }
          next = result.state
          setOutcome({ ok: true, reply: result.message, orderId: order.id })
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
          if (!Number.isFinite(quantity) || quantity <= 0 || !areUnitsCompatible(unit, item.productUnit)) {
            setOutcome({ ok: false, reply: "Enter a positive quantity in a compatible unit." })
            break
          }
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
            snapshot(order,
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
          if (parsed.quantity !== undefined) {
            const removeUnit = parsed.unit ?? item.unit
            const converted = convertQuantity(parsed.quantity, removeUnit, item.unit)
            if (converted === undefined || !(converted > 0)) {
              setOutcome({ ok: false, reply: "Enter a positive quantity in a compatible unit." })
              break
            }
            if (converted > item.quantity) {
              setOutcome({
                ok: false,
                reply: `Only ${formatQty(item.quantity)} ${UNIT_META[item.unit].short} of ${item.name} is in the cart.`,
              })
              break
            }
            const remaining = Math.round((item.quantity - converted) * 1000) / 1000
            const items =
              remaining <= 0
                ? order.items.filter((entry) => entry.id !== item.id)
                : order.items.map((entry) =>
                    entry.id === item.id ? { ...entry, quantity: remaining } : entry
                  )
            const updated = recalculateOrder(
              snapshot(
                order,
                { ...order, items, updatedAt: new Date().toISOString() },
                remaining <= 0 ? `Remove ${item.name}` : `Reduce ${item.name}`
              ),
              next.shop.taxPercent
            )
            replaceOrder(updated)
            setOutcome({
              ok: true,
              reply:
                remaining <= 0
                  ? `Removed ${item.name}. New total ${formatINR(updated.totalPaise)}.`
                  : `Removed ${formatQty(parsed.quantity)} ${UNIT_META[removeUnit].short} ${item.name}. ${formatQty(remaining)} ${UNIT_META[item.unit].short} remain (total ${formatINR(updated.totalPaise)}).`,
              orderId: order.id,
            })
            break
          }
          const updated = recalculateOrder(
            snapshot(order,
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

        case "CLEAR_CART": {
          const order = editableOrder(parsed.orderId)
          if (!order) break
          if (!order.items.length) {
            setOutcome({ ok: true, reply: "Cart is already empty.", orderId: order.id })
            break
          }
          const updated = recalculateOrder(
            snapshot(
              order,
              { ...order, items: [], updatedAt: new Date().toISOString() },
              "Clear cart"
            ),
            next.shop.taxPercent
          )
          replaceOrder(updated)
          setOutcome({ ok: true, reply: "Cart cleared.", orderId: order.id })
          break
        }

        case "RENAME_CART": {
          const order = orderById(parsed.orderId)
          if (!order || order.status === "FINALIZED" || order.status === "CANCELLED") {
            setOutcome({ ok: false, reply: "Choose an active cart to update." })
            break
          }
          const nextName = parsed.customerName?.trim()
          if (!nextName && !parsed.email) {
            setOutcome({ ok: false, reply: "Specify the customer name, phone or email." })
            break
          }
          const updated = snapshot(
            order,
            {
              ...order,
              ...(nextName ? { customerName: nextName } : {}),
              ...(parsed.email ? { customerEmail: parsed.email } : {}),
              updatedAt: now,
            },
            "Update customer details"
          )
          replaceOrder(updated)
          setOutcome({
            ok: true,
            reply: `Updated ${updated.customerName}'s cart details.`,
            orderId: order.id,
          })
          break
        }

        case "MARK_PENDING":
        case "RESUME_ORDER": {
          const order = orderById(parsed.orderId)
          if (!order || !isActiveCart(order)) { setOutcome({ ok: false, reply: "Choose an active cart." }); break }
          const status = parsed.intent === "MARK_PENDING" ? "PENDING" : "DRAFT"
          const updated = snapshot(
            order,
            { ...order, status, updatedAt: now },
            parsed.intent === "MARK_PENDING" ? "Mark pending" : "Resume cart"
          )
          replaceOrder(updated)
          setOutcome({ ok: true, reply: `${order.customerName}'s cart is now ${status.toLowerCase()}.`, orderId: order.id })
          break
        }
        case "HOLD_ORDER": {
          const order = orderById(parsed.orderId)
          if (!order || !isActiveCart(order)) {
            setOutcome({ ok: false, reply: "There is no cart to hold." })
            break
          }
          if (!["DRAFT", "ON_HOLD", "READY", "PENDING"].includes(order.status)) {
            setOutcome({ ok: false, reply: "This order can no longer be held." })
            break
          }
          if (order.status === "ON_HOLD") {
            setOutcome({ ok: true, reply: order.customerName + "'s cart is already on hold.", orderId: order.id })
            break
          }
          const updated = snapshot(
            order,
            {
              ...order,
              status: "ON_HOLD",
              updatedAt: new Date().toISOString(),
            },
            "Hold cart"
          )
          replaceOrder(updated)
          setOutcome({
            ok: true,
            reply: `${order.customerName}'s cart is on hold.`,
            orderId: order.id,
          })
          break
        }

        case "SET_PRIORITY": {
          const order = orderById(parsed.orderId)
          if (!order || !isActiveCart(order)) {
            setOutcome({ ok: false, reply: "Which order should I reprioritise?" })
            break
          }
          const priority = parsed.priority
          if (!priority) {
            setOutcome({ ok: false, reply: "Which priority — LOW, NORMAL, HIGH or URGENT?" })
            break
          }
          const updated = snapshot(
            order,
            {
              ...order,
              priority,
              updatedAt: new Date().toISOString(),
            },
            `Set priority ${priority}`
          )
          replaceOrder(updated)
          setOutcome({
            ok: true,
            reply: `${order.customerName}'s order is now ${priority}.`,
            orderId: order.id,
          })
          break
        }

        case "MARK_READY": {
          const order = orderById(parsed.orderId)
          if (!order || !isActiveCart(order)) {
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
          if (!order || !isActiveCart(order)) {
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
          const confirmation: ConfirmationRequest = {
            id: uid("confirm"), orderId: order.id, action: "FINALIZE_ORDER", title: "Mark this order ready?",
            description: `${order.customerName} · ${formatINR(order.totalPaise)}. Review the cart before billing.`, destructive: false,
          }
          setOutcome({ ok: false, reply: "Confirm to mark this cart ready for billing.", confirmation, orderId: order.id })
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
          const confirmation: ConfirmationRequest = {
            id: uid("confirm"),
            action: "SEND_INVOICE",
            title: `Open Gmail for ${email}?`,
            description: `The email includes the invoice summary, shop details and grand total ${formatINR(invoice.totalPaise)}.`,
            destructive: false,
            orderId: order.id,
            invoiceId: invoice.id,
            email,
          }
          setOutcome({
            ok: false,
            reply: `Confirm to prepare invoice ${invoice.number} in Gmail.`,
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
          if (!order || !isActiveCart(order) || order.invoiceId) {
            setOutcome({ ok: false, reply: "There is no cart to undo." })
            break
          }
          const last = order.history.at(-1)
          if (!last) {
            setOutcome({ ok: false, reply: "There is nothing to undo in this cart." })
            break
          }
          const redoEntry = captureSnapshot(order, last.label)
          const restored = applySnapshotEntry(
            {
              ...order,
              history: order.history.slice(0, -1),
              redoHistory: [...(order.redoHistory ?? []), redoEntry].slice(-10),
            },
            last,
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

        case "REDO_ACTION": {
          const order = orderById(parsed.orderId)
          if (!order || !isActiveCart(order) || order.invoiceId) {
            setOutcome({ ok: false, reply: "There is no cart to redo." })
            break
          }
          const nextRedo = order.redoHistory?.at(-1)
          if (!nextRedo) {
            setOutcome({ ok: false, reply: "There is nothing to redo in this cart." })
            break
          }
          const undoEntry = captureSnapshot(order, nextRedo.label)
          const restored = applySnapshotEntry(
            {
              ...order,
              history: [...order.history, undoEntry].slice(-10),
              redoHistory: (order.redoHistory ?? []).slice(0, -1),
            },
            nextRedo,
            next.shop.taxPercent
          )
          replaceOrder(restored)
          setOutcome({
            ok: true,
            reply: `Redid “${nextRedo.label}”. Total is now ${formatINR(restored.totalPaise)}.`,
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

        case "SHOW_SECTION": {
          if (!parsed.section) {
            setOutcome({ ok: false, reply: "Which section should I open?" })
            break
          }
          setView(parsed.section)
          setOutcome({ ok: true, reply: "Opened " + parsed.section + "." })
          break
        }

        case "LIST_PRODUCTS": {
          setView("catalogue")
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
        raw: original ?? raw,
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
        voiceLogs: [log, ...next.voiceLogs],
      }

      commit(next)
      setLastOutcome(outcome)
      notify(outcome.reply, outcome.ok ? "success" : outcome.confirmation ? "info" : "error")
      return outcome
    },
    [commit, notify, createOrder, switchOrder]
  )

  const confirmAction = React.useCallback(
    async (approved: boolean,tenders?:Tender[]): Promise<CommandOutcome | null> => {
      const pending = confirmation
      if (!pending) return null
      setConfirmation(null)
      const now = new Date().toISOString()
      let outcome: CommandOutcome = {
        ok: false,
        intent:
          pending.action === "APPLY_DISCOUNT"
            ? pending.discountAction?.kind === "ADD_ITEMS"
              ? "ADD_ITEM_WITH_DISCOUNT"
              : pending.discountAction?.kind === "CLEAR_ITEM"
                ? "CLEAR_ITEM_DISCOUNT"
                : "SET_ITEM_DISCOUNT"
            : pending.action,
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
      } else if (pending.action === "FINALIZE_ORDER" && pending.orderId) {
        const result = markReady(pending.orderId)
        outcome = { ...outcome, ok: result.ok, reply: result.message }
      } else if (pending.action === "GENERATE_INVOICE" && pending.orderId) {
        const result = createInvoiceFor(stateRef.current, pending.orderId,tenders??pending.tenders)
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
        const result = openInvoiceInGmail(pending.invoiceId, pending.email)
        outcome = { ...outcome, ok: result.ok, reply: result.message, invoiceId: pending.invoiceId }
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
      } else if (pending.action === "APPLY_DISCOUNT" && pending.discountAction) {
        const result = applyDiscountAction(stateRef.current, pending.discountAction)
        if (result.ok) commit(result.state)
        outcome = {
          ...outcome,
          ok: result.ok,
          reply: result.message,
          orderId: result.orderId ?? pending.orderId,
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
        voiceLogs: [log, ...stateRef.current.voiceLogs],
      })
      setLastOutcome(outcome)
      setConfirmation(null)
      notify(outcome.reply, outcome.ok ? "success" : "info")
      return outcome
    },
    [commit, confirmation, notify, markReady, openInvoiceInGmail]
  )

  const requestConfirmation = React.useCallback(
    (
      action: ConfirmationRequest["action"],
      orderId?: string,
      email?: string,tenders?: Tender[]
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
          tenders,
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
          title: `Open Gmail for ${recipient}?`,
          description: "Review the prefilled invoice in Gmail. Attach the downloaded PDF if needed, then send it from Gmail.",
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
      if (parsed.intent !== "QUERY_SALES") return { answer: parsed.message ?? "Ask about sales, top products or pending orders.", sources: [], period: "" }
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
        invoices: stateRef.current.invoices.map(i => i.shop ? i : { ...i, shop: { ...stateRef.current.shop } }),
        orders: stateRef.current.orders.map(order => isActiveCart(order) && patch.taxPercent !== undefined
          ? recalculateOrder({ ...order, items: order.items.map(item => ({ ...item, taxPercent: patch.taxPercent! })) }, patch.taxPercent)
          : order),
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
      cost?: number
      unit: Unit
      stock: number
      stockUnit: Unit
      hsn: string
      minimumStock?: number
      reorderLevel?: number
      supplier?: string
      barcode?: string
    }): ActionResult<Product> => {
      if (!input.name.trim()) return { ok: false, message: "Product name is required." }
      if (!Number.isFinite(input.price) || input.price < 0) {
        return { ok: false, message: "Enter a valid price." }
      }
      if (input.cost !== undefined && (!Number.isFinite(input.cost) || input.cost < 0)) {
        return { ok: false, message: "Enter a valid cost price." }
      }
      const product: Product = {
        id: uid("p"),
        name: input.name.trim(),
        aliases: input.aliases.map((alias) => alias.trim()).filter(Boolean),
        category: input.category.trim() || "Uncategorised",
        pricePaise: Math.round(input.price * 100),
        costPaise: input.cost === undefined ? undefined : Math.round(input.cost * 100),
        unit: input.unit,
        stock: Math.max(0, input.stock),
        stockUnit: input.stockUnit,
        hsn: input.hsn.trim() || "—",
        ...(input.minimumStock !== undefined ? { minimumStock: input.minimumStock } : {}),
        ...(input.reorderLevel !== undefined ? { reorderLevel: input.reorderLevel } : {}),
        ...(input.supplier?.trim() ? { supplier: input.supplier.trim() } : {}),
        ...(input.barcode?.trim() ? { barcode: input.barcode.trim() } : {}),
        active: true,
        createdVia: "manual",
      }
      if(!validProduct(product))return {ok:false,message:"Check units and quantities."}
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
      const product = current.products.find(entry => entry.id === productId)!
      if(!validProduct({...product,...patch}) || (product.batches?.length && ((patch.stockUnit&&patch.stockUnit!==product.stockUnit)||(patch.unit&&patch.unit!==product.unit))))return {ok:false,message:"Check units and stock. Tracked batches must be adjusted separately."}
      const stockChange = patch.stock !== undefined && patch.stock !== product.stock
      commit({
        ...current,
        products: current.products.map((entry) =>
          entry.id === productId ? { ...entry, ...patch } : entry
        ),
        stockChanges: stockChange ? [
          ...(current.stockChanges ?? []),
          { productId:product.id, product: product.name, before: product.stock, after: patch.stock!, unit: patch.stockUnit ?? product.stockUnit, at: new Date().toISOString() },
        ] : current.stockChanges,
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

  const transact = React.useCallback((apply:(state:AppState)=>AppState,message:string):ActionResult=>{
    try {
      commit(apply(stateRef.current))
      if (message) notify(message,"success")
      return {ok:true,message}
    } catch(error){
      const message=(error as Error).message
      notify(message,"error")
      return {ok:false,message}
    }
  },[commit,notify])

  const recordPayment = React.useCallback(
    (input: {
      customerName: string
      customerPhone?: string
      amount: number
      method: PaymentMethod
      invoiceId?: string
      note?: string
      createdVia?: Payment["createdVia"]
    }): ActionResult<Payment> => {
      const current = stateRef.current
      const name = input.customerName.trim()
      if (!name) return { ok: false, message: "Enter the customer name." }
      if (!Number.isFinite(input.amount) || input.amount <= 0) {
        return { ok: false, message: "Enter a payment greater than zero." }
      }
      const matches=current.invoices.filter(i=>normalizeCustomerName(i.customerName)===normalizeCustomerName(name) &&
        (!input.customerPhone || customerKey(name,input.customerPhone)===customerKey(i.customerName,i.customerPhone)) &&
        (!input.invoiceId || i.id===input.invoiceId))
      const keys=new Set(matches.map(i=>customerKey(i.customerName,i.customerPhone)))
      if(keys.size!==1)return {ok:false,message:"Check customer name and phone or select an invoice."}
      try{
        const amountPaise=Math.round(input.amount*100)
        if(Math.abs(input.amount*100-amountPaise)>1e-6)throw Error("Enter up to two decimal places.")
        const next=collect(current,[...keys][0],[{method:input.method,amountPaise}],input.invoiceId,input.createdVia)
        const payment=next.payments[0]
        next.payments=next.payments.map(p=>p.transactionId===payment.transactionId?{...p,note:input.note?.trim()}:p)
        commit(next)
        return {ok:true,message:formatINR(amountPaise)+" recorded for "+name,data:payment}
      }catch(e){return {ok:false,message:(e as Error).message}}
    },
    [commit]
  )

  const resetDemo = React.useCallback(() => {    if (shared) return
    const seeded = createSeedState()
    commit(seeded)
    setConfirmation(null)
    setLastOutcome(null)
    setView("dashboard")
    notify("Demo shop reset with fresh orders and invoices.", "success")
  }, [commit, notify, shared])

  const dailySales = React.useMemo(() => dailyLedger(state.orders, state.products), [state.orders, state.products])

  const getWorkspaceRevision = React.useCallback(() => revision.current, [])
  const waitForWorkspaceSave = React.useCallback(async () => {
    const deadline = Date.now() + 8_000
    while (saved.current !== stateRef.current && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return saved.current === stateRef.current
  }, [])

  const adoptWorkspace = React.useCallback(
    (nextRevision: number, snapshotState: AppState) => {
      const next = normalizeAppState(snapshotState)
      revision.current = nextRevision
      // In shared mode `saved` is the server baseline for the save loop. In the
      // public demo, leave it untouched so the persistence effect writes the
      // new snapshot instead of skipping it as already saved.
      if (shared) saved.current = next
      commit(next)
    },
    [commit, shared]
  )

  const customers = React.useMemo(
    () => buildCustomerProfiles(state.invoices, state.payments, state.orders, state.customers),
    [state.invoices, state.payments, state.orders, state.customers]
  )

  const registerCustomer = React.useCallback((name: string): ActionResult => {
    const current = stateRef.current
    name = name.trim()
    if (!name || name.length > 120) return { ok: false, message: "Enter a customer name." }
    const existing = buildCustomerProfiles(current.invoices, current.payments, current.orders, current.customers)
    if (existing.some(profile => profile.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      return { ok: false, message: "That customer is already in the customer list." }
    }
    commit({ ...current, customers: [...(current.customers ?? []), { name }] })
    return { ok: true, message: "Customer added." }
  }, [commit])

  const applyCartDiscount = React.useCallback((action: DiscountPendingAction): ActionResult => {
    const result = applyDiscountAction(stateRef.current, action)
    if (result.ok) commit(result.state)
    return { ok: result.ok, message: result.message }
  }, [commit])

  const clearCart = React.useCallback((orderId: string): ActionResult => {
    const current = stateRef.current
    const order = current.orders.find(entry => entry.id === orderId)
    if (!order || !isEditable(order)) return { ok: false, message: "Open an editable cart first." }
    if (!order.items.length) return { ok: true, message: "Cart is already empty." }
    const updated = recalculateOrder(snapshot(order, {
      ...order, items: [], updatedAt: new Date().toISOString(),
    }, "Clear cart"), current.shop.taxPercent)
    commit({ ...current, orders: current.orders.map(entry => entry.id === orderId ? updated : entry) })
    return { ok: true, message: "Cart cleared." }
  }, [commit])

  const recordExpense = React.useCallback((description: string, amountPaise: number): ActionResult => {
    description = description.trim()
    if (!description || description.length > 160 || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return { ok: false, message: "Enter an expense description and a positive amount." }
    }
    const current = stateRef.current
    const expense = { id: uid("expense"), description, amountPaise, at: new Date().toISOString() }
    commit({ ...current, expenses: [expense, ...(current.expenses ?? [])] })
    return { ok: true, message: "Expense recorded." }
  }, [commit])

  const closeDay = React.useCallback((closing: ShopClosing): ActionResult => {
    const current = stateRef.current
    if (closing.date !== dateKeyInIst(new Date()) || (current.closings ?? []).some(entry => entry.date === closing.date)) {
      return { ok: false, message: "This shop day is already closed or no longer current." }
    }
    const receipts = current.payments.filter(payment => payment.method === "cash" && dateKeyInIst(payment.createdAt) === closing.date)
      .reduce((total, payment) => total + payment.amountPaise, 0)
    if (receipts !== closing.receivedPaise || ![closing.openingPaise, closing.payoutsPaise, closing.countedPaise]
      .every(value => Number.isSafeInteger(value) && value >= 0) ||
      !Number.isSafeInteger(closing.openingPaise + receipts - closing.payoutsPaise) ||
      closing.openingPaise + receipts < closing.payoutsPaise) {
      return { ok: false, message: "Review opening cash, cash payouts, and receipts before closing." }
    }
    commit({ ...current, closings: [{ ...closing, at: new Date().toISOString() }, ...(current.closings ?? [])] })
    return { ok: true, message: "Closing recorded." }
  }, [commit])

  const repeatOrder = React.useCallback(
    (invoiceId: string): ActionResult<Order> => {
      const current = stateRef.current
      if (sortActiveOrders(current.orders).length >= (current.shop.maxActiveCarts ?? 5)) {
        return { ok: false, message: "The active cart limit has been reached. Finalize or cancel one first." }
      }
      const invoice = current.invoices.find((entry) => entry.id === invoiceId)
      if (!invoice) return { ok: false, message: "That invoice no longer exists." }
      const profile = buildCustomerProfiles(
        current.invoices,
        current.payments,
        current.orders
      ).find((entry) =>
        entry.purchases.some((purchase) => purchase.invoiceId === invoiceId)
      )
      const purchase = profile?.purchases.find(
        (entry) => entry.invoiceId === invoiceId
      )
      if (!purchase) {
        return { ok: false, message: "That invoice is not a completed purchase." }
      }
      const preview = buildRepeatLines(
        purchase,
        current.products,
        current.shop.taxPercent
      )
      if (preview.lines.length === 0) {
        return {
          ok: false,
          message: `None of the items from ${invoice.number} are available in the catalogue right now.`,
        }
      }
      const now = new Date().toISOString()
      const draft: Order = {
        id: uid("ord"),
        code: nextOrderCode(current.orders),
        customerName: invoice.customerName,
        customerEmail: invoice.customerEmail,
        customerPhone: invoice.customerPhone,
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
      const items: OrderItem[] = preview.lines.map((line) => ({
        id: uid("oi"),
        productId: line.productId,
        name: line.name,
        quantity: line.quantity,
        unit: line.unit,
        productUnit: line.productUnit,
        unitPricePaise: line.unitPricePaise,
        costPaise: line.costPaise,
        discountPercent: line.discountPercent,
        taxPercent: line.taxPercent,
        lineTotalPaise: lineTotalPaise(
          line.quantity,
          line.unit,
          line.unitPricePaise,
          line.productUnit
        ),
      }))
      const order = recalculateOrder(
        snapshot(
          draft,
          { ...draft, items, updatedAt: now },
          `Repeat ${invoice.number}`
        ),
        current.shop.taxPercent
      )
      commit({
        ...current,
        orders: [order, ...current.orders],
        activeOrderId: order.id,
      })
      setView("counter")
      const missing = preview.missing.length
        ? ` Unavailable and skipped: ${preview.missing.join(", ")}.`
        : ""
      return {
        ok: true,
        message: `Started a new cart for ${order.customerName} from invoice ${invoice.number}.${missing} Review prices and discounts before billing.`,
        data: order,
      }
    },
    [commit]
  )

  const value = React.useMemo<DigiVoiceContextValue>(
    () => ({
      shared, state: { ...state, dailySales },
      hydrated,
      historyKey,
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
      customers,
      registerCustomer,
      clearCart,
      applyCartDiscount,
      recordExpense,
      closeDay,
      repeatOrder,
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
      redoOrder,
      holdOrder,
      markPending,
      resumeOrder,
      markReady,
      setPriority,
      cancelOrder,
      generateInvoice,
      importDeliveryReport,
      updateOrderCustomer,
      addTask,
      toggleTask,
      removeTask,
      updateShop,
      addProduct,
      updateProduct,
      toggleProduct,
      transact,
      recordPayment,
      getWorkspaceRevision,
      getWorkspaceSnapshot: () => stateRef.current,
      waitForWorkspaceSave,
      adoptWorkspace,
      resetDemo,
    }),
    [
      shared, state, dailySales,
      hydrated,
      historyKey,
      view,
      confirmation,
      lastOutcome,
      notice,
      notify,
      dismissNotice,
      activeOrder,
      activeCarts,
      customers,
      registerCustomer,
      clearCart,
      applyCartDiscount,
      recordExpense,
      closeDay,
      repeatOrder,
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
      redoOrder,
      holdOrder,
      markPending,
      resumeOrder,
      markReady,
      setPriority,
      cancelOrder,
      generateInvoice,
      importDeliveryReport,
      updateOrderCustomer,
      addTask,
      toggleTask,
      removeTask,
      updateShop,
      addProduct,
      updateProduct,
      toggleProduct,
      transact,
      recordPayment,
      getWorkspaceRevision,
      waitForWorkspaceSave,
      adoptWorkspace,
      resetDemo,
    ]
  )

  if (storageError) return <main role="alert" className="panel mx-auto my-12 max-w-md space-y-4 p-6">
    <h1 className="font-display text-xl">Shop storage</h1><p>{storageError}</p>
    {storageError.startsWith("Sign in again") && <Link className="underline" href="/">Sign in again</Link>}
    {hydrated && <button className="underline" onClick={() => downloadFile(new Blob([JSON.stringify(stateRef.current)], { type: "application/json" }), "digivoice-unsaved.json")}>Export unsaved records</button>}
    {!hydrated && <Link href="/demo" className="underline">Try the demo shop</Link>}
    <button className="mx-3 underline" onClick={() => { if (!hydrated || storageError.startsWith("Another device")) location.reload(); else { setStorageError(""); setRetry(n => n + 1) } }}>Retry</button>
  </main>
  return <DigiVoiceContext.Provider value={value}>{children}</DigiVoiceContext.Provider>
}

export function useDigiVoice() {
  const context = React.useContext(DigiVoiceContext)
  if (!context) throw new Error("useDigiVoice must be used inside DigiVoiceProvider")
  return context
}

function buildQueryAnswer(parsed: ParsedCommand, state: AppState): QueryAnswer {
  const range = parsed.customRange
  if (range) state = { ...state, orders: state.orders.filter(order => {
    const day = dayKey(order.finalizedAt ?? order.createdAt)
    return day >= range[0] && day <= range[1]
  }) }
  const period = range ? "all" : parsed.dateRange ?? "today"
  const label = range ? range.join(" to ") : periodLabel(period)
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
    if (parsed.priority) {
      const matches = pending.filter(order => order.priority === parsed.priority)
      return {
        answer: [matches.length + " " + parsed.priority + " active orders", ...matches.map(order => order.customerName + " · " + order.code)].join("\n"),
        sources: ["Order queue"],
        period: "Live queue",
      }
    }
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
          quantity += item.quantity * UNIT_META[item.unit].factor / UNIT_META[product.unit].factor
          amount += billedLine(item)
        }
      }
    }
    return {
      answer: `${product.name} sold ${formatQty(quantity)} ${UNIT_META[product.unit].short} for ${formatINR(amount)} ${label.toLowerCase()}. Current price is ${formatINR(product.pricePaise)} per ${UNIT_META[product.unit].short}, with ${formatQty(available(product))} ${UNIT_META[product.stockUnit].short} in stock.`,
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
