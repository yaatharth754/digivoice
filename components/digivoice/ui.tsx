"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import type { OrderStatus, Priority } from "@/lib/digivoice/types"

export function Panel({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div className={cn("panel", className)} {...props}>
      {children}
    </div>
  )
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.18em]">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="font-display text-xl text-foreground tracking-tight sm:text-[22px]">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

const priorityStyles: Record<Priority, string> = {
  URGENT:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
  HIGH: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  NORMAL:
    "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  LOW: "border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300",
}

export function PriorityPill({
  priority,
  className,
}: {
  priority: Priority
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 font-semibold text-[10px] uppercase tracking-[0.12em]",
        priorityStyles[priority],
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          priority === "URGENT" && "bg-red-500",
          priority === "HIGH" && "bg-orange-500",
          priority === "NORMAL" && "bg-sky-500",
          priority === "LOW" && "bg-zinc-400"
        )}
      />
      {priority.toLowerCase()}
    </span>
  )
}

const statusStyles: Record<OrderStatus, string> = {
  DRAFT:
    "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  ON_HOLD:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  PENDING:
    "border-yellow-200 bg-yellow-50 text-yellow-700 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-300",
  READY:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  FINALIZED:
    "border-green-200 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300",
  CANCELLED:
    "border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-400",
}

const statusLabels: Record<OrderStatus, string> = {
  DRAFT: "Draft",
  ON_HOLD: "On hold",
  PENDING: "Pending",
  READY: "Ready",
  FINALIZED: "Finalized",
  CANCELLED: "Cancelled",
}

export function StatusPill({
  status,
  className,
}: {
  status: OrderStatus
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full border px-2.5 font-semibold text-[11px]",
        statusStyles[status],
        className
      )}
    >
      {statusLabels[status]}
    </span>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "leaf",
  className,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ReactNode
  tone?: "leaf" | "saffron" | "clay" | "sky"
  className?: string
}) {
  const tones = {
    leaf: "bg-primary/10 text-primary-text",
    saffron: "bg-saffron/18 text-[color:var(--saffron)]",
    clay: "bg-clay/15 text-clay",
    sky: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  }
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-[20px] border border-border/70 bg-card/80 p-4 transition-colors hover:bg-card",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-muted-foreground text-xs uppercase tracking-[0.12em]">
          {label}
        </p>
        {icon ? (
          <span className={cn("flex size-8 items-center justify-center rounded-xl", tones[tone])}>
            {icon}
          </span>
        ) : null}
      </div>
      <div className="mt-2 font-display text-[26px] leading-none tracking-tight">{value}</div>
      {hint ? <div className="mt-2 text-muted-foreground text-xs">{hint}</div> : null}
    </div>
  )
}

export function MiniSparkline({
  values,
  className,
  stroke = "currentColor",
}: {
  values: number[]
  className?: string
  stroke?: string
}) {
  if (values.length < 2) return null
  const max = Math.max(...values)
  const min = Math.min(...values)
  const range = max - min || 1
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100
      const y = 30 - ((value - min) / range) * 24
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(" ")
  return (
    <svg
      aria-hidden="true"
      className={cn("h-8 w-full overflow-visible", className)}
      preserveAspectRatio="none"
      viewBox="0 0 100 32"
    >
      <polyline
        fill="none"
        points={points}
        stroke={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function EmptyBlock({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[22px] border border-border/70 border-dashed bg-muted/35 px-6 py-10 text-center",
        className
      )}
    >
      {icon ? (
        <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-card text-muted-foreground shadow-sm">
          {icon}
        </span>
      ) : null}
      <p className="font-medium text-sm">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-muted-foreground text-xs leading-relaxed">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function LabelChip({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full border border-border/80 bg-card/70 px-2.5 font-medium text-[11px] text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  )
}

export function ShopMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex size-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[0_10px_24px_-12px_rgba(0,0,80,0.8)]",
        className
      )}
    >
      <span className="font-display text-lg leading-none">द</span>
      <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-card bg-saffron" />
    </span>
  )
}
