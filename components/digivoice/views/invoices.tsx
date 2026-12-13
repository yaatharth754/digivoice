"use client"
import {Settlement} from "../retail"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  CheckCheck,
  Clock3,
  FileText,
  Mail,
  MailCheck,
  Printer,
  ReceiptText,
  Search,
  Send,
  ShoppingCart,
  XCircle,
} from "lucide-react"

import { invoicePdf } from "@/lib/digivoice/invoice-file"
import ReceiptPrinter from "@/components/kokonutui/receipt-printer"
import {
  EmptyBlock,
  LabelChip,
  Panel,
  SectionHeader,
} from "@/components/digivoice/ui"
import {
  ActionButton,
  inputClass,
} from "@/components/digivoice/view-kit"
import {
  clockTime,
  customerBalances,
  dateTime,
  formatINR,
  formatQty,
  itemDiscountPaise,
  lineTotalPaise,
  shortDate,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { useDigiVoice } from "@/lib/digivoice/store"
import type {
  EmailEvent,
  EmailStatus,
  Invoice,
  PaymentMethod,
} from "@/lib/digivoice/types"
import { PAYMENT_METHODS } from "@/lib/digivoice/types"
import { cn } from "@/lib/utils"

type InvoiceFilter = "all" | "unsent" | "sent"

const emailTone: Record<EmailStatus, string> = {
  NOT_SENT:
    "border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300",
  PENDING:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  SENT: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  DELIVERED:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  BOUNCED:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
  FAILED:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
}

const emailLabel: Record<EmailStatus, string> = {
  NOT_SENT: "No email record",
  PENDING: "Pending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  BOUNCED: "Bounced",
  FAILED: "Failed",
}

export default function InvoicesView() {
  const { state, notify, requestConfirmation, setView } = useDigiVoice()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<InvoiceFilter>("all")
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const readyOrders = state.orders.filter(
    (order) => order.status === "READY" && !order.invoiceId
  )
  const unsentCount = state.invoices.filter(
    (invoice) => invoice.emailStatus === "NOT_SENT"
  ).length
  const deliveredCount = state.invoices.filter(
    (invoice) => invoice.emailStatus === "DELIVERED"
  ).length

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    return state.invoices
      .slice()
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .filter((invoice) => {
        if (filter === "unsent" && invoice.emailStatus !== "NOT_SENT") return false
        if (
          filter === "sent" &&
          !["PENDING", "SENT", "DELIVERED"].includes(invoice.emailStatus)
        ) {
          return false
        }
        if (!needle) return true
        return (
          invoice.number.toLowerCase().includes(needle) ||
          invoice.customerName.toLowerCase().includes(needle) ||
          (invoice.customerEmail ?? "").toLowerCase().includes(needle)
        )
      })
  }, [state.invoices, query, filter])

  const selected = filtered.find((invoice) => invoice.id === selectedId) ?? filtered[0]

  return (
    <div className="space-y-4">
      <SectionHeader
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ActionButton onClick={() => setView("counter")} size="sm" tone="secondary">
              <ShoppingCart className="size-3.5" />
              Counter
            </ActionButton>
            {selected ? (
              <ActionButton onClick={async () => {
                try { (await invoicePdf(selected, state.shop)).save(selected.number + ".pdf") }
                catch { notify("Could not create the PDF. Use Print this invoice to save a copy.", "error") }
              }} size="sm">
                <Printer className="size-3.5" />
                Download PDF
              </ActionButton>
            ) : null}
          </div>
        }
        description="Review finalized invoices, download PDFs, and prepare customer emails in Gmail."
        eyebrow="Invoices"
        title="Bills & receipts"
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InvoiceStat
          hint="Every finalized order"
          icon={<FileText className="size-4" />}
          label="Invoices"
          value={String(state.invoices.length)}
        />
        <InvoiceStat
          hint="Ready to generate"
          icon={<ReceiptText className="size-4" />}
          label="Ready to bill"
          tone="success"
          value={String(readyOrders.length)}
        />
        <InvoiceStat
          hint="Gmail sends are tracked in Gmail"
          icon={<Mail className="size-4" />}
          label="No email record"
          tone="warning"
          value={String(unsentCount)}
        />
        <InvoiceStat
          hint="Confirmed delivery receipts"
          icon={<MailCheck className="size-4" />}
          label="Delivered"
          tone="saffron"
          value={String(deliveredCount)}
        />
      </div>

      {readyOrders.length > 0 ? (
        <Panel className="border-emerald-200/70 bg-emerald-50/45 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]">
          <SectionHeader
            description="These carts are packed. Generating an invoice locks them and frees a cart slot."
            eyebrow="Ready to bill"
            title="Waiting for a final bill"
          />
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {readyOrders.map((order) => (
              <div
                className="flex flex-col gap-2 rounded-2xl border border-emerald-200/80 bg-card/80 p-3 dark:border-emerald-500/25"
                key={order.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-sm">{order.customerName}</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground tabular">
                      {order.code} · {order.items.length} items ·{" "}
                      {clockTime(order.updatedAt)}
                    </p>
                  </div>
                  <span className="font-display text-lg tabular">
                    {formatINR(order.totalPaise)}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <ActionButton
                    className="flex-1"
                    onClick={() => requestConfirmation("GENERATE_INVOICE", order.id)}
                    size="sm"
                  >
                    <ReceiptText className="size-3.5" />
                    Generate invoice
                  </ActionButton>
                  <ActionButton
                    onClick={() => setView("counter")}
                    size="sm"
                    tone="secondary"
                  >
                    Open
                  </ActionButton>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[0.95fr_1.45fr]">
        <Panel className="flex min-h-[420px] flex-col p-4">
          <SectionHeader
            description="Newest first. Filter by email state."
            eyebrow="Register"
            title="Invoice list"
          />
          <div className="relative mt-3">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="Search invoices"
              className={cn(inputClass, "pl-9")}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="INV-…, customer or email"
              value={query}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(
              [
                ["all", `All ${state.invoices.length}`],
                ["unsent", `No email record ${unsentCount}`],
                ["sent", "Recorded sends"],
              ] as [InvoiceFilter, string][]
            ).map(([id, label]) => (
              <button
                aria-pressed={filter === id}
                className={cn(
                  "h-7 rounded-full border px-2.5 font-medium text-[11px] transition",
                  filter === id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                )}
                key={id}
                onClick={() => setFilter(id)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5 thin-scrollbar">
            {filtered.length === 0 ? (
              <EmptyBlock
                description="No invoice matches this search or filter."
                icon={<FileText className="size-5" />}
                title="Nothing in the register"
              />
            ) : (
              filtered.map((invoice) => {
                const active = selected?.id === invoice.id
                return (
                  <button
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "w-full rounded-2xl border p-2.5 text-left transition",
                      active
                        ? "border-primary/35 bg-primary/[0.07] shadow-[0_12px_28px_-24px_rgba(0,0,80,0.8)]"
                        : "border-border/60 bg-card/55 hover:border-ring/30 hover:bg-card"
                    )}
                    key={invoice.id}
                    onClick={() => setSelectedId(invoice.id)}
                    type="button"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-xs tabular">
                          {invoice.number}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {invoice.customerName}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-sm tabular">
                        {formatINR(invoice.totalPaise)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-muted-foreground">
                        {shortDate(invoice.createdAt)}
                      </span>
                      <span
                        className={cn(
                          "inline-flex h-5 items-center rounded-full border px-1.5 font-semibold text-[9px] uppercase tracking-wide",
                          emailTone[invoice.emailStatus]
                        )}
                      >
                        {emailLabel[invoice.emailStatus]}
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </Panel>

        <div className="space-y-4">
          {selected ? (
            <><Settlement key={selected.id} bill={selected}/><InvoiceDetail invoice={selected} onPrint={() => window.print()} /></>
          ) : (
            <Panel className="grid min-h-[280px] place-items-center p-6">
              <EmptyBlock
                action={
                  readyOrders.length > 0 ? (
                    <ActionButton
                      onClick={() =>
                        requestConfirmation("GENERATE_INVOICE", readyOrders[0].id)
                      }
                      size="sm"
                    >
                      Generate the first invoice
                    </ActionButton>
                  ) : (
                    <ActionButton onClick={() => setView("counter")} size="sm" tone="secondary">
                      Open the counter
                    </ActionButton>
                  )
                }
                description="Mark a cart ready, then generate an invoice from it."
                icon={<ReceiptText className="size-5" />}
                title="No invoice selected"
              />
            </Panel>
          )}

          {selected ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="p-4">
                <SectionHeader
                  description="A paper preview of the same immutable bill. The print sheet carries every line and both tax labels."
                  eyebrow="Receipt"
                  title="Printer view"
                />
                <div className="mt-2 flex justify-center">
                  <ReceiptPrinter
                    autoPrint={false}
                    className="origin-top scale-[0.92]"
                    currency="₹"
                    date={`${shortDate(selected.createdAt)} · ${clockTime(
                      selected.createdAt
                    )}`}
                    items={receiptItems(selected)}
                    merchant={selected.shop?.name ?? state.shop.name}
                    onPrint={() => window.print()}
                    order={selected.number}
                    tax={receiptTaxRate(selected)}
                  />
                </div>
                <ActionButton
                  className="mt-1 w-full"
                  onClick={() => window.print()}
                  tone="secondary"
                >
                  <Printer className="size-4" />
                  Print this invoice
                </ActionButton>
              </Panel>

              <Panel className="p-4">
                <SectionHeader
                  description="Open Gmail with the invoice details filled in. To include the PDF, download it and attach it in Gmail."
                  eyebrow="Email"
                  title="Send to the customer"
                />
                <div className="mt-3">
                  <InvoiceMailer key={selected.id} invoice={selected} />
                </div>
                <EmailTimeline invoiceId={selected.id} />
              </Panel>
            </div>
          ) : null}
        </div>
      </div>

      {selected
        ? createPortal(<InvoicePrintSheet invoice={selected} />, document.body)
        : null}

      <PaymentsPanel />
    </div>
  )
}

function PaymentsPanel() {
  const { state, recordPayment, notify } = useDigiVoice()
  const [name, setName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [amount, setAmount] = React.useState("")
  const [method, setMethod] = React.useState<PaymentMethod>("cash")
  const [note, setNote] = React.useState("")
  const balances = customerBalances(state.invoices, state.payments)
  const outstanding = balances.filter((entry) => entry.outstandingPaise > 0)

  return (
    <Panel className="p-4">
      <SectionHeader
        description="Customer dues come from finalized invoices minus recorded payments. Phone is matched first, then the customer name."
        eyebrow="Payments"
        title="Outstanding & receipts"
      />
      <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <form
          className="space-y-2 rounded-2xl border border-border/60 bg-muted/20 p-3"
          onSubmit={(event) => {
            event.preventDefault()
            const result = recordPayment({
              customerName: name,
              customerPhone: phone,
              amount: Number(amount),
              method,
              note,
            })
            notify(result.message, result.ok ? "success" : "error")
            if (result.ok) {
              setName("")
              setPhone("")
              setAmount("")
              setNote("")
            }
          }}
        >
          <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
            Record a payment
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs">
              Customer
              <input
                className={inputClass}
                onChange={(event) => setName(event.target.value)}
                placeholder="Rahul Sharma"
                value={name}
              />
            </label>
            <label className="block text-xs">
              Phone
              <input
                className={inputClass}
                inputMode="tel"
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+91 98290 00000"
                value={phone}
              />
            </label>
            <label className="block text-xs">
              Amount (₹)
              <input
                className={inputClass}
                inputMode="decimal"
                min={0.01}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="500"
                step="0.01"
                type="number"
                value={amount}
              />
            </label>
            <label className="block text-xs">
              Method
              <select
                className={inputClass}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                value={method}
              >
                {PAYMENT_METHODS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs">
            Note
            <input
              className={inputClass}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Part payment / settled at counter"
              value={note}
            />
          </label>
          <ActionButton size="sm" type="submit">
            <ReceiptText className="size-3.5" />
            Record payment
          </ActionButton>
        </form>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
              Open balances
            </p>
            <LabelChip>{state.payments.length} receipts</LabelChip>
          </div>
          {outstanding.length === 0 ? (
            <p className="rounded-xl bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground">
              No customer dues recorded.
            </p>
          ) : (
            <ol className="space-y-1.5">
              {outstanding.slice(0, 6).map((entry) => (
                <li
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/55 bg-card/55 px-2.5 py-2"
                  key={entry.key}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-xs">
                      {entry.name}
                    </span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {entry.phone ?? "No phone"} · {entry.invoices.length} bills
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-semibold text-xs tabular">
                      {formatINR(entry.outstandingPaise)}
                    </span>
                    <span className="block text-[9px] text-muted-foreground tabular">
                      paid {formatINR(entry.paidPaise)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </Panel>
  )
}

function InvoiceStat({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string
  value: string
  hint: string
  icon: React.ReactNode
  tone?: "default" | "success" | "warning" | "saffron"
}) {
  const tones = {
    default: "bg-primary/10 text-primary-text",
    success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    warning: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
    saffron: "bg-saffron/20 text-[color:var(--clay)]",
  }
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-border/70 bg-card/70 p-3.5">
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-xl",
          tones[tone]
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.14em]">
          {label}
        </p>
        <p className="font-display text-2xl leading-none tabular">{value}</p>
        <p className="mt-1 truncate text-[10px] text-muted-foreground">{hint}</p>
      </div>
    </div>
  )
}

function InvoiceDetail({
  invoice,
  onPrint,
}: {
  invoice: Invoice
  onPrint: () => void
}) {
  const { state } = useDigiVoice()
  const order = state.orders.find((entry) => entry.id === invoice.orderId)

  return (
    <Panel className="overflow-hidden">
      <div className="border-border/60 border-b bg-gradient-to-br from-primary/[0.07] to-saffron/[0.09] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.18em]">
              Tax invoice
            </p>
            <h2 className="mt-0.5 font-display text-2xl tracking-tight tabular">
              {invoice.number}
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {dateTime(invoice.createdAt)} · order {order?.code ?? invoice.orderId}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-3xl leading-none tabular">
              {formatINR(invoice.totalPaise)}
            </p>
            <span
              className={cn(
                "mt-1.5 inline-flex h-6 items-center rounded-full border px-2 font-semibold text-[10px] uppercase tracking-wide",
                emailTone[invoice.emailStatus]
              )}
            >
              {emailLabel[invoice.emailStatus]}
            </span>
          </div>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-border/60 bg-card/70 px-2.5 py-2">
            <p className="text-[9px] text-muted-foreground uppercase tracking-[0.14em]">
              Billed to
            </p>
            <p className="truncate font-medium text-xs">{invoice.customerName}</p>
            <p className="truncate text-[10px] text-muted-foreground">
              {invoice.customerEmail || "No email on file"}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-card/70 px-2.5 py-2">
            <p className="text-[9px] text-muted-foreground uppercase tracking-[0.14em]">
              GSTIN
            </p>
            <p className="truncate font-medium text-xs tabular">{(invoice.shop ?? state.shop).gstin}</p>
            <p className="truncate text-[10px] text-muted-foreground">
              {(invoice.shop ?? state.shop).taxLabel}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-card/70 px-2.5 py-2">
            <p className="text-[9px] text-muted-foreground uppercase tracking-[0.14em]">
              Payment
            </p>
            <p className="truncate font-medium text-xs">{(invoice.shop ?? state.shop).upiId}</p>
            <p className="truncate text-[10px] text-muted-foreground">UPI / cash</p>
          </div>
        </div>
      </div>

      <div className="p-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead>
              <tr className="text-[9px] text-muted-foreground uppercase tracking-[0.12em]">
                <th className="pb-2 font-semibold">Item</th>
                <th className="pb-2 text-right font-semibold">Qty</th>
                <th className="pb-2 text-right font-semibold">Rate</th>
                <th className="pb-2 text-right font-semibold">Discount</th>
                <th className="pb-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {invoice.items.map((item) => {
                const line = lineTotalPaise(
                  item.quantity,
                  item.unit,
                  item.unitPricePaise,
                  item.productUnit
                )
                const discount = itemDiscountPaise(item, line)
                return (
                  <tr key={item.id}>
                    <td className="py-2 pr-2">
                      <p className="font-medium">{item.name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        HSN {state.products.find((p) => p.id === item.productId)?.hsn ?? "—"}
                      </p>
                    </td>
                    <td className="py-2 text-right tabular">
                      {formatQty(item.quantity)} {UNIT_META[item.unit].short}
                    </td>
                    <td className="py-2 text-right tabular">
                      {formatINR(item.unitPricePaise)}
                    </td>
                    <td className="py-2 text-right tabular">
                      {discount ? `−${formatINR(discount)}` : "—"}
                    </td>
                    <td className="py-2 text-right font-semibold tabular">
                      {formatINR(line - discount)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <dl className="mt-3 ml-auto max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular">{formatINR(invoice.subtotalPaise)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Discount</dt>
            <dd className="tabular">−{formatINR(invoice.discountPaise)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">
              {invoice.taxLabel || `${invoice.taxPercent}% tax`}
            </dt>
            <dd className="tabular">{formatINR(invoice.taxPaise)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 border-border/60 border-t pt-2">
            <dt className="font-medium">Grand total</dt>
            <dd className="font-display text-xl tabular">
              {formatINR(invoice.totalPaise)}
            </dd>
          </div>
        </dl>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <LabelChip>{invoice.items.length} lines</LabelChip>
          <LabelChip>Paise-exact</LabelChip>
          {order ? <LabelChip>{order.code}</LabelChip> : null}
          {order?.customerPhone ? <LabelChip>{order.customerPhone}</LabelChip> : null}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton onClick={onPrint} size="sm" tone="secondary">
            <Printer className="size-3.5" />
            Print
          </ActionButton>
          <ActionButton onClick={() => window.print()} size="sm" tone="ghost">
            <FileText className="size-3.5" />
            A4 sheet
          </ActionButton>
        </div>
      </div>
    </Panel>
  )
}

function InvoiceMailer({ invoice }: { invoice: Invoice }) {
  const { requestConfirmation } = useDigiVoice()
  const [recipient, setRecipient] = React.useState(invoice.customerEmail ?? "")
  return <form className="space-y-2" onSubmit={event => {
    event.preventDefault()
    requestConfirmation("SEND_INVOICE", invoice.orderId, recipient.trim())
  }}>
    <label className="block text-xs">Customer email
      <input className={inputClass} value={recipient} type="email" required
        onChange={event => setRecipient(event.target.value)} placeholder="customer@example.com" />
    </label>
    <ActionButton type="submit" size="sm"><Mail className="size-4" />Review Gmail draft</ActionButton>
  </form>
}

function EmailTimeline({ invoiceId }: { invoiceId: string }) {
  const { state, importDeliveryReport, notify } = useDigiVoice()
  const events = state.emailEvents
    .filter((event) => event.invoiceId === invoiceId)
    .slice()
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <div className="mt-3 border-border/60 border-t pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
          Email trail
        </p>
        <LabelChip>{events.length} events</LabelChip>
      </div>
      {events.some(e => e.status === "SENT") && <label className="mt-3 block text-xs">Import mailbox delivery receipt (.eml)
        <input type="file" accept=".eml,message/rfc822" className="mt-1 block w-full" onChange={async e => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (!file) return
          if (file.size > 5000000) { notify("Choose a receipt under 5 MB.", "error"); return }
          try {
            const result = importDeliveryReport(invoiceId, await file.text())
            notify(result.message, result.ok ? "success" : "error")
          } catch { notify("The receipt could not be read.", "error") }
        }} />
      </label>}
      {events.length === 0 ? (
        <p className="mt-2 rounded-xl bg-muted/35 px-2.5 py-2 text-[11px] text-muted-foreground">
          Sent messages appear in Gmail. This history shows previously recorded delivery reports.
        </p>
      ) : (
        <ol className="mt-2 space-y-1.5">
          {events.map((event) => (
            <EmailEventRow event={event} key={event.id} />
          ))}
        </ol>
      )}
    </div>
  )
}

function EmailEventRow({ event }: { event: EmailEvent }) {
  return (
    <li className="flex items-start gap-2 rounded-xl border border-border/55 bg-card/55 px-2.5 py-2">
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
          emailTone[event.status]
        )}
      >
        {event.status === "DELIVERED" ? (
          <CheckCheck className="size-3" />
        ) : event.status === "FAILED" || event.status === "BOUNCED" ? (
          <XCircle className="size-3" />
        ) : event.status === "PENDING" ? (
          <Clock3 className="size-3" />
        ) : (
          <Send className="size-3" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px]">
          {emailLabel[event.status]} · {event.recipient}
        </span>
        <span className="block truncate text-[10px] text-muted-foreground">
          {event.subject}
        </span>
      </span>
      <span className="shrink-0 text-[9px] text-muted-foreground tabular">
        {clockTime(event.at)}
      </span>
    </li>
  )
}

function receiptItems(invoice: Invoice) {
  return invoice.items.map((item) => {
    const line = lineTotalPaise(
      item.quantity,
      item.unit,
      item.unitPricePaise,
      item.productUnit
    )
    const net = line - itemDiscountPaise(item, line)
    return {
      name: item.name,
      quantity: 1,
      price: net / 100,
    }
  })
}

function receiptTaxRate(invoice: Invoice) {
  const taxable = invoice.subtotalPaise - invoice.discountPaise
  if (taxable <= 0) return invoice.taxPercent / 100
  return invoice.taxPaise / taxable
}

function InvoicePrintSheet({ invoice }: { invoice: Invoice }) {
  const { state } = useDigiVoice()
  const order = state.orders.find((entry) => entry.id === invoice.orderId)
  const shop = invoice.shop ?? state.shop

  return (
    <div className="print-only print-sheet mx-auto max-w-[210mm] bg-white p-8 text-black text-sm">
      <header className="flex items-start justify-between gap-6 border-black/20 border-b pb-4">
        <div>
          <p className="font-display text-2xl font-semibold">{shop.name}</p>
          <p className="mt-1 max-w-[68mm] text-[11px] leading-relaxed">
            {shop.address}
          </p>
          <p className="mt-1 text-[11px]">
            {shop.phone} · {shop.email}
          </p>
          <p className="mt-0.5 text-[11px]">GSTIN: {shop.gstin}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold text-[11px] uppercase tracking-[0.2em]">
            Tax invoice
          </p>
          <p className="mt-1 font-semibold text-lg tabular">{invoice.number}</p>
          <p className="mt-1 text-[11px]">{dateTime(invoice.createdAt)}</p>
          <p className="text-[11px]">Order {order?.code ?? invoice.orderId}</p>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <p className="font-semibold text-[10px] uppercase tracking-[0.16em]">
            Billed to
          </p>
          <p className="mt-1 font-medium">{invoice.customerName}</p>
          {invoice.customerPhone ? (
            <p className="text-[11px]">{invoice.customerPhone}</p>
          ) : null}
          <p className="text-[11px]">{invoice.customerEmail ?? "No email on file"}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold text-[10px] uppercase tracking-[0.16em]">
            Payment
          </p>
          <p className="mt-1 text-[11px]">UPI: {shop.upiId}</p>
          <p className="text-[11px]">Cash / UPI accepted</p>
        </div>
      </section>

      <table className="mt-4 w-full border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-black/25 border-y bg-black/[0.03]">
            <th className="py-1.5 pr-2 font-semibold">Item</th>
            <th className="py-1.5 pr-2 font-semibold">HSN</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Qty</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Rate</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Disc.</th>
            <th className="py-1.5 text-right font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => {
            const line = lineTotalPaise(
              item.quantity,
              item.unit,
              item.unitPricePaise,
              item.productUnit
            )
            const discount = itemDiscountPaise(item, line)
            const hsn =
              state.products.find((product) => product.id === item.productId)?.hsn ??
              "—"
            return (
              <tr className="border-black/10 border-b" key={item.id}>
                <td className="py-1.5 pr-2">{item.name}</td>
                <td className="py-1.5 pr-2 tabular">{hsn}</td>
                <td className="py-1.5 pr-2 text-right tabular">
                  {formatQty(item.quantity)} {UNIT_META[item.unit].short}
                </td>
                <td className="py-1.5 pr-2 text-right tabular">
                  {formatINR(item.unitPricePaise)}
                </td>
                <td className="py-1.5 pr-2 text-right tabular">
                  {discount ? formatINR(discount) : "—"}
                </td>
                <td className="py-1.5 text-right tabular">{formatINR(line - discount)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <section className="mt-4 ml-auto w-[75mm] space-y-1 text-[11px]">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular">{formatINR(invoice.subtotalPaise)}</span>
        </div>
        <div className="flex justify-between">
          <span>Discount</span>
          <span className="tabular">−{formatINR(invoice.discountPaise)}</span>
        </div>
        <div className="flex justify-between">
          <span>
            {invoice.taxLabel} ({invoice.taxPercent}%)
          </span>
          <span className="tabular">{formatINR(invoice.taxPaise)}</span>
        </div>
        <div className="flex justify-between border-black/30 border-t pt-1 font-semibold text-base">
          <span>Grand total</span>
          <span className="tabular">{formatINR(invoice.totalPaise)}</span>
        </div>
      </section>

      <section className="mt-6 flex items-end justify-between gap-6 border-black/20 border-t pt-3 text-[10px]">
        <div>
          <p className="font-semibold uppercase tracking-[0.14em]">Terms</p>
          <p className="mt-1 max-w-[105mm] leading-relaxed">
            Goods once sold are not returnable. This is a computer-generated invoice
            and does not require a physical signature. Prices are stored in integer
            paise and rounded only at the final amount.
          </p>
        </div>
        <div className="w-[55mm] text-center">
          <div className="h-10 border-black/30 border-b" />
          <p className="mt-1">For {shop.name}</p>
        </div>
      </section>

      <p className="mt-4 text-center text-[10px]">
        Thank you for shopping with {shop.name}. Dhanyavaad!
      </p>
    </div>
  )
}
