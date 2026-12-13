"use client"
import {Briefing} from "../retail"

import * as React from "react"
import {
  BadgeIndianRupee,
  BarChart3,
  ListOrdered,
  Package,
  PieChart,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react"

import AIInputSearch, {
  type SearchTool,
} from "@/components/kokonutui/ai-input-search"
import MetricCard from "@/components/kokonutui/metric-card"
import {
  EmptyBlock,
  LabelChip,
  Panel,
  SectionHeader,
  StatCard,
} from "@/components/digivoice/ui"
import { ActionButton, MiniBar } from "@/components/digivoice/view-kit"
import {
  categoryBreakdown,
  clockTime,
  formatINR,
  formatQty,
  pendingByPriority,
  revenueInPeriod,
  salesInPeriod,
  shortDate,
  topProducts,
  UNIT_META,
  type Period,
} from "@/lib/digivoice/billing"
import { useDigiVoice, type QueryAnswer } from "@/lib/digivoice/store"
import { cn } from "@/lib/utils"

const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
]

const TOOLS: SearchTool[] = [
  {
    id: "ledger",
    label: "Sales ledger",
    hint: "Revenue, bill counts and averages",
    icon: BadgeIndianRupee,
    color: "#1e3a8a",
    activity: "Reading finalized orders",
    placeholder: "How much did we sell today?",
  },
  {
    id: "products",
    label: "Product mix",
    hint: "Best sellers by revenue",
    icon: Package,
    color: "#9f1239",
    activity: "Ranking products",
    placeholder: "What are the top products this week?",
  },
  {
    id: "queue",
    label: "Live queue",
    hint: "Open carts and priorities",
    icon: ListOrdered,
    color: "#2d7f9d",
    activity: "Counting the queue",
    placeholder: "How many orders are pending?",
  },
  {
    id: "categories",
    label: "Category mix",
    hint: "Where the revenue comes from",
    icon: PieChart,
    color: "#8b5cf6",
    activity: "Splitting by category",
    placeholder: "Which category earned the most?",
  },
]

const SUGGESTIONS = [
  "How much did we sell today?",
  "Show top products this week",
  "How many orders are pending?",
  "Which category earned the most this month?",
]

