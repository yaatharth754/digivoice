"use client"
import { VoiceApproval } from "./voice-approval"
import {PaymentFields,tendersFrom} from "./retail"

import { logout } from "@/app/login/actions"
import * as React from "react"
import { useTheme } from "next-themes"
import {
  BarChart3,
  Check,
  CircleAlert,
  FileText,
  Info,
  LayoutDashboard,
  ListOrdered,
  Mic,
  MoreHorizontal,
  Package,
  Settings,
  ShoppingCart,
  Sparkles,
  Users,
  X,
} from "lucide-react"

import FlowField from "@/components/kokonutui/flow-field"
import ProfileDropdown from "@/components/kokonutui/profile-dropdown"
import type { AccountTheme } from "@/components/kokonutui/profile-dropdown"
import SwitchButton from "@/components/kokonutui/switch-button"
import { CommandPalette } from "@/components/digivoice/command-palette"
import { DigiAiPanel } from "@/components/digivoice/digi-ai"
import { ShopMark } from "@/components/digivoice/ui"
import { ActionButton } from "@/components/digivoice/view-kit"
import DashboardView from "@/components/digivoice/views/dashboard"
import CounterView from "@/components/digivoice/views/counter"
import QueueView from "@/components/digivoice/views/queue"
import CatalogueView from "@/components/digivoice/views/catalogue"
import InvoicesView from "@/components/digivoice/views/invoices"
import CustomersView from "@/components/digivoice/views/customers"
import InsightsView from "@/components/digivoice/views/insights"
import SettingsView from "@/components/digivoice/views/settings"
import { useDigiVoice, type AppView } from "@/lib/digivoice/store"
import { cn } from "@/lib/utils"

