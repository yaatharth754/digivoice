"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

import type { NoticeTone } from "@/lib/digivoice/store"

export function ActionButton({
  tone = "primary",
  size = "md",
  className,
  ...props
}: React.ComponentProps<"button"> & {
  tone?: "primary" | "secondary" | "ghost" | "danger" | "saffron"
  size?: "sm" | "md" | "lg"
}) {
  const tones = {
    primary:
      "border-transparent bg-primary text-primary-foreground shadow-[0_12px_24px_-16px_rgba(22,55,40,0.9)] hover:bg-primary/90",
    secondary:
      "border-border bg-card text-foreground hover:border-ring/40 hover:bg-muted",
    ghost:
      "border-transparent bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
    danger:
      "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/90",
    saffron:
      "border-transparent bg-saffron text-[color:var(--ink)] shadow-[0_12px_24px_-16px_rgba(173,116,37,0.8)] hover:bg-saffron/90",
  }
  const sizes = {
    sm: "h-8 gap-1.5 rounded-full px-3 text-xs",
    md: "h-10 gap-2 rounded-full px-4 text-sm",
    lg: "h-11 gap-2 rounded-full px-5 text-sm",
  }
  return (
    <button
      className={cn(
        "inline-flex shrink-0 items-center justify-center border font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45",
        tones[tone],
        sizes[size],
        className
      )}
      type="button"
      {...props}
    />
  )
}

export function Field({
  label,
  hint,
  htmlFor,
  className,
  children,
}: {
  label: string
  hint?: string
  htmlFor?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <label className={cn("block", className)} htmlFor={htmlFor}>
      <span className="mb-1.5 block font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
        {label}
      </span>
      {children}
      {hint ? (
        <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  )
}

export const inputClass =
  "h-10 w-full rounded-xl border border-border bg-background/80 px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/20"

export function reportResult(
  notify: (message: string, tone?: NoticeTone) => void,
  result: { ok: boolean; message: string }
) {
  notify(result.message, result.ok ? "success" : "error")
  return result
}

export function MiniBar({
  value,
  max,
  className,
}: {
  value: number
  max: number
  className?: string
}) {
  const width = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <span
        className="block h-full rounded-full bg-primary/80"
        style={{ width: `${width}%` }}
      />
    </span>
  )
}
