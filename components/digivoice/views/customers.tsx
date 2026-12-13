"use client"

import * as React from "react"
import {
  ChevronDown,
  Download,
  Phone,
  ReceiptText,
  RotateCcw,
  Search,
  Users,
  Wallet,
} from "lucide-react"

import { Panel, SectionHeader } from "@/components/digivoice/ui"
import { ActionButton, inputClass } from "@/components/digivoice/view-kit"
import { formatINR } from "@/lib/digivoice/billing"
import {
  customerCsv,
  customerListCsv,
  customerOutstanding,
  findCustomerProfiles,
  type CustomerProfile,
  type CustomerPurchase,
} from "@/lib/digivoice/customer-360"
import { downloadFile } from "@/lib/digivoice/invoice-file"
import { useDigiVoice } from "@/lib/digivoice/store"
import { cn } from "@/lib/utils"

type SortKey = "name" | "billed" | "outstanding" | "last" | "invoices"
type FilterKey = "all" | "dues" | "repeat" | "new"

const SORTS: { value: SortKey; label: string }[] = [
  { value: "outstanding", label: "Outstanding first" },
  { value: "billed", label: "Most billed" },
  { value: "last", label: "Recently active" },
  { value: "invoices", label: "Most invoices" },
  { value: "name", label: "Name A–Z" },
]

const FILTERS: { value: FilterKey; label: string }[] = [
  { value: "all", label: "All customers" },
  { value: "dues", label: "Has dues" },
  { value: "repeat", label: "Repeat buyers" },
  { value: "new", label: "One-time buyers" },
]

function dateLabel(value?: string) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function metric(label: string, value: string, hint?: string) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card/60 px-3.5 py-3">
      <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
        {label}
      </p>
      <p className="mt-1 font-display text-lg text-foreground tabular">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function sortProfiles(profiles: CustomerProfile[], sort: SortKey) {
  return [...profiles].sort((a, b) => {
    switch (sort) {
      case "name":
        return a.name.localeCompare(b.name)
      case "billed":
        return b.billedPaise - a.billedPaise
      case "last":
        return (b.lastPurchaseAt ?? "").localeCompare(a.lastPurchaseAt ?? "")
      case "invoices":
        return b.invoiceCount - a.invoiceCount
      default:
        return (
          customerOutstanding(b) - customerOutstanding(a) ||
          b.billedPaise - a.billedPaise
        )
    }
  })
}

