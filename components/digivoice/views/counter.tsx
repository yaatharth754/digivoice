"use client"
import {available} from "@/lib/digivoice/transactions"
import {MessageOrders} from "../retail"

import * as React from "react"
import {
  ArrowRight,
  Check,
  CircleAlert,
  Clock,
  Mail,
  Minus,
  Pause,
  Phone,
  Plus,
  ReceiptText,
  RotateCcw,
  RotateCw,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
} from "lucide-react"

import { AddToCartButton } from "@/components/kokonutui/cart-button"
import HoldButton from "@/components/kokonutui/hold-button"
import ParticleButton from "@/components/kokonutui/particle-button"
import SplitFlapText from "@/components/kokonutui/split-flap-text"
import {
  EmptyBlock,
  LabelChip,
  Panel,
  PriorityPill,
  SectionHeader,
  StatusPill,
} from "@/components/digivoice/ui"
import {
  ActionButton,
  Field,
  inputClass,
  reportResult,
} from "@/components/digivoice/view-kit"
import {
  clockTime,
  formatINR,
  itemDiscountPaise,
  formatQty,
  unitPriceLabel,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { isEditable, useDigiVoice } from "@/lib/digivoice/store"
import type { Order, Priority, Unit } from "@/lib/digivoice/types"
import { cn } from "@/lib/utils"

const PRIORITIES: Priority[] = ["LOW", "NORMAL", "HIGH", "URGENT"]

function stepForUnit(unit: Unit) {
  if (unit === "kg" || unit === "litre") return 0.5
  if (unit === "g" || unit === "ml") return 100
  return 1
}

export default function CounterView() {
  const {
    state,
    activeOrder,
    activeCarts,
    createOrder,
    switchOrder,
    addItem,
    setItemQuantity,
    setItemDiscount,
    removeItem,
    undoOrder,
    redoOrder,
    holdOrder,
    markReady,
    setPriority,
    requestConfirmation,
    notify,
    setView,
  } = useDigiVoice()
  const [query, setQuery] = React.useState("")
  const [newName, setNewName] = React.useState("")

  const products = state.products.filter(
    (product) =>
      product.active &&
      (query.trim() === "" ||
        product.name.toLowerCase().includes(query.toLowerCase()) ||
        product.aliases.some((alias) =>
          alias.toLowerCase().includes(query.toLowerCase())
        ))
  )

  if (!activeOrder) {
    return (
      <div className="space-y-4">
        <MessageOrders/><SectionHeader
          description="Open a cart to add items, hold it for later, or bill it."
          eyebrow="Counter"
          title="No cart is open"
        />
        <EmptyBlock
          action={
            <ActionButton onClick={() => reportResult(notify, createOrder(newName))}>
              <Plus className="size-4" />
              Open a new cart
            </ActionButton>
          }
          description="Create a cart for a walk-in customer, then add items by voice or tap."
          icon={<ShoppingCart className="size-5" />}
          title="Start the next bill"
        />
      </div>
    )
  }

  const editable = isEditable(activeOrder)
  const invoice = state.invoices.find((entry) => entry.orderId === activeOrder.id)
  const readyCount = activeCarts.filter((order) => order.status === "READY").length

  return (
    <div className="space-y-4">
      <MessageOrders/><SectionHeader
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ActionButton
              disabled={activeCarts.length >= (state.shop.maxActiveCarts ?? 5)}
              onClick={() => {
                const result = createOrder(newName.trim() || undefined)
                if (result.ok) setNewName("")
                reportResult(notify, result)
              }}
              size="sm"
              tone="secondary"
            >
              <Plus className="size-3.5" />
              New cart
            </ActionButton>
            <ActionButton onClick={() => setView("queue")} size="sm" tone="ghost">
              Queue
              <ArrowRight className="size-3.5" />
            </ActionButton>
          </div>
        }
        description={`Up to ${state.shop.maxActiveCarts ?? 5} active carts. Edit items while draft or on hold.`}
        eyebrow="Counter"
        title="Billing counter"
      />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {activeCarts.map((order) => (
          <button
            aria-current={order.id === activeOrder.id ? "true" : undefined}
            className={cn(
              "flex min-w-[170px] shrink-0 flex-col items-start gap-1 rounded-2xl border px-3 py-2 text-left transition",
              order.id === activeOrder.id
                ? "border-primary/40 bg-primary text-primary-foreground shadow-[0_14px_30px_-22px_rgba(0,0,80,0.9)]"
                : "border-border/70 bg-card/60 hover:border-ring/40 hover:bg-card"
            )}
            key={order.id}
            onClick={() => switchOrder(order.id)}
            type="button"
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className="truncate font-medium text-xs">{order.customerName}</span>
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  order.priority === "URGENT"
                    ? "bg-red-500"
                    : order.priority === "HIGH"
                      ? "bg-orange-500"
                      : order.priority === "LOW"
                        ? "bg-zinc-400"
                        : "bg-sky-500"
                )}
              />
            </span>
            <span
              className={cn(
                "text-[10px] tabular",
                order.id === activeOrder.id
                  ? "text-primary-foreground/70"
                  : "text-muted-foreground"
              )}
            >
              {order.code} · {formatINR(order.totalPaise)}
            </span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 font-semibold text-[9px] uppercase tracking-wide",
                order.id === activeOrder.id
                  ? "bg-primary-foreground/15"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {order.status.replace("_", " ").toLowerCase()}
            </span>
          </button>
        ))}
        <div className="flex min-w-[190px] shrink-0 items-center gap-2 rounded-2xl border border-border/60 border-dashed bg-card/35 p-2">
          <input
            aria-label="New customer name"
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background/70 px-2 text-xs outline-none focus:border-ring"
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Priya…"
            value={newName}
          />
          <button
            aria-label="Open cart"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
            disabled={activeCarts.length >= (state.shop.maxActiveCarts ?? 5)}
            onClick={() => {
              const result = createOrder(newName.trim() || undefined)
              if (result.ok) setNewName("")
              reportResult(notify, result)
            }}
            type="button"
          >
            <Plus className="size-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <div className="border-border/60 border-b bg-card/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate font-display text-2xl tracking-tight">
                      {activeOrder.customerName}
                    </h2>
                    <StatusPill status={activeOrder.status} />
                    <PriorityPill priority={activeOrder.priority} />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <SplitFlapText
                      className="text-[11px]"
                      length={8}
                      text={activeOrder.code}
                      tileClassName="bg-primary text-primary-foreground"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      opened {clockTime(activeOrder.createdAt)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PRIORITIES.map((priority) => (
                    <button
                      className={cn(
                        "h-7 rounded-full border px-2 text-[10px] font-semibold uppercase tracking-wide transition",
                        activeOrder.priority === priority
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      )}
                      key={priority}
                      onClick={() => reportResult(notify, setPriority(activeOrder.id, priority))}
                      type="button"
                    >
                      {priority}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <HoldButton
                  holdDuration={850}
                  holdingLabel="Hold on…"
                  onHoldComplete={() =>
                    reportResult(notify, holdOrder(activeOrder.id))
                  }
                  variant="green"
                >
                  {activeOrder.status === "ON_HOLD" ? "Resume cart" : "Hold cart"}
                </HoldButton>
                <button
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 font-medium text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                  disabled={activeOrder.history.length === 0}
                  onClick={() => reportResult(notify, undoOrder(activeOrder.id))}
                  type="button"
                >
                  <RotateCcw className="size-3.5" />
                  Undo
                </button>
                <button
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 font-medium text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                  disabled={(activeOrder.redoHistory?.length ?? 0) === 0}
                  onClick={() => reportResult(notify, redoOrder(activeOrder.id))}
                  type="button"
                >
                  <RotateCw className="size-3.5" />
                  Redo
                </button>
                <HoldButton
                  holdDuration={900}
                  holdingLabel="Keep holding to cancel…"
                  onHoldComplete={() => requestConfirmation("CANCEL_ORDER", activeOrder.id)}
                  variant="red"
                >
                  Hold to cancel
                </HoldButton>
              </div>
            </div>

            <div className="p-4">
              {activeOrder.items.length === 0 ? (
                <EmptyBlock
                  description="Search the catalogue below or speak “add 2 kg basmati rice”."
                  icon={<ShoppingCart className="size-5" />}
                  title="This cart is empty"
                />
              ) : (
                <ul className="divide-y divide-border/50">
                  {activeOrder.items.map((item) => {
                    const step = stepForUnit(item.unit)
                    return (
                      <li className="py-3 first:pt-0 last:pb-0" key={item.id}>
                        <div className="flex flex-wrap items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-medium text-sm">{item.name}</p>
                              {itemDiscountPaise(item, item.lineTotalPaise) > 0 ? (
                                <LabelChip className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                                  {formatINR(itemDiscountPaise(item, item.lineTotalPaise))} off
                                </LabelChip>
                              ) : null}
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {unitPriceLabel(item.unitPricePaise, item.productUnit)} ·{" "}
                              {formatQty(item.quantity)} {UNIT_META[item.unit].short}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              aria-label={`Reduce ${item.name} quantity`}
                              className="flex size-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                              disabled={!editable}
                              onClick={() => {
                                const result = setItemQuantity(
                                  activeOrder.id,
                                  item.id,
                                  Math.max(0, item.quantity - step)
                                )
                                if (!result.ok) notify(result.message, "error")
                              }}
                              type="button"
                            >
                              <Minus className="size-3" />
                            </button>
                            <span className="min-w-12 text-center font-semibold text-xs tabular">
                              {formatQty(item.quantity)}{" "}
                              <span className="font-normal text-[10px] text-muted-foreground">
                                {UNIT_META[item.unit].short}
                              </span>
                            </span>
                            <button
                              aria-label={`Increase ${item.name} quantity`}
                              className="flex size-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                              disabled={!editable}
                              onClick={() => {
                                const result = setItemQuantity(
                                  activeOrder.id,
                                  item.id,
                                  item.quantity + step
                                )
                                if (!result.ok) notify(result.message, "error")
                              }}
                              type="button"
                            >
                              <Plus className="size-3" />
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1">
                              <span className="sr-only">Discount percent for {item.name}</span>
                              <input
                                className="h-7 w-14 rounded-lg border border-border bg-background/70 px-1.5 text-right text-[11px] tabular outline-none focus:border-ring disabled:opacity-40"
                                disabled={!editable}
                                max={100}
                                min={0}
                                onChange={(event) => {
                                  const result = setItemDiscount(
                                    activeOrder.id,
                                    item.id,
                                    Number(event.target.value) || 0
                                  )
                                  if (!result.ok) notify(result.message, "error")
                                }}
                                type="number"
                                value={item.discountPercent}
                              />
                              <span className="text-[10px] text-muted-foreground">%</span>
                            </label>
                            <span className="min-w-20 text-right font-semibold text-sm tabular">
                              {formatINR(item.lineTotalPaise)}
                            </span>
                            <button
                              aria-label={`Remove ${item.name}`}
                              className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-500/10"
                              disabled={!editable}
                              onClick={() => reportResult(notify, removeItem(activeOrder.id, item.id))}
                              type="button"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </Panel>

          <Panel className="p-4">
            <SectionHeader
              description="Tap the stepper to add. The cart keeps quantities in sync."
              eyebrow="Quick add"
              title="Add from the shelf"
            />
            <div className="relative mt-3">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                aria-label="Search products"
                className={cn(inputClass, "pl-9")}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search rice, doodh, paneer…"
                value={query}
              />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {products.slice(0, 8).map((product) => {
                const item = activeOrder.items.find(
                  (entry) => entry.productId === product.id && entry.unit === product.unit
                )
                return (
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card/50 p-2.5"
                    key={product.id}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-xs">{product.name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {unitPriceLabel(product.pricePaise, product.unit)} ·{" "}
                        {formatQty(available(product))} {UNIT_META[product.stockUnit].short} left
                      </p>
                    </div>
                    <div className={cn(!editable && "pointer-events-none opacity-40")}>
                      <AddToCartButton
                        max={30}
                        name={product.name}
                        onQuantityChange={(next) => {
                          if (!editable) {
                            notify("This cart is locked. Open a draft cart first.", "info")
                            return
                          }
                          if (next <= 0) {
                            if (item) reportResult(notify, removeItem(activeOrder.id, item.id))
                            return
                          }
                          if (item) {
                            const result = setItemQuantity(activeOrder.id, item.id, next)
                            if (!result.ok) notify(result.message, "error")
                          } else {
                            const result = addItem(product.id, next)
                            if (!result.ok) notify(result.message, "error")
                          }
                        }}
                        quantity={item?.quantity ?? 0}
                      />
                    </div>
                  </div>
                )
              })}
              {products.length === 0 ? (
                <p className="col-span-full px-1 py-4 text-muted-foreground text-sm">
                  No products match “{query}”.
                </p>
              ) : null}
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel className="p-4">
            <SectionHeader
              description="Deterministic paise math. Nothing is rounded until the final amount."
              eyebrow="Bill"
              title="Order summary"
            />
            <dl className="mt-3 space-y-1.5 text-sm">
              <Row label="Subtotal" value={formatINR(activeOrder.subtotalPaise)} />
              <Row
                label={`Discount${activeOrder.discountPaise ? "" : " (none)"}`}
                value={`−${formatINR(activeOrder.discountPaise)}`}
              />
              <Row
                label={state.shop.taxLabel || `Tax ${state.shop.taxPercent}%`}
                value={formatINR(activeOrder.taxPaise)}
              />
              <div className="my-2 h-px bg-border" />
              <div className="flex items-baseline justify-between gap-2">
                <dt className="font-medium">Grand total</dt>
                <dd className="font-display text-2xl tabular">
                  {formatINR(activeOrder.totalPaise)}
                </dd>
              </div>
            </dl>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <LabelChip>{activeOrder.items.length} line items</LabelChip>
              <LabelChip>{state.shop.invoicePrefix} prefix</LabelChip>
              {activeOrder.status === "READY" ? (
                <LabelChip className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  Ready to bill
                </LabelChip>
              ) : null}
            </div>

            <div className="mt-4 space-y-2">
              {invoice ? (
                <ActionButton
                  className="w-full"
                  onClick={() => setView("invoices")}
                  tone="secondary"
                >
                  <ReceiptText className="size-4" />
                  View invoice {invoice.number}
                </ActionButton>
              ) : activeOrder.status === "READY" ? (
                <ActionButton
                  className="w-full"
                  onClick={() => requestConfirmation("GENERATE_INVOICE", activeOrder.id)}
                >
                  <ReceiptText className="size-4" />
                  Generate invoice
                </ActionButton>
              ) : (
                <ParticleButton
                  className="w-full rounded-full"
                  onClick={async () => {
                    const result = markReady(activeOrder.id)
                    notify(result.message, result.ok ? "success" : "error")
                    if (!result.ok) throw new Error(result.message)
                    await new Promise((resolve) => window.setTimeout(resolve, 450))
                  }}
                  size="lg"
                >
                  <PackageReadyIcon />
                  Mark packed & ready
                </ParticleButton>
              )}

              {activeOrder.status === "READY" && !invoice ? (
                <p className="rounded-xl bg-saffron/10 px-2.5 py-2 text-[11px] text-muted-foreground">
                  Invoice creation locks this order and assigns{" "}
                  <span className="font-semibold text-foreground">
                    {state.shop.invoicePrefix}-YYYYMMDD-NNNN
                  </span>
                  .
                </p>
              ) : null}

              {editable && activeOrder.items.length > 0 ? (
                <p className="text-center text-[10px] text-muted-foreground">
                  Mark ready first, then generate the invoice.
                </p>
              ) : null}
            </div>
          </Panel>

          <Panel className="p-4">
            <SectionHeader
              description="Saved with this cart only. Email is required before sending an invoice."
              eyebrow="Customer"
              title="Who is this for?"
            />
            <CustomerEditor key={activeOrder.id} order={activeOrder} />
          </Panel>

          <Panel className="p-4">
            <SectionHeader
              description="A quick look at what is happening around this counter."
              eyebrow="At a glance"
              title="Counter notes"
            />
            <ul className="mt-3 space-y-2 text-xs">
              <li className="flex items-start gap-2">
                <Clock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span>
                  <span className="font-medium">{activeOrder.code}</span> opened at{" "}
                  {clockTime(activeOrder.createdAt)} and updated at{" "}
                  {clockTime(activeOrder.updatedAt)}.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                <span>
                  {activeOrder.items.length} items · {readyCount} cart
                  {readyCount === 1 ? "" : "s"} ready to bill right now.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                <span>
                  {activeCarts.length} of {state.shop.maxActiveCarts ?? 5} active carts used. Finalize or cancel to free
                  a slot.
                </span>
              </li>
            </ul>
            {activeOrder.notes ? (
              <p className="mt-3 rounded-xl border border-border/60 bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
                “{activeOrder.notes}”
              </p>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular">{value}</dd>
    </div>
  )
}

function CustomerEditor({ order }: { order: Order }) {
  const { updateOrderCustomer, notify } = useDigiVoice()
  const [name, setName] = React.useState(order.customerName)
  const [email, setEmail] = React.useState(order.customerEmail ?? "")
  const [phone, setPhone] = React.useState(order.customerPhone ?? "")
  const [notes, setNotes] = React.useState(order.notes ?? "")

  const locked = order.status === "FINALIZED" || order.status === "CANCELLED"

  return (
    <form
      className="mt-3 space-y-2.5"
      onSubmit={(event) => {
        event.preventDefault()
        const result = updateOrderCustomer(order.id, {
          customerName: name.trim() || order.customerName,
          customerEmail: email.trim() || undefined,
          customerPhone: phone.trim() || undefined,
          notes: notes.trim() || undefined,
        })
        reportResult(notify, result)
      }}
    >
      <Field label="Customer name">
        <div className="relative">
          <UserRound className="absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            className={cn(inputClass, "pl-9")}
            disabled={locked}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </div>
      </Field>
      <Field label="Email for invoice">
        <div className="relative">
          <Mail className="absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            className={cn(inputClass, "pl-9")}
            disabled={locked}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="customer@example.com"
            type="email"
            value={email}
          />
        </div>
      </Field>
      <Field label="Phone">
        <div className="relative">
          <Phone className="absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            className={cn(inputClass, "pl-9")}
            disabled={locked}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+91…"
            value={phone}
          />
        </div>
      </Field>
      <Field label="Counter note">
        <textarea
          className="min-h-16 w-full resize-y rounded-xl border border-border bg-background/80 px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/20"
          disabled={locked}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Delivery by 6 PM, call before packing…"
          value={notes}
        />
      </Field>
      <ActionButton className="w-full" disabled={locked} size="sm" type="submit">
        <Check className="size-3.5" />
        Save customer details
      </ActionButton>
      {!email ? (
        <p className="flex items-start gap-1.5 text-[10px] text-muted-foreground">
          <Pause className="mt-0.5 size-3 shrink-0" />
          No email yet — add one before emailing the invoice.
        </p>
      ) : null}
    </form>
  )
}

function PackageReadyIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="m7.5 4.27 9 5.15" />
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </svg>
  )
}