const NAV: {
  id: AppView
  label: string
  short: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { id: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { id: "counter", label: "Counter", short: "Counter", icon: ShoppingCart },
  { id: "queue", label: "Order queue", short: "Queue", icon: ListOrdered },
  { id: "catalogue", label: "Catalogue", short: "Items", icon: Package },
  { id: "invoices", label: "Invoices", short: "Bills", icon: FileText },
  { id: "customers", label: "Customers", short: "People", icon: Users },
  { id: "insights", label: "Insights", short: "Insights", icon: BarChart3 },
  { id: "settings", label: "Settings", short: "Settings", icon: Settings },
]

const TITLES: Record<AppView, string> = {
  dashboard: "Dashboard",
  counter: "Counter",
  queue: "Order queue",
  catalogue: "Catalogue",
  invoices: "Invoices",
  customers: "Customer 360",
  insights: "Insights",
  settings: "Settings",
}

export function DigiVoiceApp({ authenticated = false }: { authenticated?: boolean }) {
  const {
    hydrated,
    state,
    view,
    setView,
    activeOrder,
    activeCarts,
    pendingCount,
    confirmation,
    confirmAction,
    clearConfirmation,
    notice,
    dismissNotice,
    shared,
    notify,
  } = useDigiVoice()
  const { theme, setTheme } = useTheme()
  async function approveAction() {
    let tenders
    const fields=document.getElementById("checkout-fields") as HTMLFormElement|null
    if(fields){
      if(!fields.reportValidity())return
      try{tenders=tendersFrom(new FormData(fields))}catch(e){notify((e as Error).message,"error");return}
    }
    const outcome = await confirmAction(true,tenders)
    if (outcome && !outcome.ok) {
      notify(outcome.reply, "error")
    }
  }

  const [voiceOpen, setVoiceOpen] = React.useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1280px)").matches
  )
  const [moreOpen, setMoreOpen] = React.useState(false)
  const voiceRef = React.useRef<HTMLElement>(null)
  const voiceScrollReady = React.useRef(false)

  const toggleDigiAi = React.useCallback(() => {
    setVoiceOpen((open) => !open)
  }, [])

  React.useEffect(() => {
    if (!voiceScrollReady.current) {
      voiceScrollReady.current = true
      return
    }
    if (voiceOpen && !window.matchMedia("(min-width: 1024px)").matches) {
      voiceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [voiceOpen])

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setVoiceOpen(false)
        setMoreOpen(false)
        if (confirmation) clearConfirmation()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [clearConfirmation, confirmation])

  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" })
  }, [view])

  React.useEffect(() => {
    if (!moreOpen && !confirmation) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]')
    const dialog = dialogs[dialogs.length - 1]
    const focusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]') ?? []).filter(el => el.getClientRects().length)
    const controls = focusable()
    if (!dialog?.contains(document.activeElement)) controls[0]?.focus()
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return
      const items = focusable()
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus() }
      if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus() }
    }
    document.addEventListener("keydown", trap)
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", trap); opener?.focus({ preventScroll: true }) }
  }, [moreOpen, confirmation])

  if (!hydrated) {
    return <BootSplash />
  }

  const urgent = activeCarts.filter((order) => order.priority === "URGENT").length

  return (
    <div className="relative min-h-svh overflow-x-clip">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[80] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        href="#app-main"
      >
        Skip to main content
      </a>

      <div aria-hidden="true" className="app-canvas fixed inset-0" />
      <FlowField
        className="fixed inset-0 text-[color:var(--leaf)] opacity-[0.16] dark:opacity-[0.22]"
        density={0.7}
        interactive
        speed={0.55}
      />

      <div className="relative z-10 flex min-h-svh">
        <aside className="no-print sticky top-0 hidden h-svh w-[248px] overflow-y-auto shrink-0 flex-col border-border/60 border-r bg-card/35 px-4 py-4 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-2.5">
            <ShopMark />
            <div className="min-w-0">
              <p className="truncate font-display text-[17px] leading-tight">
                DigiVoice
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {state.shop.name}
              </p>
            </div>
          </div>

          <nav aria-label="Main" className="mt-6 flex flex-1 flex-col gap-1">
            {NAV.map((item) => {
              const active = view === item.id
              const badge =
                item.id === "queue"
                  ? pendingCount
                  : item.id === "counter"
                    ? activeCarts.length
                    : undefined
              return (
                <button
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex h-10 items-center gap-2.5 rounded-xl px-3 text-left font-medium text-sm transition",
                    active
                      ? "bg-primary text-primary-foreground shadow-[0_12px_22px_-18px_rgba(0,0,80,0.9)]"
                      : "text-muted-foreground hover:bg-card/80 hover:text-foreground"
                  )}
                  key={item.id}
                  onClick={() => setView(item.id)}
                  type="button"
                >
                  <item.icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                  {badge ? (
                    <span
                      className={cn(
                        "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-semibold text-[10px] tabular",
                        active
                          ? "bg-primary-foreground/15 text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {badge}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </nav>

          <div className="mt-4 rounded-[22px] border border-border/70 bg-card/55 p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
                <Sparkles className="size-3.5 text-saffron" />
                Live counter
              </span>
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/50" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
            </div>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Active carts</dt>
                <dd className="font-semibold tabular">{activeCarts.length}/{state.shop.maxActiveCarts ?? 5}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Urgent</dt>
                <dd className="font-semibold text-red-600 tabular dark:text-red-300">
                  {urgent}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Voice logs</dt>
                <dd className="font-semibold tabular">{state.voiceLogs.length}</dd>
              </div>
            </dl>
            <button
              aria-expanded={voiceOpen}
              aria-label="Speak to Digi"
              aria-pressed={voiceOpen}
              className={cn(
                "mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-full font-semibold text-xs transition",
                voiceOpen
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-primary/10 text-primary-text hover:bg-primary/15"
              )}
              onClick={toggleDigiAi}
              type="button"
            >
              <Mic className="size-3.5" />
              Speak to Digi
            </button>
          </div>

          <p className="mt-3 px-1 text-[10px] text-muted-foreground/80">
            {shared ? "Private shop workspace · shared database" : "Demo data stays in this browser. Reset from Settings."}
          </p>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 border-border/60 border-b bg-background/70 px-3 py-2.5 backdrop-blur-xl sm:px-4 lg:px-6">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 lg:hidden">
                <ShopMark className="size-9" />
                <div className="min-w-0">
                  <p className="truncate font-display text-[15px] leading-tight">
                    DigiVoice
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {TITLES[view]}
                  </p>
                </div>
              </div>

              <div className="hidden min-w-0 flex-1 md:flex">
                <CommandPalette className="max-w-lg" />
              </div>

              <div className="ml-auto flex items-center gap-1.5">
                <button
                  aria-expanded={voiceOpen}
                  aria-label="Toggle Digi"
                  className="flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground xl:hidden"
                  onClick={toggleDigiAi}
                  type="button"
                >
                  <Mic className="size-4" />
                </button>
                <SwitchButton
                  className="hidden sm:inline-flex"
                  onThemeChange={(next) => setTheme(next)}
                  reveal={false}
                  showLabel={false}
                  size="default"
                  theme={theme === "dark" ? "dark" : "light"}
                />
                <ProfileDropdown
                  accounts={[
                    {
                      id: "owner",
                      name: state.shop.ownerName,
                      email: state.shop.email,
                      plan: "Owner",
                    },
                  ]}
                  defaultAccountId="owner"
                  items={[
                    {
                      label: "Settings",
                      value: "⌘,",
                      onSelect: () => setView("settings"),
                    },
                    {
                      label: "Catalogue",
                      onSelect: () => setView("catalogue"),
                    },
                    ...(authenticated ? [{
                      label: "Sign out",
                      onSelect: async () => {
                        try { const result = await logout(); if (result) notify(result, "error"); else window.location.replace("/login") }
                        catch { notify("Sign-out failed. Please retry.", "error") }
                      },
                    }] : []),
                  ]}
                  onThemeChange={(next) => setTheme(next)}
                  status="online"
                  theme={(theme ?? "system") as AccountTheme}
                />
              </div>
            </div>

            <div className="mt-2 md:hidden">
              <CommandPalette />
            </div>

            <div className="mt-2 hidden items-center justify-between gap-3 md:flex">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Counter online
                <span className="mx-1 text-border">/</span>
                <span className="tabular">
                  {activeCarts.length} active · {pendingCount} in queue
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Press ctrl + k to Search and D to switch theme
              </span>
            </div>
          </header>

          <main
            className="no-print mx-auto w-full max-w-[1460px] flex-1 px-3 pt-4 pb-28 sm:px-4 lg:px-6 lg:pb-10"
            id="app-main"
          >
            <div className={cn("flex flex-col gap-4", voiceOpen && "lg:flex-row lg:items-start")}>
              <div className="min-w-0 flex-1">
                <div className="mb-4 hidden items-end justify-between gap-3 lg:flex">
                  <div>
                    <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.22em]">
                      {state.shop.name}
                    </p>
                    <h1 className="font-display text-[26px] leading-tight tracking-tight">
                      {TITLES[view]}
                    </h1>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-2.5">
                      <Sparkles className="size-3 text-saffron" />
                      Voice-first retail
                    </span>
                    {activeOrder ? (
                      <span className="inline-flex h-7 items-center rounded-full border border-border/70 bg-card/60 px-2.5 tabular">
                        Open cart · {activeOrder.customerName}
                      </span>
                    ) : null}
                  </div>
                </div>

                {view === "dashboard" ? <DashboardView /> : null}
                {view === "counter" ? <CounterView /> : null}
                {view === "queue" ? <QueueView /> : null}
                {view === "catalogue" ? <CatalogueView /> : null}
                {view === "invoices" ? <InvoicesView /> : null}
                {view === "customers" ? <CustomersView /> : null}
                {view === "insights" ? <InsightsView /> : null}
                {view === "settings" ? <SettingsView /> : null}
              </div>

              {voiceOpen ? (
                <section
                  aria-label="Digi"
                  className="panel order-first h-[calc(100dvh-16rem)] min-h-[19rem] w-full shrink-0 scroll-mt-28 overflow-hidden p-4 lg:sticky lg:top-28 lg:order-last lg:h-[calc(100dvh-8rem)] lg:w-[340px] xl:w-[380px]"
                  ref={voiceRef}
                >
                  <DigiAiPanel onClose={() => setVoiceOpen(false)} />
                </section>
              ) : null}
            </div>
          </main>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="no-print fixed inset-x-3 bottom-3 z-40 flex h-14 items-center justify-around rounded-full border border-border/70 bg-card/90 px-1.5 shadow-[0_22px_60px_-30px_rgba(0,0,80,0.7)] backdrop-blur-xl lg:hidden"
      >
        {NAV.slice(0, 4).map((item) => {
          const active = view === item.id
          return (
            <button
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition",
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              )}
              key={item.id}
              onClick={() => setView(item.id)}
              type="button"
            >
              <item.icon className="size-4" />
              {item.short}
            </button>
          )
        })}
        <button
          aria-expanded={moreOpen}
          className={cn(
            "flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition",
            moreOpen ? "bg-primary text-primary-foreground" : "text-muted-foreground"
          )}
          onClick={() => setMoreOpen((open) => !open)}
          type="button"
        >
          <MoreHorizontal className="size-4" />
          More
        </button>
      </nav>

      <button
        aria-expanded={voiceOpen}
        aria-label="Toggle Digi"
        className="no-print fixed right-4 bottom-20 z-40 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_18px_40px_-18px_rgba(0,0,80,0.9)] lg:hidden"
        onClick={toggleDigiAi}
        type="button"
      >
        <Mic className="size-5" />
      </button>

      {moreOpen ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close menu"
            className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]"
            onClick={() => setMoreOpen(false)}
            type="button"
          />
          <div
            aria-label="All sections"
            aria-modal="true"
            className="panel absolute inset-x-3 bottom-20 max-h-[60dvh] overscroll-contain overflow-y-auto p-3"
            role="dialog"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="font-display text-lg">All sections</p>
              <button
                aria-label="Close"
                className="flex size-8 items-center justify-center rounded-full border border-border bg-card"
                onClick={() => setMoreOpen(false)}
                type="button"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {NAV.map((item) => (
                <button
                  className={cn(
                    "flex h-12 items-center gap-2 rounded-xl px-3 text-left font-medium text-sm transition",
                    view === item.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-card/60 hover:bg-card"
                  )}
                  key={item.id}
                  onClick={() => {
                    setView(item.id)
                    setMoreOpen(false)
                  }}
                  type="button"
                >
                  <item.icon className="size-4" />
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {confirmation ? (
        <div className="no-print fixed inset-0 z-[60] grid place-items-center p-4">
          <button
            aria-label="Dismiss confirmation"
            className="absolute inset-0 bg-ink/35 backdrop-blur-sm"
            onClick={() => confirmAction(false)}
            type="button"
          />
          <div
            aria-describedby="confirm-description"
            aria-labelledby="confirm-title"
            aria-modal="true"
            className="panel relative max-h-[90dvh] w-full max-w-md overflow-y-auto p-5"
            role="dialog"
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                  confirmation.destructive
                    ? "bg-red-500/10 text-red-600 dark:text-red-300"
                    : "bg-saffron/20 text-[color:var(--clay)]"
                )}
              >
                {confirmation.destructive ? (
                  <CircleAlert className="size-5" />
                ) : (
                  <Info className="size-5" />
                )}
              </span>
              <div className="min-w-0">
                <h2
                  className="font-display text-xl leading-tight tracking-tight"
                  id="confirm-title"
                >
                  {confirmation.title}
                </h2>
                <p
                  className="mt-1.5 text-muted-foreground text-sm leading-relaxed"
                  id="confirm-description"
                >
                  {confirmation.description}
                </p>
              </div>
            </div>
            {confirmation.action==="GENERATE_INVOICE" && <form id="checkout-fields" key={confirmation.id}>
              <PaymentFields due={state.orders.find(o=>o.id===confirmation.orderId)?.totalPaise??0} initial={confirmation.tenders}/>
            </form>}
            <VoiceApproval key={confirmation.id} decide={approved => {
              if (approved) void approveAction()
              else void confirmAction(false)
            }}/>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <ActionButton
                autoFocus
                onClick={() => confirmAction(false)}
                tone="secondary"
              >
                Not now
              </ActionButton>
              <ActionButton
                onClick={() => void approveAction()}
                tone={confirmation.destructive ? "danger" : "primary"}
              >
                <Check className="size-4" />
                {confirmation.action === "FINALIZE_ORDER" ? "Mark ready" : confirmation.action === "GENERATE_INVOICE"
                  ? "Generate invoice"
                  : confirmation.action === "SEND_INVOICE"
                    ? "Open Gmail"
                    : confirmation.action === "APPLY_DISCOUNT"
                      ? "Apply discount"
                      : "Cancel order"}
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div
          aria-live="polite"
          className={cn(
            "no-print fixed inset-x-3 bottom-20 z-[70] flex items-start gap-2.5 rounded-2xl border p-3 shadow-[0_22px_60px_-30px_rgba(0,0,80,0.8)] sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-sm",
            notice.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950 dark:text-emerald-50"
              : notice.tone === "error"
                ? "border-red-200 bg-red-50 text-red-950 dark:border-red-500/30 dark:bg-red-950 dark:text-red-50"
                : "border-border bg-card text-card-foreground"
          )}
          role="status"
        >
          <span
            className={cn(
              "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
              notice.tone === "success"
                ? "bg-emerald-600 text-white"
                : notice.tone === "error"
                  ? "bg-red-600 text-white"
                  : "bg-primary text-primary-foreground"
            )}
          >
            {notice.tone === "error" ? (
              <CircleAlert className="size-3" />
            ) : (
              <Check className="size-3" />
            )}
          </span>
          <p className="min-w-0 flex-1 text-[13px] leading-relaxed">{notice.message}</p>
          <button
            aria-label="Dismiss notice"
            className="flex size-6 shrink-0 items-center justify-center rounded-full opacity-60 transition hover:bg-black/5 hover:opacity-100"
            onClick={dismissNotice}
            type="button"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  )
}

function BootSplash() {
  return (
    <div className="app-canvas grid min-h-svh place-items-center px-4">
      <div className="panel w-full max-w-sm p-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <span className="font-display text-xl">द</span>
        </div>
        <p className="mt-4 font-display text-2xl tracking-tight">DigiVoice</p>
        <p className="mt-1 text-muted-foreground text-sm">
          Opening the kirana counter…
        </p>
        <div className="mt-5 space-y-2" aria-hidden="true">
          <div className="h-2 animate-pulse rounded-full bg-muted" />
          <div className="mx-auto h-2 w-2/3 animate-pulse rounded-full bg-muted" />
        </div>
      </div>
    </div>
  )
}