export default function InsightsView() {
  const {
    state,
    todayRevenue,
    todaySalesCount,
    pendingCount,
    answerQuestion,
    setView,
  } = useDigiVoice()
  const [period, setPeriod] = React.useState<Period>("week")
  const [answer, setAnswer] = React.useState<QueryAnswer | null>(null)

  const series = React.useMemo(
    () =>
      state.dailySales.map((point) => ({
        date: point.date,
        parts: [
          Math.round(point.groceryPaise / 100),
          Math.round(point.dairyPaise / 100),
          Math.round(point.householdPaise / 100),
        ],
      })),
    [state.dailySales]
  )

  const top = React.useMemo(
    () => topProducts(state.orders, period, 6),
    [state.orders, period]
  )
  const categories = React.useMemo(
    () => categoryBreakdown(state.products, state.orders, period),
    [state.products, state.orders, period]
  )
  const periodRevenue = React.useMemo(
    () => revenueInPeriod(state.orders, period),
    [state.orders, period]
  )
  const periodSales = React.useMemo(
    () => salesInPeriod(state.orders, period),
    [state.orders, period]
  )
  const priorities = pendingByPriority(state.orders)
  const monthSales = React.useMemo(
    () => salesInPeriod(state.orders, "month"),
    [state.orders]
  )
  const monthRevenue = React.useMemo(
    () => revenueInPeriod(state.orders, "month"),
    [state.orders]
  )
  const invoiceByOrder = React.useMemo(
    () => new Map(state.invoices.map((invoice) => [invoice.orderId, invoice])),
    [state.invoices]
  )
  const ledger = React.useMemo(
    () =>
      periodSales
        .slice()
        .sort(
          (a, b) =>
            new Date(b.finalizedAt ?? b.updatedAt).getTime() -
            new Date(a.finalizedAt ?? a.updatedAt).getTime()
        )
        .slice(0, 12),
    [periodSales]
  )
  const categoryMax = Math.max(
    1,
    ...categories.map((entry) => Math.round(entry.amount * 100))
  )

  const runLedgerSearch = (
    query: string,
    onSource: (source: {
      domain: string
      title: string
      color?: string
    }) => void
  ) => {
    onSource({
      domain: "orders",
      title: "Finalized order ledger",
      color: "#1e3a8a",
    })
    onSource({
      domain: "invoices",
      title: "Invoice register",
      color: "#2d7f9d",
    })
    onSource({
      domain: "catalogue",
      title: "Catalogue and stock",
      color: "#9f1239",
    })
    return answerQuestion(query)
  }

  return (
    <div className="space-y-4">
      <Briefing full/><SectionHeader
        action={
          <ActionButton onClick={() => setView("invoices")} size="sm" tone="secondary">
            <Wallet className="size-3.5" />
            Open invoices
          </ActionButton>
        }
        description="Ask the ledger a question, or scan the numbers that build the counter's day."
        eyebrow="Insights"
        title="What the shop is telling you"
      />

      <Panel className="relative overflow-hidden p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 right-0 size-56 rounded-full bg-saffron/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.18em]">
              <Sparkles className="size-3.5 text-saffron" />
              Ask DigiVoice
            </p>
            <h2 className="mt-1 font-display text-xl tracking-tight">
              Query the paise-exact ledger
            </h2>
            <p className="mt-1 max-w-xl text-muted-foreground text-xs leading-relaxed">
              The local parser answers from finalized orders, the invoice register and
              the catalogue. Nothing leaves this browser.
            </p>
          </div>
          <LabelChip>English · हिंदी · Hinglish</LabelChip>
        </div>

        <div className="relative mt-3">
          <AIInputSearch
            className="max-w-none"
            defaultModel="DigiVoice local parser"
            defaultTool="ledger"
            models={["DigiVoice local parser", "Paise-exact ledger"]}
            onSearch={async (query, { onSource, signal }) => {
              setAnswer(null)
              await new Promise<void>((resolve) => {
                window.setTimeout(resolve, 700)
              })
              if (signal.aborted) return
              const result = runLedgerSearch(query, onSource)
              if (signal.aborted) return
              setAnswer(result)
            }}
            placeholder="Ask about revenue, top products or the queue…"
            tools={TOOLS}
          />
        </div>

        <div className="relative mt-2 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <button
              className="h-7 rounded-full border border-border/70 bg-card/70 px-2.5 text-[10px] text-muted-foreground transition hover:border-ring/40 hover:text-foreground"
              key={suggestion}
              onClick={() => setAnswer(answerQuestion(suggestion))}
              type="button"
            >
              {suggestion}
            </button>
          ))}
        </div>

        {answer ? (
          <div className="relative mt-3 rounded-2xl border border-primary/25 bg-primary/[0.05] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
                Answer · {answer.period}
              </p>
              <div className="flex flex-wrap gap-1">
                {answer.sources.map((source) => (
                  <LabelChip key={source}>{source}</LabelChip>
                ))}
              </div>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
              {answer.answer}
            </p>
          </div>
        ) : (
          <p className="relative mt-3 rounded-2xl border border-border/60 border-dashed bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
            Ask a question above, or pick a suggestion. Answers cite the ledger,
            invoice register and catalogue.
          </p>
        )}
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          hint={`${todaySalesCount} finalized bill${todaySalesCount === 1 ? "" : "s"}`}
          icon={<BadgeIndianRupee className="size-4" />}
          label="Collected today"
          value={formatINR(todayRevenue)}
        />
        <StatCard
          hint={`${monthSales.length} bills this month`}
          icon={<TrendingUp className="size-4" />}
          label="Month to date"
          tone="saffron"
          value={formatINR(monthRevenue)}
        />
        <StatCard
          hint="Open carts across the counter"
          icon={<ListOrdered className="size-4" />}
          label="Queue depth"
          tone="clay"
          value={String(pendingCount)}
        />
        <StatCard
          hint={`${priorities.URGENT} urgent · ${priorities.HIGH} high`}
          icon={<BarChart3 className="size-4" />}
          label="Need attention"
          tone="sky"
          value={String(priorities.URGENT + priorities.HIGH)}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Panel className="p-4">
          <SectionHeader
            description="Finalized bills only. Drag across the chart or switch the window."
            eyebrow="Revenue"
            title="Six months of rhythm"
          />
          <div className="mt-3">
            <MetricCard
              className="max-w-none rounded-2xl border-0 bg-transparent p-0 dark:bg-transparent"
              currency="INR"
              data={series}
              defaultPeriod={30}
              events={[]}
              label="Revenue"
              periods={[7, 30, 90]}
              segments={["Grocery", "Dairy", "Household"]}
            />
          </div>
        </Panel>

        <Panel className="p-4">
          <SectionHeader
            description="What the selected window added up to."
            eyebrow="Window"
            title="Period summary"
          />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {PERIODS.map((option) => (
              <button
                aria-pressed={period === option.id}
                className={cn(
                  "h-7 rounded-full border px-2.5 font-medium text-[11px] transition",
                  period === option.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                )}
                key={option.id}
                onClick={() => setPeriod(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>

          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">Revenue</dt>
              <dd className="font-display text-2xl tabular">
                {formatINR(periodRevenue)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Finalized bills</dt>
              <dd className="font-semibold tabular">{periodSales.length}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Average bill</dt>
              <dd className="font-semibold tabular">
                {formatINR(
                  Math.round(periodRevenue / Math.max(1, periodSales.length))
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Invoices on file</dt>
              <dd className="font-semibold tabular">{state.invoices.length}</dd>
            </div>
          </dl>

          <div className="mt-3 rounded-2xl border border-border/60 bg-muted/30 p-2.5">
            <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.14em]">
              Priority split
            </p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5 text-center">
              {(["URGENT", "HIGH", "NORMAL", "LOW"] as const).map((priority) => (
                <div key={priority}>
                  <p className="font-display text-lg leading-none tabular">
                    {priorities[priority]}
                  </p>
                  <p className="text-[9px] text-muted-foreground uppercase">
                    {priority.slice(0, 3)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel className="p-4">
          <SectionHeader
            action={<LabelChip>{PERIODS.find((p) => p.id === period)?.label}</LabelChip>}
            description="Ranked by net line revenue in the selected window."
            eyebrow="Best sellers"
            title="Top products"
          />
          {top.length === 0 ? (
            <div className="mt-3">
              <EmptyBlock
                description="No finalized sales in this window yet."
                icon={<Package className="size-5" />}
                title="Nothing sold"
              />
            </div>
          ) : (
            <ol className="mt-3 space-y-2">
              {top.map((product, index) => (
                <li className="flex items-center gap-2.5" key={product.name}>
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-[10px] text-primary-text tabular">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-xs">
                      {product.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {formatQty(product.quantity)} {UNIT_META[product.unit].short} ·{" "}
                      {product.orders} bill{product.orders === 1 ? "" : "s"}
                    </span>
                    <MiniBar
                      className="mt-1"
                      max={Math.max(1, top[0]?.revenuePaise ?? 1)}
                      value={product.revenuePaise}
                    />
                  </span>
                  <span className="font-semibold text-xs tabular">
                    {formatINR(product.revenuePaise)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel className="p-4">
          <SectionHeader
            description="Net line revenue, grouped by the catalogue's categories."
            eyebrow="Mix"
            title="Category breakdown"
          />
          {categories.length === 0 ? (
            <div className="mt-3">
              <EmptyBlock
                description="Finalize a bill to see the category mix."
                icon={<PieChart className="size-5" />}
                title="No category sales"
              />
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {categories.map((category) => {
                const paise = Math.round(category.amount * 100)
                return (
                  <li key={category.name}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium">{category.name}</span>
                      <span className="font-semibold tabular">
                        {formatINR(paise)}
                      </span>
                    </div>
                    <MiniBar max={categoryMax} value={paise} />
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {Math.round((paise / Math.max(1, periodRevenue)) * 100)}% of the
                      window
                    </p>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="p-4">
        <SectionHeader
          action={
            <ActionButton onClick={() => setView("queue")} size="sm" tone="secondary">
              Open queue
            </ActionButton>
          }
          description="Every finalized bill in the selected window, newest first."
          eyebrow="Ledger"
          title="Order register"
        />
        {ledger.length === 0 ? (
          <div className="mt-3">
            <EmptyBlock
              description="No finalized orders in this window."
              icon={<BarChart3 className="size-5" />}
              title="The ledger is quiet"
            />
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead>
                <tr className="text-[9px] text-muted-foreground uppercase tracking-[0.12em]">
                  <th className="pb-2 font-semibold">Order</th>
                  <th className="pb-2 font-semibold">Customer</th>
                  <th className="pb-2 font-semibold">Invoice</th>
                  <th className="pb-2 text-right font-semibold">Items</th>
                  <th className="pb-2 text-right font-semibold">Total</th>
                  <th className="pb-2 text-right font-semibold">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {ledger.map((order) => {
                  const invoice = invoiceByOrder.get(order.id)
                  return (
                    <tr key={order.id}>
                      <td className="py-2 pr-2 font-medium tabular">{order.code}</td>
                      <td className="py-2 pr-2">
                        <p className="truncate font-medium">{order.customerName}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {order.priority.toLowerCase()} priority
                        </p>
                      </td>
                      <td className="py-2 pr-2">
                        <span className="block font-medium tabular">
                          {invoice?.number ?? "—"}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {invoice
                            ? invoice.emailStatus.toLowerCase().replaceAll("_", " ")
                            : "no invoice"}
                        </span>
                      </td>
                      <td className="py-2 text-right tabular">{order.items.length}</td>
                      <td className="py-2 text-right font-semibold tabular">
                        {formatINR(order.totalPaise)}
                      </td>
                      <td className="py-2 text-right text-[10px] text-muted-foreground">
                        <span className="block">
                          {shortDate(order.finalizedAt ?? order.updatedAt)}
                        </span>
                        <span className="tabular">
                          {clockTime(order.finalizedAt ?? order.updatedAt)}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel className="p-4">
          <SectionHeader
            description="The newest commands parsed at this counter."
            eyebrow="Voice trail"
            title="Recent language"
          />
          <ol className="mt-3 space-y-1.5">
            {state.voiceLogs.slice(0, 6).map((log) => (
              <li
                className="flex items-start gap-2 rounded-xl border border-border/50 bg-card/50 px-2.5 py-2"
                key={log.id}
              >
                <span
                  className={cn(
                    "mt-1 size-1.5 shrink-0 rounded-full",
                    log.status === "SUCCESS" ? "bg-emerald-500" : "bg-amber-500"
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[11px]">
                    “{log.raw}”
                  </span>
                  <span className="line-clamp-1 text-[10px] text-muted-foreground">
                    {log.result}
                  </span>
                </span>
                <span className="shrink-0 text-[9px] text-muted-foreground uppercase">
                  {log.language}
                </span>
              </li>
            ))}
            {state.voiceLogs.length === 0 ? (
              <li className="text-muted-foreground text-sm">
                Speak a command to start the trail.
              </li>
            ) : null}
          </ol>
        </Panel>

        <Panel className="bg-primary/[0.05] p-4">
          <SectionHeader
            description="How the numbers are made."
            eyebrow="Method"
            title="Deterministic by design"
          />
          <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
            <li className="flex items-start gap-2">
              <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-primary" />
              Prices and totals are stored as integer paise. Rounding happens once, on
              the final amount.
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-primary" />
              Revenue counts only orders with a finalized timestamp and an invoice.
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-primary" />
              The local parser resolves English, Hindi and Hinglish without sending
              your shop data anywhere.
            </li>
          </ul>
          <p className="mt-3 rounded-xl border border-border/60 bg-card/60 px-2.5 py-2 text-[10px] text-muted-foreground">
            {state.invoices.length} invoices · {state.emailEvents.length} email events ·{" "}
            {state.products.length} catalogue items · {state.dailySales.length} days of
            ledger history.
          </p>
        </Panel>
      </div>
    </div>
  )
}
