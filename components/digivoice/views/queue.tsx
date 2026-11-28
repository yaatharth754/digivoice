"use client"

import * as React from "react"
import {
  ArrowRight,
  Check,
  CheckCheck,
  CircleAlert,
  Clock,
  Flame,
  ListChecks,
  Plus,
  ReceiptText,
  ShoppingCart,
  Trash2,
} from "lucide-react"

import AIOrderStatus from "@/components/kokonutui/ai-order-status"
import HoldButton from "@/components/kokonutui/hold-button"
import SmoothTab, { type SwipeTabItem } from "@/components/kokonutui/smooth-tab"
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
  inputClass,
  MiniBar,
  reportResult,
} from "@/components/digivoice/view-kit"
import {
  clockTime,
  formatINR,
  pendingByPriority,
  priorityWeight,
  statusLabel,
} from "@/lib/digivoice/billing"
import { sortActiveOrders, useDigiVoice } from "@/lib/digivoice/store"
import type { Order, Priority } from "@/lib/digivoice/types"
import { cn } from "@/lib/utils"

const PRIORITIES: Priority[] = ["LOW", "NORMAL", "HIGH", "URGENT"]

function waitedMinutes(order: Order) {
  return Math.max(
    0,
    Math.round((Date.now() - new Date(order.createdAt).getTime()) / 60_000)
  )
}

function waitedLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

