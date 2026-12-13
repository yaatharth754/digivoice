import type { Order } from "@/lib/digivoice/types"
import type { Period } from "@/lib/digi-ai/types"

/**
 * Server-side reports must use the shop's day, not the server's UTC day.
 * DigiVoice is built for Indian shops, so period boundaries are calculated in
 * Asia/Kolkata (UTC+05:30). India has no daylight saving time.
 */
const IST_OFFSET_MS = 330 * 60_000
const DAY_MS = 24 * 60 * 60_000

function istParts(ms: number) {
  const shifted = new Date(ms + IST_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  }
}

function istDayStart(ms: number) {
  const { year, month, day } = istParts(ms)
  return Date.UTC(year, month, day) - IST_OFFSET_MS
}

export interface PeriodBounds {
  startMs?: number
  endMs?: number
}

export function periodBounds(period: Period, now = Date.now()): PeriodBounds {
  const today = istDayStart(now)
  switch (period) {
    case "today":
      return { startMs: today }
    case "yesterday":
      return { startMs: today - DAY_MS, endMs: today }
    case "week": {
      const { weekday } = istParts(now)
      return { startMs: today - ((weekday + 6) % 7) * DAY_MS }
    }
    case "month": {
      const { year, month } = istParts(now)
      return { startMs: Date.UTC(year, month, 1) - IST_OFFSET_MS }
    }
    default:
      return {}
  }
}

export const PERIOD_LABEL: Record<Period, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  month: "This month",
  all: "All time",
}

export function salesForPeriod(orders: Order[], period: Period, now = Date.now()) {
  const { startMs, endMs } = periodBounds(period, now)
  return orders.filter((order) => {
    if (order.status !== "FINALIZED" || !order.finalizedAt) return false
    const at = new Date(order.finalizedAt).getTime()
    if (!Number.isFinite(at)) return false
    if (startMs !== undefined && at < startMs) return false
    if (endMs !== undefined && at >= endMs) return false
    return true
  })
}

export function dateKeyInIst(value: Date | string) {
  const ms = typeof value === "string" ? new Date(value).getTime() : value.getTime()
  const { year, month, day } = istParts(ms)
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}
