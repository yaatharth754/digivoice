import type { Operation } from "./voice-tools"
import { planSchema } from "./voice-tools"
import type { AppState, Order, Product } from "../digivoice/types"
import {
  areUnitsCompatible,
  convertQuantity,
  formatINR,
  customerKey,
  invoiceDues,
  nextOrderCode,
  recalculateOrder,
} from "../digivoice/billing"
import { buildCustomerProfiles } from "../digivoice/customer-360"
import { applyDiscountAction } from "../digivoice/discounts"
import {
  available,
  batchChange,
  collect,
  createInvoiceFor,
  lowStock,
  returnLines,
  stockValue,
  today,
  validProduct,
  wasteStock,
} from "../digivoice/transactions"
import { intelligence } from "../digivoice/intelligence"
import { applyWriteTool, runReadTool } from "./tool-executor"
import { dateKeyInIst } from "./periods"
import { sameNameOrPhonetic } from "./resolve"

function argumentsOf<T extends Operation>(operation: T) {
  const { tool, ...fields } = operation
  if (!tool) throw Error("Missing operation.")
  return fields
}

const money = (rupees: number) => Math.round(rupees * 100)
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()
const active = (o: Order) => !["CANCELLED", "FINALIZED"].includes(o.status)
function one<T>(rows: T[], what: string) {
  if (rows.length !== 1)
    throw Error(
      rows.length
        ? "Multiple matches for " + what + ". Please specify the exact record."
        : "Could not find " + what + "."
    )
  return rows[0]
}
function matchCustomer<T extends { name?: string; customerName?: string }>(
  rows: T[],
  query: string,
  allowFirstWord = true
) {
  const nameOf = (row: T) => row.customerName ?? row.name ?? ""
  const exact = rows.filter((row) => same(nameOf(row), query))
  if (exact.length) return exact
  const phonetic = rows.filter((row) => sameNameOrPhonetic(nameOf(row), query))
  if (phonetic.length) return phonetic
  if (!allowFirstWord) return []
  const token = query.trim().toLowerCase()
  if (token.length < 3 || token.includes(" ")) return []
  return rows.filter((row) => sameNameOrPhonetic(nameOf(row).split(/\s+/)[0] ?? "", query))
}
function matches(p: Product, key: string, phonetic = false) {
  return [p.name, ...p.aliases, p.barcode ?? ""].some((n) =>
    phonetic ? sameNameOrPhonetic(n, key) : same(n, key)
  )
}
function product(state: AppState, key: string) {
  const exact = state.products.filter((p) => matches(p, key))
  return one(
    exact.length ? exact : state.products.filter((p) => matches(p, key, true)),
    key
  )
}
function current(state: AppState) {
  return one(
    state.orders.filter((o) => o.id === state.activeOrderId && active(o)),
    "an active cart"
  )
}
function saveOrder(s: AppState, o: Order) {
  return { ...s, orders: s.orders.map((row) => (row.id === o.id ? o : row)) }
}
function report(s: AppState, op: Extract<Operation, { tool: "report" }>) {
  const query = op.query?.toLowerCase() ?? ""
  const includes = (value: string) => value.toLowerCase().includes(query)
  const lines = (rows: string[]) =>
    rows.slice(0, 30).join("\n") || "No matching records."
  switch (op.topic) {
    case "sales":
    case "profit": {
      const data = runReadTool(
        op.topic === "sales" ? "get_today_sales" : "get_daily_profit",
        { period: op.period ?? "today" },
        { state: s, deliveries: [] }
      )
      return (
        String(data.periodLabel) +
        " · " +
        op.topic +
        " " +
        String(data.revenue ?? data.grossProfit) +
        " · " +
        data.bills +
        " bills"
      )
    }
    case "stock":
    case "low_stock":
      return lines(
        s.products
          .filter(
            (p) =>
              p.active &&
              (!query || matches(p, query) || includes(p.name)) &&
              (op.topic === "stock" || lowStock(p))
          )
          .map(
            (p) =>
              p.name +
              " · " +
              available(p) +
              " " +
              p.stockUnit +
              " · " +
              formatINR(p.pricePaise)
          )
      )
    case "customer_history":
    case "dues": {
      const allProfiles = buildCustomerProfiles(
        s.invoices,
        s.payments,
        s.orders,
        s.customers
      )
      if (op.topic === "dues") {
        const profiles = allProfiles.filter((c) => includes(c.name))
        return lines(
          profiles
            .filter((c) => c.outstandingPaise > 0)
            .map((c) => c.name + " · " + formatINR(c.outstandingPaise))
        )
      }
      const matched = op.query
        ? matchCustomer(allProfiles, op.query)
        : allProfiles
      const customer = one(matched.length ? matched : allProfiles.filter((c) => includes(c.name)), "customer")
      return lines(
        customer.purchases.map(
          (p) =>
            p.number +
            " · " +
            formatINR(p.totalPaise) +
            " · " +
            (p.outstandingPaise > 0
              ? formatINR(p.outstandingPaise) + " due"
              : "Paid")
        )
      )
    }
    case "orders":
      return lines(
        s.orders
          .filter((o) => active(o) && includes(o.customerName))
          .map((o) => o.code + " · " + o.customerName + " · " + o.status)
      )
    case "cart": {
      const cart = current(s)
      return (
        cart.customerName +
        " · " +
        formatINR(cart.totalPaise) +
        "\n" +
        lines(cart.items.map((i) => i.quantity + " " + i.unit + " " + i.name))
      )
    }
    case "tasks":
      return lines(s.tasks.filter((t) => !t.done).map((t) => t.title))
    case "expenses":
      return lines(
        (s.expenses ?? [])
          .filter((e) => dateKeyInIst(e.at) === today())
          .map((e) => e.description + " · " + formatINR(e.amountPaise))
      )
    case "briefing":
      return intelligence(s).briefing
    case "expiry":
      return lines(intelligence(s).alerts)
    case "reorder":
      return lines(intelligence(s).purchase)
    case "out_of_stock":
      return lines(
        s.products
          .filter((p) => p.active && available(p) <= 0)
          .map((p) => p.name)
      )
    case "valuation": {
      const retail = s.products
        .filter((p) => p.active)
        .reduce((sum, p) => sum + (stockValue(p, false) ?? 0), 0)
      return `Retail stock value · ${formatINR(retail)}`
    }
    case "forecast":
      return lines(intelligence(s).forecast.map((f) => f.reason))
  }
}