export default function QueueView() {
  const { state, activeCarts, pendingCount, setView } = useDigiVoice()
  const [filter, setFilter] = React.useState("all")

  const priorities = pendingByPriority(state.orders)
  const readyCount = activeCarts.filter((order) => order.status === "READY").length
  const holdCount = activeCarts.filter((order) => order.status === "ON_HOLD").length
  const nextPick = React.useMemo(() => sortActiveOrders(state.orders)[0], [state.orders])

  const rowsFor = React.useCallback(
    (id: string) => {
      switch (id) {
        case "urgent":
          return activeCarts.filter((order) => order.priority === "URGENT")
        case "high":
          return activeCarts.filter((order) => order.priority === "HIGH")
        case "ready":
          return activeCarts.filter((order) => order.status === "READY")
        case "hold":
          return activeCarts.filter((order) => order.status === "ON_HOLD")
        default:
          return activeCarts
      }
    },
    [activeCarts]
  )

  const items: SwipeTabItem[] = [
    { id: "all", title: `All ${activeCarts.length}` },
    { id: "urgent", title: `Urgent ${priorities.URGENT}` },
    { id: "high", title: `High ${priorities.HIGH}` },
    { id: "ready", title: `Ready ${readyCount}` },
    { id: "hold", title: `Hold ${holdCount}` },
  ].map((item) => ({
    ...item,
    content: <QueueList orders={rowsFor(item.id)} onOpen={() => setView("counter")} />,
  }))

  return (
    <div className="space-y-4">
      <SectionHeader
        action={
          <ActionButton onClick={() => setView("counter")} size="sm" tone="secondary">
            <ShoppingCart className="size-3.5" />
            Open counter
          </ActionButton>
        }
        description="Every open cart, sorted by urgency and then by how long the customer has waited."
        eyebrow="Priority queue"
        title="The counter line"
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <QueueStat
          hint="Draft, held and packed carts"
          icon={<ShoppingCart className="size-4" />}
          label="Waiting now"
          value={String(pendingCount)}
        />
        <QueueStat
          hint="Act on these first"
          icon={<Flame className="size-4" />}
          label="Urgent"
          tone="danger"
          value={String(priorities.URGENT)}
        />
        <QueueStat
          hint="Ready to bill at the counter"
          icon={<ReceiptText className="size-4" />}
          label="Packed"
          tone="success"
          value={String(readyCount)}
        />
        <QueueStat
          hint="Paused, still holding a slot"
          icon={<Clock className="size-4" />}
          label="On hold"
          tone="warning"
          value={String(holdCount)}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0">
          <SmoothTab
            activeColor="bg-primary"
            activeTextColor="text-primary-foreground"
            className="max-w-none"
            items={items}
            label="Queue filters"
            onChange={setFilter}
            value={filter}
          />
          <p className="mt-2 px-1 text-[11px] text-muted-foreground">
            Swipe or use arrow keys to move between filters. Counts update live as
            carts are opened, held or billed.
          </p>
        </div>

        <div className="space-y-4">
          <Panel className="p-4">
            <SectionHeader
              description="The highest-priority cart right now, with the expected turn at the counter."
              eyebrow="Next pick"
              title={nextPick ? `${nextPick.customerName} is up` : "The queue is clear"}
            />
            <div className="mt-3">
              {nextPick ? (
                <NextPick order={nextPick} />
              ) : (
                <EmptyBlock
                  description="Everything is billed. Open a cart to start the next queue."
                  icon={<CheckCheck className="size-5" />}
                  title="No one is waiting"
                />
              )}
            </div>
          </Panel>

          <Panel className="p-4">
            <SectionHeader
              description="How the line is weighted. Urgent carts always float to the top."
              eyebrow="Pressure"
              title="Queue mix"
            />
            <div className="mt-3 space-y-2.5">
              {PRIORITIES.slice()
                .reverse()
                .map((priority) => (
                  <div key={priority}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <PriorityPill priority={priority} />
                      <span className="font-semibold text-xs tabular">
                        {priorities[priority]}
                      </span>
                    </div>
                    <MiniBar
                      max={Math.max(1, pendingCount)}
                      value={priorities[priority]}
                    />
                  </div>
                ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-muted/35 px-3 py-2 text-[11px]">
              <span className="text-muted-foreground">Packed and ready</span>
              <span className="font-semibold tabular">
                {readyCount} of {Math.max(1, pendingCount)}
              </span>
            </div>
            <ActionButton
              className="mt-3 w-full"
              onClick={() => setView("invoices")}
              size="sm"
              tone="secondary"
            >
              <ReceiptText className="size-3.5" />
              Go to ready-to-bill
            </ActionButton>
          </Panel>
        </div>
      </div>

      <TasksPanel />
    </div>
  )
}

function QueueStat({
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
  tone?: "default" | "danger" | "success" | "warning"
}) {
  const tones = {
    default: "bg-primary/10 text-primary-text",
    danger: "bg-red-500/10 text-red-600 dark:text-red-300",
    success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    warning: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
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

function QueueList({
  orders,
  onOpen,
}: {
  orders: Order[]
  onOpen: () => void
}) {
  if (orders.length === 0) {
    return (
      <EmptyBlock
        description="This filter has no carts. Try All or open a new cart at the counter."
        icon={<ListChecks className="size-5" />}
        title="Nothing in this view"
      />
    )
  }
  return (
    <ul className="space-y-2.5">
      {orders.map((order) => (
        <QueueRow key={order.id} order={order} onOpen={onOpen} />
      ))}
    </ul>
  )
}

function QueueRow({ order, onOpen }: { order: Order; onOpen: () => void }) {
  const {
    holdOrder,
    markReady,
    setPriority,
    requestConfirmation,
    switchOrder,
    notify,
  } = useDigiVoice()
  const waited = waitedMinutes(order)
  const invoice = order.invoiceId
  const preview = order.items.slice(0, 3).map((item) => item.name).join(", ")

  return (
    <li className="rounded-2xl border border-border/60 bg-card/65 p-3 transition-colors hover:border-ring/30 hover:bg-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-semibold text-sm">{order.customerName}</p>
            <StatusPill status={order.status} />
            <PriorityPill priority={order.priority} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span className="tabular">{order.code}</span>
            <span>·</span>
            <span>{order.items.length} items</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3" />
              {waitedLabel(waited)} wait
            </span>
            <span>·</span>
            <span>opened {clockTime(order.createdAt)}</span>
          </p>
          {preview ? (
            <p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground/90">
              {preview}
              {order.items.length > 3 ? ` +${order.items.length - 3} more` : ""}
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-300">
              Empty cart — add items before billing.
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="font-display text-lg leading-none tabular">
            {formatINR(order.totalPaise)}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {statusLabel(order.status)}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <ActionButton
          onClick={() => {
            const result = switchOrder(order.id)
            if (result.ok) onOpen()
            else notify(result.message, "error")
          }}
          size="sm"
        >
          Open cart
          <ArrowRight className="size-3" />
        </ActionButton>

        {!invoice && order.status !== "READY" ? (
          <ActionButton
            onClick={() => reportResult(notify, markReady(order.id))}
            size="sm"
            tone="secondary"
          >
            <Check className="size-3" />
            Mark ready
          </ActionButton>
        ) : null}

        {invoice ? (
          <ActionButton
            onClick={() => requestConfirmation("GENERATE_INVOICE", order.id)}
            size="sm"
            tone="secondary"
          >
            <ReceiptText className="size-3" />
            Generate invoice
          </ActionButton>
        ) : null}

        <label className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-1 text-[10px] text-muted-foreground">
          <span className="sr-only">Priority for {order.customerName}</span>
          <span aria-hidden="true">Priority</span>
          <select
            className="cursor-pointer bg-transparent font-semibold text-foreground text-[10px] uppercase outline-none"
            onChange={(event) =>
              reportResult(notify, setPriority(order.id, event.target.value as Priority))
            }
            value={order.priority}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </select>
        </label>

        <button
          className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-2.5 font-medium text-[10px] text-muted-foreground transition hover:text-foreground"
          onClick={() => reportResult(notify, holdOrder(order.id))}
          type="button"
        >
          {order.status === "ON_HOLD" ? "Resume" : "Hold"}
        </button>

        <HoldButton
          className="scale-90"
          holdDuration={900}
          holdingLabel="Keep holding…"
          onHoldComplete={() => requestConfirmation("CANCEL_ORDER", order.id)}
          resetAfter={900}
          variant="red"
        >
          <span className="text-[10px]">Cancel</span>
        </HoldButton>

        {order.priority === "URGENT" ? (
          <LabelChip className="border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <Flame className="mr-1 size-3" />
            Act first
          </LabelChip>
        ) : null}
      </div>
    </li>
  )
}

function NextPick({ order }: { order: Order }) {
  const { state } = useDigiVoice()
  const waited = Math.max(1, waitedMinutes(order))
  const expected = new Date(
    new Date(order.createdAt).getTime() + 25 * 60_000
  ).toISOString()
  const progress =
    order.status === "READY"
      ? 0.92
      : Math.min(0.9, Math.max(0.18, order.items.length / 8))

  return (
    <AIOrderStatus
      className="max-w-none"
      message={`Next pick — ${order.customerName} has been waiting ${waitedLabel(waited)}. ${
        order.items.length
      } items · ${statusLabel(order.status)}.`}
      minuteMs={60_000}
      order={{
        merchant: state.shop.name,
        orderId: order.code.replace("ORD-", ""),
        courier: order.customerName,
        vehicle: `${order.priority} priority · ${formatINR(order.totalPaise)}`,
        minutes: waited,
        progress,
        arriveAt: clockTime(expected),
      }}
      status="on-the-way"
    />
  )
}

function TasksPanel() {
  const { state, addTask, toggleTask, removeTask, notify } = useDigiVoice()
  const [title, setTitle] = React.useState("")
  const [priority, setPriority] = React.useState<Priority>("NORMAL")

  const tasks = React.useMemo(
    () =>
      state.tasks.slice().sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1
        const weight = priorityWeight(a.priority) - priorityWeight(b.priority)
        if (weight !== 0) return weight
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      }),
    [state.tasks]
  )

  const openCount = state.tasks.filter((task) => !task.done).length

  return (
    <Panel className="p-4">
      <SectionHeader
        action={<LabelChip>{openCount} open</LabelChip>}
        description="Counter chores and follow-ups. The same urgency order as the cart queue."
        eyebrow="Priority tasks"
        title="Don't forget"
      />

      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          const result = addTask(title, priority)
          if (result.ok) setTitle("")
          reportResult(notify, result)
        }}
      >
        <input
          aria-label="New task"
          className={cn(inputClass, "flex-1")}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Restock curd before the evening rush…"
          value={title}
        />
        <div className="flex gap-2">
          <select
            aria-label="Task priority"
            className="h-10 rounded-xl border border-border bg-background/80 px-3 text-xs font-semibold outline-none focus:border-ring"
            onChange={(event) => setPriority(event.target.value as Priority)}
            value={priority}
          >
            {PRIORITIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <ActionButton disabled={!title.trim()} type="submit">
            <Plus className="size-4" />
            Add
          </ActionButton>
        </div>
      </form>

      <ul className="mt-3 grid gap-2 md:grid-cols-2">
        {tasks.length === 0 ? (
          <li className="md:col-span-2">
            <EmptyBlock
              description="Add a follow-up above; it will stay in priority order."
              icon={<ListChecks className="size-5" />}
              title="No tasks on the board"
            />
          </li>
        ) : (
          tasks.map((task) => (
            <li
              className={cn(
                "flex items-start gap-2.5 rounded-2xl border border-border/60 bg-card/60 p-2.5",
                task.done && "opacity-60"
              )}
              key={task.id}
            >
              <button
                aria-label={task.done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                aria-pressed={task.done}
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition",
                  task.done
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-transparent hover:border-ring"
                )}
                onClick={() => reportResult(notify, toggleTask(task.id))}
                type="button"
              >
                <Check className="size-3" />
              </button>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-xs leading-snug",
                    task.done && "line-through decoration-muted-foreground/60"
                  )}
                >
                  {task.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <PriorityPill priority={task.priority} />
                  {task.dueLabel ? (
                    <span className="text-[10px] text-muted-foreground">
                      {task.dueLabel}
                    </span>
                  ) : null}
                </div>
              </div>
              <button
                aria-label={`Remove ${task.title}`}
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                onClick={() => reportResult(notify, removeTask(task.id))}
                type="button"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))
        )}
      </ul>

      {state.tasks.some((task) => task.priority === "URGENT" && !task.done) ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-red-50 px-2.5 py-2 text-[11px] text-red-700 dark:bg-red-500/10 dark:text-red-300">
          <CircleAlert className="mt-0.5 size-3 shrink-0" />
          You still have urgent tasks open. Clear them before the evening rush.
        </p>
      ) : null}
    </Panel>
  )
}
