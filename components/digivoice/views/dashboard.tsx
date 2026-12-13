"use client"
import {Briefing} from "../retail"

import {lowStock, available} from "@/lib/digivoice/transactions"
import * as React from "react"
import {
  ArrowRight,
  ArrowUpRight,
  BadgeIndianRupee,
  Boxes,
  CheckCheck,
  CircleAlert,
  Clock,
  Flame,
  Mail,
  Mic,
  PackageCheck,
  ReceiptText,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react"

import AppleActivityCard from "@/components/kokonutui/apple-activity-card"
import LiquidGauge from "@/components/kokonutui/liquid-gauge"
import MetricCard from "@/components/kokonutui/metric-card"
import NotificationStack, {
  type StackNotification,
} from "@/components/kokonutui/notification-stack"
import SpendingRing, {
  type SpendingCategory,
} from "@/components/kokonutui/spending-ring"
import { StatusIsland, type IslandTask } from "@/components/kokonutui/status-island"
import {
  EmptyBlock,
  Panel,
  PriorityPill,
  SectionHeader,
  StatCard,
  StatusPill,
} from "@/components/digivoice/ui"
import { ActionButton, MiniBar } from "@/components/digivoice/view-kit"
import {
  billedLine,
  categoryBreakdown,
  clockTime,
  formatINR,
  formatQty,
  isSale,
  pendingByPriority,
  shortDate,
  topProducts,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { useDigiVoice } from "@/lib/digivoice/store"

const CHART_COLORS = [
  { stroke: "stroke-blue-900 dark:stroke-blue-300", dot: "bg-blue-900 dark:bg-blue-300" },
  { stroke: "stroke-rose-800 dark:stroke-rose-300", dot: "bg-rose-800 dark:bg-rose-300" },
  { stroke: "stroke-sky-500 dark:stroke-sky-400", dot: "bg-sky-500 dark:bg-sky-400" },
  { stroke: "stroke-rose-500 dark:stroke-rose-400", dot: "bg-rose-500 dark:bg-rose-400" },
  { stroke: "stroke-violet-500 dark:stroke-violet-400", dot: "bg-violet-500 dark:bg-violet-400" },
  { stroke: "stroke-zinc-400 dark:stroke-zinc-500", dot: "bg-zinc-400 dark:bg-zinc-500" },
]

export default function DashboardView() {
  const {
    state,
    activeCarts,
    activeOrder,
    todayRevenue,
    todaySalesCount,
    pendingCount,
    setView,
    switchOrder,
  } = useDigiVoice()

  const priorities = pendingByPriority(state.orders)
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

  const weekCategories = React.useMemo(
    () => categoryBreakdown(state.products, state.orders, "week"),
    [state.products, state.orders]
  )

  const previousWeek = React.useMemo(() => {
    const now = new Date()
    const day = now.getDay()
    const thisWeekStart = new Date(now)
    thisWeekStart.setDate(now.getDate() - ((day + 6) % 7))
    thisWeekStart.setHours(0, 0, 0, 0)
    const previousStart = new Date(thisWeekStart)
    previousStart.setDate(previousStart.getDate() - 7)
    const productCategory = new Map(
      state.products.map((product) => [product.id, product.category])
    )
    const totals = new Map<string, number>()
    for (const order of state.orders.filter(isSale)) {
      const time = new Date(order.finalizedAt ?? order.updatedAt).getTime()
      if (time < previousStart.getTime() || time >= thisWeekStart.getTime()) continue
      for (const item of order.items) {
        const category =
          (item.productId && productCategory.get(item.productId)) || "Other"
        totals.set(category, (totals.get(category) ?? 0) + billedLine(item) / 100)
      }
    }
    return totals
  }, [state.orders, state.products])

  const spending: SpendingCategory[] =
    weekCategories.length > 0
      ? weekCategories.slice(0, 5).map((category, index) => {
          const before = previousWeek.get(category.name) ?? 0
          const change =
            before > 0
              ? Math.round(((category.amount - before) / before) * 1000) / 10
              : undefined
          return {
            name: category.name,
            amount: Math.round(category.amount),
            change,
            ...CHART_COLORS[index % CHART_COLORS.length],
          }
        })
      : [
          {
            name: "No sales yet",
            amount: 1,
            change: 0,
            ...CHART_COLORS[0],
          },
        ]

  const lowProducts = state.products
    .filter(lowStock)
    .slice()
    .sort((a, b) => available(a) - available(b))
    .slice(0, 5)

  const healthyShare = Math.round(
    (state.products.filter((product) => product.active && !lowStock(product)).length /
      Math.max(1, state.products.filter((product) => product.active).length)) *
      100
  )

  const top = topProducts(state.orders, "week", 4)
  const latestInvoice = state.invoices[0]
  const latestEmail = state.emailEvents[0]
  const urgentOrder = activeCarts.find((order) => order.priority === "URGENT")

  const notifications: StackNotification[] = [
    urgentOrder
      ? {
          id: `urgent-${urgentOrder.id}`,
          app: "Queue",
          title: `${urgentOrder.customerName} is urgent`,
          body: `${urgentOrder.code} · ${formatINR(urgentOrder.totalPaise)} · waiting since ${clockTime(urgentOrder.createdAt)}`,
          time: "now",
          icon: (
            <span className="flex size-8 items-center justify-center rounded-lg bg-red-500 text-white">
              <Flame className="size-4" />
            </span>
          ),
        }
      : null,
    lowProducts[0]
      ? {
          id: `stock-${lowProducts[0].id}`,
          app: "Stock",
          title: `${lowProducts[0].name} is running low`,
          body: `Only ${formatQty(available(lowProducts[0]))} ${UNIT_META[lowProducts[0].stockUnit].short} left on the shelf.`,
          time: "today",
          icon: (
            <span className="flex size-8 items-center justify-center rounded-lg bg-amber-500 text-white">
              <Boxes className="size-4" />
            </span>
          ),
        }
      : null,
    latestEmail && latestInvoice
      ? {
          id: `mail-${latestEmail.id}`,
          app: "Mail",
          title: `${latestInvoice.number} ${latestEmail.status.toLowerCase()}`,
          body: `Sent to ${latestEmail.recipient}. Resend is deduplicated automatically.`,
          time: clockTime(latestEmail.at),
          icon: (
            <span className="flex size-8 items-center justify-center rounded-lg bg-sky-500 text-white">
              <Mail className="size-4" />
            </span>
          ),
        }
      : null,
  ].filter(Boolean) as StackNotification[]

  const islandTasks: IslandTask[] = [
    {
      id: "queue-live",
      label: `${pendingCount} carts in the queue`,
      detail: `${priorities.URGENT} urgent · ${activeCarts.filter((order) => order.status === "READY").length} ready`,
      status: "running",
      progress: Math.min(1, pendingCount / 5),
      action: { label: "Open queue", onClick: () => setView("queue") },
    },
    ...state.voiceLogs.slice(0, 2).map<IslandTask>((log) => ({
      id: log.id,
      label: log.raw,
      detail: log.result,
      status: log.status === "SUCCESS" ? "done" : "error",
      action: { label: "View log", onClick: () => setView("insights") },
    })),
  ]

  return (
    <div className="space-y-4">
      <section className="panel relative z-10 bg-gradient-to-br from-primary/[0.08] via-card/85 to-saffron/[0.14] p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-saffron/25 blur-3xl"
        />
        <div className="relative grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 font-semibold text-[10px] text-emerald-700 uppercase tracking-[0.14em] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Counter online
              </span>
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border/70 bg-card/70 px-2.5 text-[11px] text-muted-foreground">
                <Mic className="size-3" />
                English · हिंदी · Hinglish
              </span>
            </div>
            <h2 className="mt-3 font-display text-[30px] leading-[1.08] tracking-tight sm:text-[36px]">
              Namaste, {state.shop.ownerName.split(" ")[0]} ji.
              <span className="block text-primary-text/80">The counter is listening.</span>
            </h2>
            <p className="mt-2 max-w-xl text-muted-foreground text-sm leading-relaxed">
              {todaySalesCount} bills worth {formatINR(todayRevenue)} are finalized today.
              {activeOrder
                ? ` ${activeOrder.customerName}'s cart is open with ${activeOrder.items.length} items.`
                : " Open a cart to start the next bill."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <ActionButton onClick={() => setView("counter")}>
                <ShoppingCart className="size-4" />
                Open the counter
              </ActionButton>
              <ActionButton onClick={() => setView("queue")} tone="secondary">
                <ListIcon />
                Priority queue
              </ActionButton>
              <ActionButton onClick={() => setView("invoices")} tone="ghost">
                <ReceiptText className="size-4" />
                Recent invoices
              </ActionButton>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <HeroStat
              icon={<BadgeIndianRupee className="size-4" />}
              label="Collected today"
              value={formatINR(todayRevenue)}
              hint={`${todaySalesCount} finalized bills`}
            />
            <HeroStat
              icon={<Clock className="size-4" />}
              label="Waiting now"
              value={String(pendingCount)}
              hint={`${priorities.URGENT} urgent · ${priorities.HIGH} high`}
            />
            <HeroStat
              icon={<Users className="size-4" />}
              label="Active carts"
              value={String(activeCarts.length)}
              hint="Maximum 5 at a time"
            />
            <HeroStat
              icon={<TrendingUp className="size-4" />}
              label="Week revenue"
              value={formatINR(
                Math.round(
                  weekCategories.reduce((sum, category) => sum + category.amount, 0) * 100
                )
              )}
              hint="Finalized orders only"
            />
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 border-border/60 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {["add 2 kg basmati rice", "aaj kitna becha?", "mark ready"].map(
              (command) => (
                <span
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border/70 bg-card/70 px-2.5 text-[11px] text-muted-foreground"
                  key={command}
                >
                  <Sparkles className="size-3 text-saffron" />
                  {command}
                </span>
              )
            )}
          </div>
          <StatusIsland className="shrink-0" tasks={islandTasks} />
        </div>
      </section>
      <Briefing/>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          hint={`${formatINR(Math.round(todayRevenue / Math.max(1, todaySalesCount)))} average bill`}
          icon={<BadgeIndianRupee className="size-4" />}
          label="Today's revenue"
          value={formatINR(todayRevenue)}
        />
        <StatCard
          hint={`${activeCarts.length} of 5 carts open`}
          icon={<ShoppingCart className="size-4" />}
          label="Active carts"
          tone="saffron"
          value={String(activeCarts.length)}
        />
        <StatCard
          hint={`${priorities.URGENT} urgent, ${priorities.HIGH} high priority`}
          icon={<ListIcon />}
          label="Queue depth"
          tone="clay"
          value={String(pendingCount)}
        />
        <StatCard
          hint={`${state.products.filter((product) => product.active).length} active SKUs`}
          icon={<PackageCheck className="size-4" />}
          label="Catalogue health"
          tone="sky"
          value={`${healthyShare}%`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Panel className="p-4">
          <SectionHeader
            description="Finalized bills only. Drag across the chart or use the period pills."
            eyebrow="Revenue"
            title="Sales rhythm"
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

        <Panel className="overflow-hidden bg-card/70 p-4">
          <SectionHeader
            description="Revenue, bills and packed carts against today's goals."
            eyebrow="Today"
            title="Counter rings"
          />
          <AppleActivityCard
            activities={[
              {
                label: "REVENUE",
                color: "#1e3a8a",
                colorEnd: "#5b7bd5",
                size: 200,
                current: Math.round(todayRevenue / 100),
                target: 15000,
                unit: "₹",
              },
              {
                label: "BILLS",
                color: "#9f1239",
                colorEnd: "#c77d8d",
                size: 160,
                current: todaySalesCount,
                target: 20,
                unit: "BILLS",
              },
              {
                label: "PACKED",
                color: "#2d9cc9",
                colorEnd: "#73d4f4",
                size: 120,
                current: activeCarts.filter((order) => order.status === "READY").length,
                target: 5,
                unit: "CARTS",
              },
            ]}
            className="max-w-none p-0 pt-2"
            title="Today's goals"
          />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel className="p-4">
          <SectionHeader
            description="Where the week's revenue came from."
            eyebrow="Category mix"
            title="What the shop sold"
          />
          <div className="mt-3 flex justify-center">
            <SpendingRing
              categories={spending}
              className="max-w-none border-0 bg-transparent p-0 dark:bg-transparent"
              currency="INR"
              title="This week"
            />
          </div>
        </Panel>

        <Panel className="p-4">
          <SectionHeader
            description="Low-stock alerts and the latest customer email."
            eyebrow="Alerts"
            title="Things to notice"
          />
          <div className="mt-2">
            <NotificationStack notifications={notifications} />
          </div>
          <div className="mt-3 rounded-2xl border border-border/60 bg-muted/35 p-3">
            <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
              Stock cover
            </p>
            <p className="mt-1 text-muted-foreground text-xs">
              {lowProducts[0]
                ? `${lowProducts[0].name} has ${formatQty(available(lowProducts[0]))} ${UNIT_META[lowProducts[0].stockUnit].short} left.`
                : "Every active product has healthy stock."}
            </p>
            <ActionButton
              className="mt-2"
              onClick={() => setView("catalogue")}
              size="sm"
              tone="secondary"
            >
              Review catalogue
              <ArrowRight className="size-3" />
            </ActionButton>
          </div>
        </Panel>

        <Panel className="flex flex-col items-center justify-center bg-card/70 p-4">
          <LiquidGauge
            className="h-[18rem] w-full max-w-[16rem] border-0 bg-transparent dark:bg-transparent"
            label="Catalogue health"
            readOnly
            total={100}
            unit="%"
            value={healthyShare}
            warnAt={35}
          />
          <p className="mt-1 text-center text-muted-foreground text-xs">
            {state.products.filter((product) => product.active && !lowStock(product)).length} of{" "}
            {state.products.filter(p=>p.active).length} active SKUs are above minimum.
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel className="p-4">
          <SectionHeader
            action={
              <ActionButton onClick={() => setView("counter")} size="sm" tone="secondary">
                Open counter
                <ArrowUpRight className="size-3.5" />
              </ActionButton>
            }
            description="Sorted by priority, then age. Open a cart without leaving the dashboard."
            eyebrow="Live carts"
            title="Waiting customers"
          />
          <div className="mt-3 space-y-2">
            {activeCarts.length === 0 ? (
              <EmptyBlock
                description="Every cart is billed. Start a new one from the counter."
                icon={<CheckCheck className="size-5" />}
                title="The counter is clear"
              />
            ) : (
              activeCarts.slice(0, 5).map((order) => (
                <button
                  className="flex w-full flex-col gap-2 rounded-2xl border border-border/60 bg-card/55 p-3 text-left transition hover:border-ring/35 hover:bg-card sm:flex-row sm:items-center"
                  key={order.id}
                  onClick={() => switchOrder(order.id)}
                  type="button"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-sm">{order.customerName}</span>
                      <PriorityPill priority={order.priority} />
                      <StatusPill status={order.status} />
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="tabular">{order.code}</span>
                      <span>·</span>
                      <span>{order.items.length} items</span>
                      <span>·</span>
                      <span>since {clockTime(order.createdAt)}</span>
                    </span>
                  </span>
                  <span className="flex items-center gap-3 sm:flex-col sm:items-end">
                    <span className="font-display text-lg tabular">
                      {formatINR(order.totalPaise)}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {order.status === "READY" ? "Ready to bill" : "In progress"}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </Panel>

        <div className="grid gap-4">
          <Panel className="p-4">
            <SectionHeader
              action={
                <ActionButton onClick={() => setView("insights")} size="sm" tone="ghost">
                  Insights
                  <ArrowRight className="size-3" />
                </ActionButton>
              }
              description="Revenue leaders over the last seven days."
              eyebrow="Best sellers"
              title="Top products"
            />
            <ol className="mt-3 space-y-2">
              {top.length === 0 ? (
                <li className="text-muted-foreground text-sm">No finalized sales this week.</li>
              ) : (
                top.map((product, index) => (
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
                        {product.orders} bills
                      </span>
                    </span>
                    <span className="font-semibold text-xs tabular">
                      {formatINR(product.revenuePaise)}
                    </span>
                  </li>
                ))
              )}
            </ol>
          </Panel>

          <Panel className="p-4">
            <SectionHeader
              description="The newest parsed commands from the voice console."
              eyebrow="Voice log"
              title="Recent commands"
            />
            <ol className="mt-3 space-y-1.5">
              {state.voiceLogs.slice(0, 4).map((log) => (
                <li
                  className="flex items-start gap-2 rounded-xl border border-border/50 bg-card/50 px-2.5 py-2"
                  key={log.id}
                >
                  <span
                    className={
                      log.status === "SUCCESS"
                        ? "mt-1 size-1.5 shrink-0 rounded-full bg-emerald-500"
                        : "mt-1 size-1.5 shrink-0 rounded-full bg-amber-500"
                    }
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
            </ol>
          </Panel>
        </div>
      </div>

      <Panel className="p-4">
        <SectionHeader
          action={
            <ActionButton onClick={() => setView("catalogue")} size="sm" tone="secondary">
              Full catalogue
              <ArrowRight className="size-3" />
            </ActionButton>
          }
          description="Restock before the evening rush."
          eyebrow="Low stock"
          title="Shelf watch"
        />
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {lowProducts.map((product) => (
            <div
              className="rounded-2xl border border-border/60 bg-card/55 p-3"
              key={product.id}
            >
              <p className="truncate font-medium text-xs">{product.name}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">{product.category}</p>
              <p className="mt-2 font-display text-lg tabular">
                {formatQty(available(product))}{" "}
                <span className="font-sans text-[10px] text-muted-foreground">
                  {UNIT_META[product.stockUnit].short} left
                </span>
              </p>
              <MiniBar className="mt-2" max={20} value={available(product)} />
            </div>
          ))}
        </div>
      </Panel>

      {latestInvoice ? (
        <Panel className="flex flex-col items-start justify-between gap-3 bg-primary/[0.06] p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary-text">
              <ReceiptText className="size-5" />
            </span>
            <div>
              <p className="font-medium text-sm">
                Latest invoice {latestInvoice.number}
              </p>
              <p className="text-muted-foreground text-xs">
                {latestInvoice.customerName} · {formatINR(latestInvoice.totalPaise)} ·{" "}
                {shortDate(latestInvoice.createdAt)} · email{" "}
                {latestInvoice.emailStatus.toLowerCase().replaceAll("_", " ")}
              </p>
            </div>
          </div>
          <ActionButton onClick={() => setView("invoices")} tone="secondary">
            Open invoices
            <ArrowRight className="size-4" />
          </ActionButton>
        </Panel>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-3">
        <MiniStat
          icon={<Flame className="size-4" />}
          label="Urgent"
          value={priorities.URGENT}
        />
        <MiniStat
          icon={<CircleAlert className="size-4" />}
          label="Low stock"
          value={state.products.filter((product) => lowStock(product)).length}
        />
        <MiniStat
          icon={<ArrowUpRight className="size-4" />}
          label="Avg bill"
          value={formatINR(Math.round(todayRevenue / Math.max(1, todaySalesCount)))}
        />
      </div>
    </div>
  )
}

function HeroStat({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card/70 p-3 backdrop-blur-sm">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <span className="flex size-6 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
          {icon}
        </span>
        <span className="font-semibold text-[9px] uppercase tracking-[0.14em]">
          {label}
        </span>
      </div>
      <p className="mt-1.5 font-display text-xl leading-none tabular">{value}</p>
      <p className="mt-1 truncate text-[10px] text-muted-foreground">{hint}</p>
    </div>
  )
}

function MiniStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-border/60 bg-card/45 px-3 py-2">
      <span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary-text">
        {icon}
      </span>
      <span>
        <span className="block font-semibold text-[9px] text-muted-foreground uppercase tracking-[0.16em]">
          {label}
        </span>
        <span className="font-display text-base tabular">{value}</span>
      </span>
    </div>
  )
}

function ListIcon() {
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
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  )
}