// Preflight the full sequence on immutable snapshots. No I/O or commits here.
export function preparePlan(base: AppState, input: Operation[]) {
  const steps = planSchema.parse(input)
  let state = base
  const now = new Date().toISOString()
  const results: string[] = []
  const effects: Extract<
    Operation,
    { tool: "navigate" | "set_theme" | "invoice_file" | "export_records" }
  >[] = []
  let newBill = ""
  for (const op of steps) {
    const s = state
    switch (op.tool) {
      case "clarify":
        throw Error(op.question)
      case "report":
        results.push(report(s, op))
        break
      case "set_theme":
      case "navigate":
      case "export_records":
        effects.push(op)
        break
      case "invoice_file": {
        const number = op.invoice === "current" ? newBill : op.invoice
        const bill = one(
          s.invoices.filter((i) => same(i.number, number)),
          "invoice"
        )
        if (op.mode === "email" && !bill.customerEmail)
          throw Error("Add a customer email before preparing a draft.")
        effects.push({ ...op, invoice: bill.number })
        break
      }
      case "shop_settings": {
        const patch = argumentsOf(op)
        if (!Object.keys(patch).length)
          throw Error("Which setting should change?")
        const shop = { ...s.shop, ...patch }
        state = {
          ...s,
          shop,
          invoices: s.invoices.map((i) =>
            i.shop ? i : { ...i, shop: s.shop }
          ),
          orders: s.orders.map((o) =>
            active(o) && patch.taxPercent !== undefined
              ? recalculateOrder(
                  {
                    ...o,
                    items: o.items.map((i) => ({
                      ...i,
                      taxPercent: shop.taxPercent,
                    })),
                  },
                  shop.taxPercent
                )
              : o
          ),
        }
        results.push("Shop settings · " + Object.keys(patch).join(", "))
        break
      }
      case "create_product": {
        if (op.barcode && !/^\d{8,14}$/.test(op.barcode))
          throw Error("Barcode must be 8 to 14 digits.")
        if (
          s.products.some(
            (p) => matches(p, op.name) || (op.barcode && matches(p, op.barcode))
          )
        )
          throw Error("Product or barcode already exists.")
        const p: Product = {
          id: crypto.randomUUID(),
          active: true,
          name: op.name,
          category: op.category ?? "Uncategorised",
          aliases: op.aliases ?? [],
          barcode: op.barcode,
          hsn: op.hsn ?? "—",
          ...(op.minimumStock !== undefined ? { minimumStock: op.minimumStock } : {}),
          ...(op.reorderLevel !== undefined ? { reorderLevel: op.reorderLevel } : {}),
          ...(op.supplier ? { supplier: op.supplier } : {}),
          pricePaise: money(op.price),
          costPaise: op.cost === undefined ? undefined : money(op.cost),
          unit: op.unit,
          stockUnit: op.unit,
          stock: op.stock,
          createdVia: "voice",
        }
        if (!validProduct(p)) throw Error("Check the new product details.")
        state = {
          ...s,
          products: [p, ...s.products],
          stockChanges:
            p.stock > 0
              ? [
                  ...(s.stockChanges ?? []),
                  {
                    productId: p.id,
                    product: p.name,
                    before: 0,
                    after: p.stock,
                    unit: p.stockUnit,
                    reason: "Opening stock",
                    at: now,
                  },
                ]
              : s.stockChanges,
        }
        results.push(
          p.name +
            " · " +
            p.stock +
            " " +
            p.unit +
            " · " +
            formatINR(p.pricePaise)
        )
        break
      }
      case "edit_product": {
        const { product: key, price, cost, ...patch } = argumentsOf(op)
        if (patch.barcode && !/^\d{8,14}$/.test(patch.barcode))
          throw Error("Barcode must be 8 to 14 digits.")
        const old = product(s, key)
        const updated = {
          ...old,
          ...patch,
          pricePaise: price === undefined ? old.pricePaise : money(price),
          costPaise: cost === undefined ? old.costPaise : money(cost),
        }
        if (
          !validProduct(updated) ||
          (updated.barcode &&
            s.products.some(
              (p) => p.id !== old.id && p.barcode === updated.barcode
            ))
        )
          throw Error("Check product details and barcode.")
        state = {
          ...s,
          products: s.products.map((p) => (p.id === old.id ? updated : p)),
        }
        results.push(
          updated.name +
            " · " +
            formatINR(updated.pricePaise) +
            " · " +
            (updated.active ? "active" : "inactive")
        )
        break
      }
      case "stock": {
        const p = product(s, op.product)
        const quantity = convertQuantity(op.quantity, op.unit, p.stockUnit)
        if (quantity === undefined) throw Error("Incompatible stock unit.")
        const write = applyWriteTool(
          "update_inventory",
          { product: p.name, mode: op.mode, quantity },
          s
        )
        if (!write.ok) throw Error(write.error)
        state = write.state
        results.push(p.name + " · " + write.result.stockLabel)
        break
      }
      case "receive_batch":
      case "waste": {
        const p = product(s, op.product)
        state =
          op.tool === "waste"
            ? wasteStock(s, p.id, op.quantity, op.reason, op.unit, op.code)
            : batchChange(s, p.id, {
                code: op.code,
                quantity: op.quantity,
                made: op.made,
                expiry: op.expiry,
                costPaise: money(op.cost),
              })
        results.push(
          p.name +
            (op.code ? " · batch " + op.code : "") +
            " · " +
            product(state, p.name).stock +
            " " +
            p.stockUnit
        )
        break
      }
      case "customer": {
        const contact = argumentsOf(op)
        if (
          buildCustomerProfiles(
            s.invoices,
            s.payments,
            s.orders,
            s.customers
          ).some(
            (c) =>
              same(c.name, contact.name) ||
              c.key === customerKey(contact.name, contact.phone)
          )
        )
          throw Error("Customer already exists.")
        state = { ...s, customers: [...(s.customers ?? []), contact] }
        results.push("Customer · " + contact.name)
        break
      }
      case "open_cart": {
        const carts = s.orders.filter(active)
        const byCode = carts.filter((o) => same(o.code, op.customer))
        const found = byCode.length
          ? byCode
          : matchCustomer(carts, op.customer, !op.create)
        if (found.length) {
          const cart = one(found, op.customer)
          state = { ...s, activeOrderId: cart.id }
          results.push(cart.code + " · " + cart.customerName)
          break
        }
        if (!op.create) throw Error("No open cart for " + op.customer)
        if (carts.length >= (s.shop.maxActiveCarts ?? 5))
          throw Error("The active cart limit has been reached.")
        const allProfiles = buildCustomerProfiles(
          s.invoices,
          s.payments,
          s.orders,
          s.customers
        )
        const profiles = matchCustomer(allProfiles, op.customer, false)
        const c = profiles.length ? one(profiles, op.customer) : undefined
        const cart: Order = {
          id: crypto.randomUUID(),
          code: nextOrderCode(s.orders),
          customerName: c?.name ?? op.customer,
          customerEmail: c?.email,
          customerPhone: c?.phone,
          items: [],
          history: [],
          priority: "NORMAL",
          status: "DRAFT",
          subtotalPaise: 0,
          discountPaise: 0,
          taxPaise: 0,
          totalPaise: 0,
          createdAt: now,
          updatedAt: now,
        }
        state = { ...s, activeOrderId: cart.id, orders: [cart, ...s.orders] }
        results.push(cart.code + " · " + cart.customerName)
        break
      }
      case "cart_status":
      case "cart_details": {
        const fields = argumentsOf(op)
        const targetKey = op.tool === "cart_status" ? op.order : undefined
        const deliveryOnly =
          op.tool === "cart_status" &&
          Boolean(op.delivery) &&
          op.status === undefined &&
          op.priority === undefined
        const cart = targetKey
          ? one(
              (() => {
                const eligible = s.orders.filter((o) =>
                  deliveryOnly ? o.status !== "CANCELLED" : active(o)
                )
                const byCode = eligible.filter((o) => same(o.code, targetKey))
                return byCode.length ? byCode : matchCustomer(eligible, targetKey)
              })(),
              targetKey
            )
          : current(s)
        const patch = { ...fields }
        delete (patch as { order?: string }).order
        if (!Object.keys(patch).length) throw Error("Specify a cart change.")
        if (
          op.tool === "cart_status" &&
          op.status === "READY" &&
          !cart.items.length
        )
          throw Error("Cart is empty.")
        if (
          op.tool === "cart_status" &&
          op.status === "CANCELLED" &&
          cart.invoiceId
        )
          throw Error("Cannot cancel an order that already has an invoice.")
        state = saveOrder(s, { ...cart, ...patch, updatedAt: now })
        if (!active({ ...cart, ...patch }))
          state.activeOrderId = state.orders.find(active)?.id ?? ""
        results.push(cart.code + " · " + Object.values(patch).join(" · "))
        break
      }
      case "cart_item":
      case "discount": {
        const cart = current(s)
        const p = op.product ? product(s, op.product) : undefined
        if (op.tool === "discount") {
          const outcome = applyDiscountAction(
            s,
            p
              ? {
                  kind: op.percent ? "SET_ITEM" : "CLEAR_ITEM",
                  itemId: one(
                    cart.items.filter((i) => i.productId === p.id),
                    p.name
                  ).id,
                  orderId: cart.id,
                  discountPercent: op.percent,
                }
              : {
                  kind: "SET_BILL",
                  orderId: cart.id,
                  discountPercent: op.percent,
                }
          )
          if (!outcome.ok) throw Error(outcome.message)
          state = outcome.state
        } else if (p) {
          if (op.mode !== "remove" && !op.quantity)
            throw Error("Specify quantity for " + p.name)
          if (op.mode === "add") {
            const outcome = applyDiscountAction(s, {
              kind: "ADD_ITEMS",
              orderId: cart.id,
              mergeExisting: true,
              items: [
                {
                  productId: p.id,
                  quantity: op.quantity!,
                  unit: op.unit ?? p.unit,
                  discountPercent: 0,
                },
              ],
            })
            if (!outcome.ok) throw Error(outcome.message)
            state = outcome.state
          } else {
            const line = one(
              cart.items.filter(
                (i) =>
                  i.productId === p.id &&
                  (!op.unit || areUnitsCompatible(op.unit, i.unit))
              ),
              p.name
            )
            const converted =
              op.quantity !== undefined
                ? convertQuantity(op.quantity, op.unit ?? line.unit, line.unit)
                : undefined
            if (op.quantity !== undefined && converted === undefined)
              throw Error("Incompatible unit for " + p.name + ".")
            if (
              op.mode === "remove" &&
              converted !== undefined &&
              converted > line.quantity
            )
              throw Error("Removal exceeds cart quantity.")
            const quantity =
              op.mode === "set"
                ? converted!
                : Math.max(
                    0,
                    Math.round((line.quantity - (converted ?? line.quantity)) * 1000) /
                      1000
                  )
            const items = cart.items.flatMap((i) =>
              i.id !== line.id ? [i] : quantity > 0 ? [{ ...i, quantity }] : []
            )
            state = saveOrder(
              s,
              recalculateOrder(
                {
                  ...cart,
                  items,
                  updatedAt: now,
                  history: [
                    ...cart.history,
                    { label: op.mode, items: cart.items, at: Date.now() },
                  ].slice(-10),
                },
                s.shop.taxPercent
              )
            )
          }
        }
        results.push(
          cart.customerName + " · " + formatINR(current(state).totalPaise)
        )
        break
      }

      case "checkout": {
        const cart = current(s)
        const ready = saveOrder(s, { ...cart, status: "READY" })
        const sale = createInvoiceFor(
          ready,
          cart.id,
          op.payments.map((p) => ({
            method: p.method,
            amountPaise: money(p.amount),
            reference: p.reference,
          })),
          now,
          "voice"
        )
        if (!sale.invoice || sale.error)
          throw Error(sale.error ?? "Checkout failed.")
        state = sale.state
        newBill = sale.invoice.number
        const due = invoiceDues(state.invoices, state.payments).get(
          sale.invoice.id
        )!
        results.push(
          newBill +
            " · " +
            formatINR(sale.invoice.totalPaise) +
            " · " +
            (due ? formatINR(due) + " due" : "Paid")
        )
        break
      }
      case "payment": {
        const allProfiles = buildCustomerProfiles(
          s.invoices,
          s.payments,
          s.orders,
          s.customers
        )
        const byPhone = allProfiles.filter((c) => c.phone === op.customer)
        const c = one(
          byPhone.length ? byPhone : matchCustomer(allProfiles, op.customer, true),
          op.customer
        )
        state = collect(
          s,
          c.key,
          [
            {
              amountPaise: money(op.amount),
              method: op.method,
              reference: op.reference,
            },
          ],
          undefined,
          "voice"
        )
        results.push(
          c.name +
            " · " +
            formatINR(money(op.amount)) +
            " · balance " +
            formatINR(c.outstandingPaise - money(op.amount))
        )
        break
      }
      case "return_item": {
        const bill = one(
          s.invoices.filter((i) => same(i.number, op.invoice)),
          "invoice"
        )
        const line = one(
          bill.items.filter((i) => same(i.name, op.product)),
          op.product
        )
        state = returnLines(s, bill.id, [line.id], op.reason, op.method)
        results.push("Return · " + bill.number + " · " + line.name)
        break
      }
      case "expense": {
        if (s.closings?.some((c) => c.date === today()))
          throw Error("Cash drawer already closed.")
        state = {
          ...s,
          expenses: [
            {
              description: op.description,
              amountPaise: money(op.amount),
              id: crypto.randomUUID(),
              at: now,
            },
            ...(s.expenses ?? []),
          ],
        }
        results.push(op.description + " · " + formatINR(money(op.amount)))
        break
      }
      case "close_day": {
        if (s.closings?.some((c) => c.date === today()))
          throw Error("Cash drawer already closed.")
        const receivedPaise = s.payments
          .filter(
            (p) => p.method === "cash" && dateKeyInIst(p.createdAt) === today()
          )
          .reduce((sum, p) => sum + p.amountPaise, 0)
        const closing = {
          at: now,
          date: today(),
          receivedPaise,
          openingPaise: money(op.opening),
          payoutsPaise: money(op.payouts),
          countedPaise: money(op.counted),
        }
        if (closing.openingPaise + receivedPaise < closing.payoutsPaise)
          throw Error("Payouts exceed opening cash plus cash receipts.")
        state = { ...s, closings: [...(s.closings ?? []), closing] }
        results.push(
          "Cash variance · " +
            formatINR(
              closing.countedPaise -
                closing.openingPaise -
                receivedPaise +
                closing.payoutsPaise
            )
        )
        break
      }
      case "task": {
        if (op.mode === "add") {
          const r = applyWriteTool(
            "add_priority_item",
            { title: op.title, priority: op.priority, due_label: op.due },
            s
          )
          if (!r.ok) throw Error(r.error)
          state = r.state
        } else {
          const task = one(
            s.tasks.filter((t) => same(t.title, op.title)),
            op.title
          )
          state = {
            ...s,
            tasks: s.tasks.flatMap((t) =>
              t.id !== task.id
                ? [t]
                : op.mode === "remove"
                  ? []
                  : [{ ...t, done: true }]
            ),
          }
        }
        results.push("Task · " + op.title + " · " + op.mode)
        break
      }
    }
  }
  return { state, results, effects }
}
