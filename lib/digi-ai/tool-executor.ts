import {lowStock, available} from "@/lib/digivoice/transactions"
import {createInvoiceFor,collect,validProduct} from "../digivoice/transactions"
import {
  customerKey,
  formatINR,
  formatQty,

  priorityWeight,
  profitForOrders,
  UNIT_META,
} from "@/lib/digivoice/billing"
import type {
  AppState,
  Order,
  Payment,
  Priority,
  Product,
  Shop,
} from "@/lib/digivoice/types"
import {
  allCustomers,
  resolveCustomer,
  resolveOrder,
  resolveProduct,
  searchCustomers,
  searchProducts,
} from "@/lib/digi-ai/resolve"
import { PERIOD_LABEL, salesForPeriod } from "@/lib/digi-ai/periods"
import type { Period } from "@/lib/digi-ai/types"
import type { DeliveryRecord } from "@/lib/digivoice/tracking"

const EMPTY_SHOP: Shop = {
  id: "shop",
  name: "My shop",
  ownerName: "Owner",
  address: "",
  gstin: "",
  phone: "",
  email: "",
  taxPercent: 5,
  taxLabel: "GST 5%",
  invoicePrefix: "INV",
  upiId: "",
  avatarSeed: "Owner:0",
  avatarVariant: 0,
  notes: "",
}