export default function CustomersView() {
  const { customers, repeatOrder, notify } = useDigiVoice()
  const [query, setQuery] = React.useState("")
  const [sort, setSort] = React.useState<SortKey>("outstanding")
  const [filter, setFilter] = React.useState<FilterKey>("all")
  const [selectedKey, setSelectedKey] = React.useState<string | undefined>()

  const filtered = React.useMemo(() => {
    let rows = findCustomerProfiles(customers, query)
    if (filter === "dues") rows = rows.filter((row) => customerOutstanding(row) > 0)
    if (filter === "repeat") rows = rows.filter((row) => row.invoiceCount > 1)
    if (filter === "new") rows = rows.filter((row) => row.invoiceCount === 1)
    return sortProfiles(rows, sort)
  }, [customers, filter, query, sort])

  const selected =
    filtered.find((row) => row.key === selectedKey) ?? filtered[0]

  const totals = React.useMemo(
    () => ({
      customers: customers.length,
      repeat: customers.filter((row) => row.invoiceCount > 1).length,
      dues: customers.reduce((sum, row) => sum + customerOutstanding(row), 0),
      discounts: customers.reduce((sum, row) => sum + row.totalDiscountPaise, 0),
    }),
    [customers]
  )

  const exportList = () => {
    downloadFile(
      new Blob([customerListCsv(filtered)], { type: "text/csv;charset=utf-8" }),
      "digivoice-customers.csv"
    )
    notify(`${filtered.length} customers exported.`, "success")
  }

  const exportOne = (profile: CustomerProfile) => {
    if (!profile.purchases.length) {
      notify(`${profile.name} has no completed purchases to export.`, "error")
      return
    }
    downloadFile(
      new Blob([customerCsv(profile)], { type: "text/csv;charset=utf-8" }),
      `digivoice-${profile.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.csv`
    )
    notify(`${profile.name}'s purchase history exported.`, "success")
  }

  const repeatLast = (profile: CustomerProfile) => {
    const last = profile.purchases[0]
    if (!last) {
      notify(`${profile.name} has no completed purchase to repeat.`, "error")
      return
    }
    const result = repeatOrder(last.invoiceId)
    notify(result.message, result.ok ? "success" : "error")
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {metric("Customers", String(totals.customers), "With a purchase, payment or open cart")}
        {metric("Repeat buyers", String(totals.repeat), "More than one invoice")}
        {metric("Outstanding", formatINR(totals.dues), "Across all customers")}
        {metric("Discounts given", formatINR(totals.discounts), "Line discounts on invoices")}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Panel className="flex min-h-[420px] flex-col p-4">
          <SectionHeader
            action={
              <ActionButton onClick={exportList} size="sm" tone="secondary">
                <Download className="size-3.5" />
                Export CSV
              </ActionButton>
            }
            description="Search by name, phone or email. Open a customer for full history."
            eyebrow="Customer 360"
            title="Customers"
          />

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search customers</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                className={cn(inputClass, "pl-9")}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, phone or email"
                value={query}
              />
            </label>
            <label className="relative">
              <span className="sr-only">Filter customers</span>
              <select
                className={cn(inputClass, "appearance-none pr-8")}
                onChange={(event) => setFilter(event.target.value as FilterKey)}
                value={filter}
              >
                {FILTERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            </label>
            <label className="relative">
              <span className="sr-only">Sort customers</span>
              <select
                className={cn(inputClass, "appearance-none pr-8")}
                onChange={(event) => setSort(event.target.value as SortKey)}
                value={sort}
              >
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            </label>
          </div>

          <div className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {filtered.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-muted-foreground text-sm">
                No customers match this search.
              </p>
            ) : (
              filtered.map((profile) => {
                const active = selected?.key === profile.key
                const dues = customerOutstanding(profile)
                return (
                  <button
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition",
                      active
                        ? "border-primary/40 bg-primary/5"
                        : "border-border/60 bg-card/40 hover:border-border hover:bg-card/80"
                    )}
                    key={profile.key}
                    onClick={() => setSelectedKey(profile.key)}
                    type="button"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary-text text-xs uppercase">
                      {profile.name.slice(0, 2)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-sm">{profile.name}</span>
                        <span className="shrink-0 text-muted-foreground text-xs tabular">
                          {profile.invoiceCount} invoice{profile.invoiceCount === 1 ? "" : "s"}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate">
                          {profile.phone ?? "No phone"} · {dateLabel(profile.lastPurchaseAt)}
                        </span>
                        <span className={cn("shrink-0 tabular", dues > 0 && "font-semibold text-red-600 dark:text-red-300")}>
                          {dues > 0 ? `${formatINR(dues)} due` : formatINR(profile.billedPaise)}
                        </span>
                      </span>
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </Panel>

        {selected ? (
          <CustomerDetail
            key={selected.key}
            onExport={() => exportOne(selected)}
            onRepeat={() => repeatLast(selected)}
            profile={selected}
          />
        ) : (
          <Panel className="grid min-h-[420px] place-items-center p-6 text-center">
            <div>
              <Users className="mx-auto size-8 text-muted-foreground" />
              <p className="mt-2 font-display text-lg">No customer selected</p>
              <p className="mt-1 text-muted-foreground text-sm">
                Add a cart or invoice and the customer profile will appear here.
              </p>
            </div>
          </Panel>
        )}
      </div>
    </div>
  )
}

function CustomerDetail({
  profile,
  onRepeat,
  onExport,
}: {
  profile: CustomerProfile
  onRepeat: () => void
  onExport: () => void
}) {
  const latest = profile.purchases[0]
  return (
    <Panel className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
            Customer profile
          </p>
          <h2 className="font-display text-xl leading-tight tracking-tight">{profile.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-xs">
            {profile.phone ? (
              <span className="inline-flex items-center gap-1">
                <Phone className="size-3" />
                {profile.phone}
              </span>
            ) : null}
            {profile.email ? <span className="truncate">{profile.email}</span> : null}
            <span>First purchase {dateLabel(profile.firstPurchaseAt)}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <ActionButton disabled={!latest} onClick={onRepeat} size="sm">
            <RotateCcw className="size-3.5" />
            Repeat last order
          </ActionButton>
          <ActionButton onClick={onExport} size="sm" tone="secondary">
            <Download className="size-3.5" />
            CSV
          </ActionButton>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metric("Billed", formatINR(profile.billedPaise))}
        {metric("Paid", formatINR(profile.paidPaise))}
        {metric(
          "Outstanding",
          formatINR(customerOutstanding(profile)),
          profile.outstandingPaise < 0 ? "Advance with shop" : undefined
        )}
        {metric(
          "Avg bill",
          formatINR(profile.averageBillPaise),
          `${profile.invoiceCount} invoice${profile.invoiceCount === 1 ? "" : "s"}`
        )}
      </div>

      {profile.openOrders.length ? (
        <section className="mt-4">
          <h3 className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.14em]">
            Open carts · not counted as purchases
          </h3>
          <div className="mt-1.5 space-y-1">
            {profile.openOrders.map((order) => (
              <div
                className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border/80 px-3 py-1.5 text-xs"
                key={order.id}
              >
                <span className="min-w-0 truncate">
                  {order.code} · {order.status.toLowerCase()} · {order.items.length} items
                </span>
                <span className="shrink-0 font-semibold tabular">
                  {formatINR(order.totalPaise)}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-4">
        <h3 className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.14em]">
          Purchase history
        </h3>
        {profile.purchases.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border px-3 py-6 text-center text-muted-foreground text-sm">
            No completed invoice yet.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {profile.purchases.slice(0, 6).map((purchase) => (
              <PurchaseCard key={purchase.invoiceId} purchase={purchase} />
            ))}
          </div>
        )}
      </section>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <section>
          <h3 className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.14em]">
            Frequent products
          </h3>
          {profile.products.length ? (
            <div className="mt-1.5 space-y-1">
              {profile.products.slice(0, 5).map((product) => (
                <div
                  className="flex items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-1.5 text-xs"
                  key={product.key}
                >
                  <span className="min-w-0 truncate">{product.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular">
                    {product.quantity.toFixed(product.unit === "piece" ? 0 : 1)} {product.unit} ·{" "}
                    {formatINR(product.billedPaise)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-muted-foreground text-xs">No products purchased yet.</p>
          )}
        </section>

        <section>
          <h3 className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.14em]">
            Discount analytics
          </h3>
          {profile.invoiceCount ? (
            <div className="mt-1.5 space-y-1.5 rounded-xl bg-muted/40 px-3 py-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Total discount</span>
                <span className="font-semibold tabular">{formatINR(profile.totalDiscountPaise)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Discounted invoices</span>
                <span className="font-semibold tabular">
                  {profile.discountedInvoiceCount} of {profile.invoiceCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Average discount</span>
                <span className="font-semibold tabular">
                  {profile.averageDiscountPercent.toFixed(1)}%
                </span>
              </div>
              {profile.purchases.some((purchase) =>
                purchase.items.some((item) => item.discountPercent > 0)
              ) ? (
                <p className="border-t border-border/60 pt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  Recent lines:{" "}
                  {profile.purchases
                    .flatMap((purchase) =>
                      purchase.items
                        .filter((item) => item.discountPercent > 0)
                        .map((item) => `${item.name} ${item.discountPercent}%`)
                    )
                    .slice(0, 4)
                    .join(", ")}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-muted-foreground text-xs">No completed invoice yet.</p>
          )}
        </section>
      </div>

      <section className="mt-4">
        <h3 className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.14em]">
          Payment history
        </h3>
        {profile.payments.length ? (
          <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
            {profile.payments.slice(0, 6).map((payment) => (
              <div
                className="flex items-center justify-between gap-2 rounded-xl border border-border/50 px-3 py-1.5 text-xs"
                key={payment.id}
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Wallet className="size-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {dateLabel(payment.createdAt)} · {payment.method.toUpperCase()}
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular">
                  {formatINR(payment.amountPaise)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-muted-foreground text-xs">No payments recorded.</p>
        )}
      </section>
    </Panel>
  )
}

function PurchaseCard({ purchase }: { purchase: CustomerPurchase }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card/40 p-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
          <ReceiptText className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{purchase.number}</span>
          {purchase.orderCode ? (
            <span className="truncate font-normal text-muted-foreground">· {purchase.orderCode}</span>
          ) : null}
        </span>
        <span className="shrink-0 text-muted-foreground tabular">
          {dateLabel(purchase.createdAt)}
        </span>
      </div>
      <ul className="mt-1.5 space-y-0.5 text-[11px]">
        {purchase.items.map((item) => (
          <li className="flex items-center justify-between gap-2" key={item.itemId}>
            <span className="min-w-0 truncate">
              {item.name} · {item.quantity} {item.unit}
              {item.discountPercent > 0 ? (
                <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-300">
                  −{item.discountPercent}%
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-muted-foreground tabular">
              {formatINR(item.billedPaise)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-border/50 pt-1.5 text-[11px]">
        <span className="text-muted-foreground">
          Total {formatINR(purchase.totalPaise)}
          {purchase.discountPaise > 0
            ? ` · discount ${formatINR(purchase.discountPaise)} (${purchase.discountPercent.toFixed(1)}%)`
            : ""}
        </span>
        <span
          className={cn(
            "tabular",
            purchase.outstandingPaise > 0
              ? "font-semibold text-red-600 dark:text-red-300"
              : "text-muted-foreground"
          )}
        >
          {purchase.outstandingPaise > 0
            ? `${formatINR(purchase.outstandingPaise)} unpaid`
            : "Paid"}
        </span>
      </div>
    </div>
  )
}
