"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  Check,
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

import AISend, { type DraftEmail } from "@/components/kokonutui/ai-send"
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
  dateTime,
  formatINR,
  formatQty,
  lineDiscountPaise,
  lineTotalPaise,
  shortDate,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { useDigiVoice } from "@/lib/digivoice/store"
import type {
  EmailEvent,
  EmailStatus,
  Invoice,
  Order,
  Shop,
} from "@/lib/digivoice/types"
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
  NOT_SENT: "Not sent",
  PENDING: "Sending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  BOUNCED: "Bounced",
  FAILED: "Failed",
}

export default function InvoicesView() {
  const { state, requestConfirmation, setView } = useDigiVoice()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<InvoiceFilter>("all")
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [mounted, setMounted] = React.useState(false)
  const invoiceCount = React.useRef(state.invoices.length)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  React.useEffect(() => {
    if (state.invoices.length > invoiceCount.current && state.invoices[0]) {
      setSelectedId(state.invoices[0].id)
    }
    invoiceCount.current = state.invoices.length
  }, [state.invoices])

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
              <ActionButton onClick={() => window.print()} size="sm">
                <Printer className="size-3.5" />
                Print invoice
              </ActionButton>
            ) : null}
          </div>
        }
        description="Immutable bills, deterministic paise totals and an email trail that refuses duplicates."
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
          hint="Waiting on an email"
          icon={<Mail className="size-4" />}
          label="Not emailed"
          tone="warning"
          value={String(unsentCount)}
        />
        <InvoiceStat
          hint="Resend is safely deduplicated"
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
                ["unsent", `Unsent ${unsentCount}`],
                ["sent", `Sent ${state.invoices.length - unsentCount}`],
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
                        ? "border-primary/35 bg-primary/[0.07] shadow-[0_12px_28px_-24px_rgba(20,48,35,0.8)]"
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
            <InvoiceDetail invoice={selected} onPrint={() => window.print()} />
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
                    merchant={state.shop.name}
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
                  description="Review the draft, then Send. Resending the same invoice to the same address is blocked."
                  eyebrow="Email"
                  title="Send to the customer"
                />
                <div className="mt-3">
                  <InvoiceMailer invoice={selected} />
                </div>
                <EmailTimeline invoiceId={selected.id} />
              </Panel>
            </div>
          ) : null}
        </div>
      </div>

      {mounted && selected
        ? createPortal(<InvoicePrintSheet invoice={selected} />, document.body)
        : null}
    </div>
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
    default: "bg-primary/10 text-primary",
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
            <p className="truncate font-medium text-xs tabular">{state.shop.gstin}</p>
            <p className="truncate text-[10px] text-muted-foreground">
              {state.shop.taxLabel}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-card/70 px-2.5 py-2">
            <p className="text-[9px] text-muted-foreground uppercase tracking-[0.14em]">
              Payment
            </p>
            <p className="truncate font-medium text-xs">{state.shop.upiId}</p>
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
                const discount = lineDiscountPaise(line, item.discountPercent)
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
  const { state, sendInvoiceEmail, notify } = useDigiVoice()
  const order = state.orders.find((entry) => entry.id === invoice.orderId)
  const knownEmail = invoice.customerEmail || order?.customerEmail || ""
  const [recipient, setRecipient] = React.useState(knownEmail)
  const [draftEmail, setDraftEmail] = React.useState("")

  React.useEffect(() => {
    setRecipient(knownEmail)
  }, [invoice.id, knownEmail])

  const draft: DraftEmail = {
    from: state.shop.email,
    toName: invoice.customerName,
    toEmail: draftEmail || recipient || "Add an email address",
    subject: `Invoice ${invoice.number} from ${state.shop.name}`,
    body: invoiceBody(invoice, state.shop, order),
  }

  if (!recipient && !draftEmail) {
    return (
      <form
        className="rounded-2xl border border-border/70 bg-muted/30 p-3"
        onSubmit={(event) => {
          event.preventDefault()
          const email = draftEmail.trim()
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            notify("Enter a valid email address.", "error")
            return
          }
          setRecipient(email)
        }}
      >
        <p className="font-medium text-xs">No email on file</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Add an address to prepare the invoice email. It is saved when the mail is
          sent.
        </p>
        <div className="mt-2 flex gap-1.5">
          <input
            aria-label="Customer email address"
            className={cn(inputClass, "flex-1")}
            onChange={(event) => setDraftEmail(event.target.value)}
            placeholder="customer@example.com"
            type="email"
            value={draftEmail}
          />
          <ActionButton size="md" type="submit">
            <Check className="size-4" />
          </ActionButton>
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-2">
      {recipient ? (
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-border/60 bg-muted/30 px-2.5 py-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Mail className="size-3" />
            Sending to <span className="font-medium text-foreground">{recipient}</span>
          </span>
          <button
            className="text-[10px] font-semibold text-primary underline-offset-2 hover:underline"
            onClick={() => {
              setRecipient("")
              setDraftEmail("")
            }}
            type="button"
          >
            Change
          </button>
        </div>
      ) : null}
      <AISend
        draft={draft}
        onSend={async (finalDraft) => {
          const target = finalDraft.toEmail.trim()
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(target)) {
            throw new Error("Add a valid customer email before sending.")
          }
          const result = sendInvoiceEmail(invoice.id, target)
          if (!result.ok) throw new Error(result.message)
          notify(result.message, "success")
        }}
        prompt={`Email ${invoice.number} to ${invoice.customerName}`}
        undoSeconds={5}
      />
    </div>
  )
}

function EmailTimeline({ invoiceId }: { invoiceId: string }) {
  const { state } = useDigiVoice()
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
      {events.length === 0 ? (
        <p className="mt-2 rounded-xl bg-muted/35 px-2.5 py-2 text-[11px] text-muted-foreground">
          No email has been sent for this invoice yet. The draft is safe to review
          first.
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
    const net = line - lineDiscountPaise(line, item.discountPercent)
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

function invoiceBody(invoice: Invoice, shop: Shop, order?: Order) {
  const lines = invoice.items
    .map(
      (item) =>
        `• ${item.name} — ${formatQty(item.quantity)} ${UNIT_META[item.unit].short}`
    )
    .join("\n")
  return [
    `Namaste ${invoice.customerName},`,
    "",
    `Thank you for shopping at ${shop.name}. Your invoice ${invoice.number} is attached.`,
    "",
    lines,
    "",
    `Subtotal: ${formatINR(invoice.subtotalPaise)}`,
    `Discount: ${formatINR(invoice.discountPaise)}`,
    `${invoice.taxLabel}: ${formatINR(invoice.taxPaise)}`,
    `Grand total: ${formatINR(invoice.totalPaise)}`,
    "",
    `Pay by UPI to ${shop.upiId}.`,
    `${shop.address}`,
    `${shop.phone} · ${shop.email}`,
    order ? `Order ${order.code}` : "",
    "",
    "Dhanyavaad,",
    shop.name,
  ].join("\n")
}

function InvoicePrintSheet({ invoice }: { invoice: Invoice }) {
  const { state } = useDigiVoice()
  const order = state.orders.find((entry) => entry.id === invoice.orderId)
  const shop = state.shop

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
            const discount = lineDiscountPaise(line, item.discountPercent)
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