export function emptyState(): AppState {
  return {
    shop: { ...EMPTY_SHOP },
    products: [],
    orders: [],
    activeOrderId: "",
    invoices: [],
    emailEvents: [],
    tasks: [],
    payments: [],
    voiceLogs: [],
    dailySales: [],
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

let idSequence = 0
function newId() {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID()
  idSequence += 1
  return `${Date.now().toString(36)}-${idSequence.toString(36)}`
}

function numberValue(value: unknown, fallback = 0) {
  const result =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN
  return Number.isFinite(result) ? result : fallback
}

function periodOf(args: Record<string, unknown>): Period {
  const value = text(args.period)
  return ["today", "yesterday", "week", "month", "all"].includes(value)
    ? (value as Period)
    : "today"
}

function productLine(product: Product) {
  const unit = UNIT_META[product.stockUnit].short
  return {
    name: product.name,
    category: product.category,
    stock: available(product),
    unit,
    stockLabel: `${formatQty(available(product))} ${unit}`,
    pricePaise: product.pricePaise,
    price: formatINR(product.pricePaise),
    low: lowStock(product),
  }
}

function deliveryStatus(record: DeliveryRecord) {
  return record.history.at(-1)?.status ?? "Placed"
}

export interface ReadContext {
  state: AppState
  deliveries: DeliveryRecord[]
  now?: number
}

export function runReadTool(
  name: string,
  args: Record<string, unknown>,
  context: ReadContext
): Record<string, unknown> {
  const { state } = context
  const now = context.now ?? Date.now()

  if (name === "get_today_sales") {
    const period = periodOf(args)
    const orders = salesForPeriod(state.orders, period, now)
    const revenuePaise = orders.reduce((sum, order) => sum + order.totalPaise, 0)
    const averageBillPaise = orders.length
      ? Math.round(revenuePaise / orders.length)
      : 0
    return {
      period,
      periodLabel: PERIOD_LABEL[period],
      revenuePaise,
      revenue: formatINR(revenuePaise),
      bills: orders.length,
      averageBillPaise,
      averageBill: formatINR(averageBillPaise),
    }
  }

  if (name === "get_daily_profit") {
    const period = periodOf(args)
    const orders = salesForPeriod(state.orders, period, now)
    const profit = profitForOrders(orders)
    const marginPercent = profit.salesPaise
      ? Math.round((profit.grossProfitPaise / profit.salesPaise) * 1000) / 10
      : 0
    return {
      period,
      periodLabel: PERIOD_LABEL[period],
      netSalesPaise: profit.salesPaise,
      netSales: formatINR(profit.salesPaise),
      cogsPaise: profit.cogsPaise,
      cogs: formatINR(profit.cogsPaise),
      grossProfitPaise: profit.complete?profit.grossProfitPaise:null,
      grossProfit: profit.complete?formatINR(profit.grossProfitPaise):"Missing purchase costs",
      marginPercent:profit.complete?marginPercent:null,
      bills: profit.orders,
      complete: profit.complete,
      missingCostItems: profit.missing,
      taxNote: "Gross profit excludes tax. Net sales are subtotal minus discount.",
    }
  }

  if (name === "get_inventory") {
    const query = text(args.query)
    const active = state.products.filter((product) => product.active)
    const matched = query ? searchProducts(active, query) : active
    const products = matched
      .slice()
      .sort((a, b) => available(a) - available(b))
      .map(productLine)
    return {
      query: query || null,
      matches: matched.length,
      totalActiveProducts: active.length,
      products,
      truncated: matched.length > products.length,
    }
  }

  if (name === "get_low_stock_items") {
    const threshold = args.threshold===undefined?undefined:numberValue(args.threshold,10)
    const items = state.products
      .filter((product) => product.active && available(product) <= (threshold??product.minimumStock??10))
      .sort((a, b) => available(a) - available(b))
      .map(productLine)
    return {
      threshold,
      count: items.length,
      zeroStock: items.filter((item) => item.stock === 0).length,
      items,
    }
  }

  if (name === "get_pending_deliveries") {
    const orderById = new Map(state.orders.map((order) => [order.id, order]))
    const records = context.deliveries
      .map((record) => {
        const status = deliveryStatus(record)
        const order = orderById.get(record.order_id)
        return {
          tracking: record.tracking,
          status,
          orderCode: order?.code ?? null,
          customer: order?.customerName ?? null,
          lastEventAt: record.history.at(-1)?.at ?? null,
        }
      })
      .filter((record) => !["Delivered", "Cancelled"].includes(record.status))
      .slice(0, 20)
    const imported=state.orders.filter(o=>o.delivery&&o.delivery!=="Delivered"&&o.status!=="CANCELLED"&&!context.deliveries.some(d=>d.order_id===o.id)).map(o=>({orderCode:o.code,customer:o.customerName,status:o.delivery,lastEventAt:o.updatedAt}))
    return { count: records.length+imported.length, deliveries: [...records,...imported] }
  }

  if (name === "get_customer_details") {
    const query = text(args.query)
    const matches = searchCustomers(state, query)
    return {
      query,
      ambiguous: matches.length > 1,
      matches: matches.slice(0, 6).map((customer) => ({
        name: customer.name,
        phone: customer.phone ?? null,
        email: customer.email ?? null,
        bills: customer.invoices.length,
        billedPaise: customer.billedPaise,
        billed: formatINR(customer.billedPaise),
        paidPaise: customer.paidPaise,
        paid: formatINR(customer.paidPaise),
        outstandingPaise: customer.outstandingPaise,
        outstanding: formatINR(customer.outstandingPaise),
        lastInvoice: customer.lastInvoiceNumber ?? null,
      })),
    }
  }

  if (name === "get_customer_outstanding") {
    const query = text(args.query)
    const matches = searchCustomers(state, query)
    return {
      query,
      ambiguous: matches.length > 1,
      matches: matches.slice(0, 6).map((customer) => ({
        name: customer.name,
        phone: customer.phone ?? null,
        outstandingPaise: customer.outstandingPaise,
        outstanding: formatINR(customer.outstandingPaise),
        totalBilled: formatINR(customer.billedPaise),
        totalPaid: formatINR(customer.paidPaise),
      })),
    }
  }

  if (name === "get_recent_transactions") {
    const limit = Math.min(20, Math.max(1, Math.round(numberValue(args.limit, 5))))
    const invoiceByOrder = new Map(
      state.invoices.map((invoice) => [invoice.orderId, invoice])
    )
    const transactions = state.orders
      .filter((order) => order.status === "FINALIZED" && order.finalizedAt)
      .sort(
        (a, b) =>
          new Date(b.finalizedAt ?? b.updatedAt).getTime() -
          new Date(a.finalizedAt ?? a.updatedAt).getTime()
      )
      .slice(0, limit)
      .map((order) => ({
        invoice: invoiceByOrder.get(order.id)?.number ?? null,
        order: order.code,
        customer: order.customerName,
        items: order.items.length,
        totalPaise: order.totalPaise,
        total: formatINR(order.totalPaise),
        at: order.finalizedAt ?? order.updatedAt,
      }))
    return { count: transactions.length, transactions }
  }

  if (name === "get_priority_list") {
    const carts = state.orders
      .filter((order) =>
        ["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)
      )
      .slice()
      .sort((a, b) => {
        const priority = priorityWeight(a.priority) - priorityWeight(b.priority)
        return priority !== 0
          ? priority
          : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      })
      .map((order) => ({
        code: order.code,
        customer: order.customerName,
        status: order.status,
        priority: order.priority,
        items: order.items.length,
        total: formatINR(order.totalPaise),
        active: order.id === state.activeOrderId,
      }))
    const tasks = state.tasks
      .filter((task) => !task.done)
      .slice()
      .sort((a, b) => priorityWeight(a.priority) - priorityWeight(b.priority))
      .slice(0, 10)
      .map((task) => ({
        title: task.title,
        priority: task.priority,
        due: task.dueLabel ?? null,
      }))
    const counts = { URGENT: 0, HIGH: 0, NORMAL: 0, LOW: 0 }
    for (const order of state.orders) {
      if (["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)) {
        counts[order.priority] += 1
      }
    }
    return { carts: carts.slice(0, 10), tasks, counts, totalCarts: carts.length }
  }

  if (name === "get_business_summary") {
    const todayOrders = salesForPeriod(state.orders, "today", now)
    const revenuePaise = todayOrders.reduce((sum, order) => sum + order.totalPaise, 0)
    const profit = profitForOrders(todayOrders)
    const customers = allCustomers(state)
    const duesPaise = customers.reduce(
      (sum, customer) => sum + Math.max(0, customer.outstandingPaise),
      0
    )
    const lowProducts = state.products
      .filter((product) => lowStock(product))
      .sort((a, b) => available(a) - available(b))
    const pendingCarts = state.orders.filter((order) =>
      ["DRAFT", "ON_HOLD", "PENDING", "READY"].includes(order.status)
    )
    const urgentCarts = pendingCarts.filter((order) => order.priority === "URGENT")
    const pendingDeliveries = context.deliveries.filter(
      (record) => !["Delivered", "Cancelled"].includes(deliveryStatus(record))
    ).length
    return {
      today: {
        revenuePaise,
        revenue: formatINR(revenuePaise),
        bills: todayOrders.length,
      },
      profitToday: {
        grossProfitPaise: profit.complete?profit.grossProfitPaise:null,
        grossProfit: profit.complete?formatINR(profit.grossProfitPaise):"Missing purchase costs",
        complete: profit.complete,
        missingCostItems: profit.missing,
      },
      dues: {
        customers: customers.filter((customer) => customer.outstandingPaise > 0).length,
        totalPaise: duesPaise,
        total: formatINR(duesPaise),
      },
      lowStock: {
        count: lowProducts.length,
        items: lowProducts.slice(0, 5).map((product) => productLine(product)),
      },
      pendingCarts: {
        count: pendingCarts.length,
        urgent: urgentCarts.length,
      },
      pendingDeliveries,
    }
  }

  throw new Error(`Unknown read tool: ${name}`)
}

export type WriteResult =
  | { ok: true; state: AppState; result: Record<string, unknown> }
  | {
      ok: false
      error: string
      code?: "not_found" | "ambiguous" | "invalid"
      candidates?: string[]
    }

const roundStock = (value: number) => Math.round(value * 1000) / 1000

function writeFailure(
  message: string,
  code: "not_found" | "ambiguous" | "invalid" = "invalid",
  candidates?: string[]
): WriteResult {
  return { ok: false, error: message, code, candidates }
}

/**
 * Apply one confirmed write tool to a snapshot. The caller saves the returned
 * state with an optimistic revision check. No database access happens here.
 */
export function applyWriteTool(
  name: string,
  args: Record<string, unknown>,
  state: AppState,
  now = new Date().toISOString()
): WriteResult {
  if (name === "add_priority_item") {
    const title = text(args.title)
    if (!title) return writeFailure("The task needs a title.")
    const rawPriority = text(args.priority).toUpperCase()
    const priority: Priority = ["LOW", "NORMAL", "HIGH", "URGENT"].includes(
      rawPriority
    )
      ? (rawPriority as Priority)
      : "NORMAL"
    const task = {
      id: `task-${newId()}`,
      title,
      priority,
      done: false,
      dueLabel: text(args.due_label) || undefined,
      createdAt: now,
    }
    return {
      ok: true,
      state: { ...state, tasks: [task, ...state.tasks] },
      result: {
        id: task.id,
        title: task.title,
        priority: task.priority,
        due: task.dueLabel ?? null,
      },
    }
  }

  if (name === "update_inventory") {
    const productResult = resolveProduct(state, text(args.product))
    if (!productResult.ok) {
      return writeFailure(
        productResult.message,
        productResult.code,
        productResult.candidates
      )
    }
    const product = productResult.value
    const quantity = roundStock(numberValue(args.quantity, NaN))
    if (!Number.isFinite(quantity) || quantity < 0) {
      return writeFailure("Enter a valid stock quantity.")
    }
    const mode = ["set", "add", "remove"].includes(text(args.mode))
      ? text(args.mode)
      : "set"
    const next =
      mode === "add"
        ? roundStock(product.stock + quantity)
        : mode === "remove"
          ? roundStock(product.stock - quantity)
          : quantity
    if (next < 0) {
      return writeFailure(
        `${product.name} has only ${formatQty(available(product))} ${UNIT_META[product.stockUnit].short} in stock.`
      )
    }
    if(!validProduct({...product,stock:next}))return writeFailure("Use the batch register to reduce tracked stock.")
    const products = state.products.map((entry) =>
      entry.id === product.id ? { ...entry, stock: next } : entry
    )
    return {
      ok: true,
      state: {
        ...state,
        products,
        stockChanges: next === product.stock ? state.stockChanges : [
          ...(state.stockChanges ?? []),
          { productId:product.id, product: product.name, before: product.stock, after: next, unit: product.stockUnit, at: now },
        ],
      },
      result: {
        productId: product.id,
        product: product.name,
        previousStock: product.stock,
        stock: next,
        unit: UNIT_META[product.stockUnit].short,
        stockLabel: `${formatQty(next)} ${UNIT_META[product.stockUnit].short}`,
      },
    }
  }

  if (name === "generate_bill") {
    const orderResult = resolveOrder(state, text(args.order) || undefined)
    if (!orderResult.ok) {
      return writeFailure(
        orderResult.message,
        orderResult.code,
        orderResult.candidates
      )
    }
    const order = orderResult.value
    const result=createInvoiceFor(state,order.id,[],now,"voice")
    const i=result.invoice
    if(!i)return writeFailure(result.error??"Billing failed.")
    return {ok:true,state:result.state,result:{alreadyBilled:!!result.idempotent,invoiceId:i.id,invoice:i.number,order:order.code,customer:i.customerName,totalPaise:i.totalPaise,total:formatINR(i.totalPaise),items:i.items.length}}
  }

  if (name === "record_customer_payment") {
    const customerResult = resolveCustomer(
      state,
      text(args.customer),
      text(args.phone) || undefined
    )
    if (!customerResult.ok) {
      return writeFailure(
        customerResult.message,
        customerResult.code,
        customerResult.candidates
      )
    }
    const customer = customerResult.value
    if (customer.outstandingPaise <= 0) {
      return writeFailure(`${customer.name} has nothing outstanding.`)
    }
    const raw=numberValue(args.amount_rupees, NaN)*100
    const amountPaise = Math.round(raw)
    if(Math.abs(raw-amountPaise)>1e-6)return writeFailure("Use up to two decimal places.")
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return writeFailure("Enter a valid amount received.")
    }
    if (amountPaise > customer.outstandingPaise) {
      return writeFailure(
        `${customer.name} owes only ${formatINR(customer.outstandingPaise)}.`
      )
    }
    const rawMethod = text(args.method).toLowerCase()
    if(rawMethod&&!["cash","upi","card","other"].includes(rawMethod))return writeFailure("Invalid method.")
    const method=(rawMethod||"cash") as Payment["method"]
    let next
    try{
      next=collect(state,customerKey(customer.name,customer.phone),[{amountPaise,method}],undefined,"voice",now)
    }catch(e){return writeFailure((e as Error).message)}
    const payment=next.payments[0]
    next.payments=next.payments.map(p=>p.transactionId===payment.transactionId?{...p,note:text(args.note)||undefined}:p)
    return {
      ok:true,state:next,
      result: {
        paymentId: payment.id,
        customer: customer.name,
        amountPaise,
        amount: formatINR(amountPaise),
        method: payment.method,
        outstandingBeforePaise: customer.outstandingPaise,
        outstandingBefore: formatINR(customer.outstandingPaise),
        outstandingAfterPaise: customer.outstandingPaise - amountPaise,
        outstandingAfter: formatINR(customer.outstandingPaise - amountPaise),
      },
    }
  }

  throw new Error(`Unknown write tool: ${name}`)
}

export function deliveryResult(record: DeliveryRecord, order?: Order) {
  const status = record.history.at(-1)?.status ?? "Placed"
  return {
    tracking: record.tracking,
    status,
    order: order?.code ?? null,
    customer: order?.customerName ?? null,
    history: record.history,
  }
}
