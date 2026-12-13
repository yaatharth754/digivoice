"use client"

import * as React from "react"
import {
  BarChart3,
  FileText,
  LayoutDashboard,
  ListOrdered,
  Package,
  Settings,
  ShoppingCart,
  Sparkles,
  Users,
} from "lucide-react"

import ActionSearchBar, {
  type CommandItem,
} from "@/components/kokonutui/action-search-bar"
import { useDigiVoice, type AppView } from "@/lib/digivoice/store"
import { formatINR } from "@/lib/digivoice/billing"

const navigation: { id: AppView; label: string; icon: React.ReactNode }[] = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="size-4" /> },
  { id: "counter", label: "Counter", icon: <ShoppingCart className="size-4" /> },
  { id: "queue", label: "Order queue", icon: <ListOrdered className="size-4" /> },
  { id: "catalogue", label: "Catalogue", icon: <Package className="size-4" /> },
  { id: "invoices", label: "Invoices", icon: <FileText className="size-4" /> },
  { id: "customers", label: "Customer 360", icon: <Users className="size-4" /> },
  { id: "insights", label: "Insights", icon: <BarChart3 className="size-4" /> },
  { id: "settings", label: "Settings", icon: <Settings className="size-4" /> },
]

const voiceCommands = [
  "add 2 kg basmati rice",
  "do kilo chawal add karo",
  "add 500 g paneer",
  "aaj kitna becha?",
  "show pending orders",
  "top products this week",
  "generate invoice",
  "send invoice by email",
  "hold this order",
  "mark ready",
]

export function CommandPalette({ className }: { className?: string }) {
  const {
    state,
    activeCarts,
    setView,
    switchOrder,
    runCommand,
    createOrder,
    notify,
  } = useDigiVoice()

  const items = React.useMemo<CommandItem[]>(() => {
    return [
      {
        id: "go-to",
        label: "Go to",
        group: "Navigate",
        icon: <Sparkles className="size-4" />,
        children: navigation.map((item) => ({
          id: `nav:${item.id}`,
          label: item.label,
          icon: item.icon,
          keywords: ["page", "open", item.id],
        })),
      },
      {
        id: "open-cart",
        label: "Open a cart",
        group: "Carts",
        icon: <ShoppingCart className="size-4" />,
        children: activeCarts.map((order) => ({
          id: `order:${order.id}`,
          label: `${order.customerName} — ${formatINR(order.totalPaise)}`,
          icon: <ShoppingCart className="size-4" />,
          keywords: [order.code, "cart", "order", order.customerName],
        })),
      },
      {
        id: "voice-commands",
        label: "Run a command",
        group: "Actions",
        icon: <Sparkles className="size-4" />,
        children: voiceCommands.map((command) => ({
          id: `cmd:${encodeURIComponent(command)}`,
          label: command,
          keywords: ["voice", "say", "command"],
        })),
      },
      {
        id: "new-order",
        label: "New order / cart",
        group: "Actions",
        icon: <ShoppingCart className="size-4" />,
        shortcut: ["N"],
        keywords: ["create", "customer", "cart", "order"],
      },
      {
        id: "cmd:generate%20invoice",
        label: "Generate invoice",
        group: "Actions",
        icon: <FileText className="size-4" />,
        keywords: ["bill", "gst", "invoice"],
      },
      {
        id: "nav:invoices",
        label: "Review recent invoices",
        group: "Lists",
        icon: <FileText className="size-4" />,
        keywords: ["email", "sent", "records"],
      },
      {
        id: "nav:queue",
        label: "See the priority queue",
        group: "Lists",
        icon: <ListOrdered className="size-4" />,
        keywords: ["urgent", "pending", "tasks"],
      },
      ...state.products.slice(0, 4).map<CommandItem>((product) => ({
        id: `cmd:${encodeURIComponent(`add 1 ${product.unit} ${product.name}`)}`,
        label: `Add 1 ${product.unit} ${product.name}`,
        group: "Quick add",
        icon: <Package className="size-4" />,
        keywords: [product.category, ...product.aliases],
      })),
    ]
  }, [activeCarts, state.products])

  const handleSelect = React.useCallback(
    (item: CommandItem) => {
      if (item.id.startsWith("nav:")) {
        setView(item.id.slice(4) as AppView)
        return
      }
      if (item.id.startsWith("order:")) {
        switchOrder(item.id.slice(6))
        return
      }
      if (item.id.startsWith("cmd:")) {
        runCommand(decodeURIComponent(item.id.slice(4)))
        return
      }
      if (item.id === "new-order") {
        const result = createOrder()
        notify(result.message, result.ok ? "success" : "error")
      }
    },
    [createOrder, notify, runCommand, setView, switchOrder]
  )

  return (
    <ActionSearchBar
      className={className}
      defaultRecent={["nav:counter", "nav:invoices", "cmd:generate%20invoice"]}
      items={items}
      label="Search DigiVoice"
      onSelect={handleSelect}
      placeholder="Search pages, carts or say a command…"
      shortcut
    />
  )
}
