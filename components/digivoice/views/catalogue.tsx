"use client"
import {Batches} from "../retail"

import {lowStock, available} from "@/lib/digivoice/transactions"
import * as React from "react"
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  X,
} from "lucide-react"

import { AddToCartButton } from "@/components/kokonutui/cart-button"
import {
  EmptyBlock,
  LabelChip,
  Panel,
  SectionHeader,
} from "@/components/digivoice/ui"
import {
  ActionButton,
  Field,
  inputClass,
  MiniBar,
  reportResult,
} from "@/components/digivoice/view-kit"
import {
  formatINR,
  formatQty,
  qtyLabel,
  unitPriceLabel,
  UNIT_META,
} from "@/lib/digivoice/billing"
import { isEditable, useDigiVoice } from "@/lib/digivoice/store"
import type { Product, Unit } from "@/lib/digivoice/types"
import { UNITS } from "@/lib/digivoice/types"
import { cn } from "@/lib/utils"

export default function CatalogueView() {
  const {
    state,
    activeOrder,
    addItem,
    setItemQuantity,
    removeItem,
    toggleProduct,
    createOrder,
    notify,
    setView,
  } = useDigiVoice()
  const [query, setQuery] = React.useState("")
  const [category, setCategory] = React.useState("all")
  const [showAdd, setShowAdd] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)

  const categories = React.useMemo(
    () =>
      [...new Set(state.products.map((product) => product.category))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [state.products]
  )

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    return state.products.filter((product) => {
      if (category !== "all" && product.category !== category) return false
      if (!needle) return true
      return (
        product.name.toLowerCase().includes(needle) ||
        product.category.toLowerCase().includes(needle) ||
        product.hsn.includes(needle) ||
        product.aliases.some((alias) => alias.toLowerCase().includes(needle))
      )
    })
  }, [state.products, query, category])

  const editing = state.products.find((product) => product.id === editingId)
  const cartEditable = Boolean(activeOrder && isEditable(activeOrder))
  const activeCount = state.products.filter((product) => product.active).length
  const lowProducts = state.products.filter(
    (product) => lowStock(product)
  ).length
  const pending = state.products.filter((product) => product.pendingVerification)
    .length

  const quantityFor = (product: Product) => {
    if (!activeOrder) return 0
    return (
      activeOrder.items.find(
        (item) => item.productId === product.id && item.unit === product.unit
      )?.quantity ?? 0
    )
  }

  const changeQuantity = (product: Product, next: number) => {
    if (!activeOrder) {
      notify("Open a cart first, then add items from the shelf.", "info")
      return
    }
    if (!isEditable(activeOrder)) {
      notify("This cart is locked. Open a draft cart to add items.", "info")
      return
    }
    const item = activeOrder.items.find(
      (entry) => entry.productId === product.id && entry.unit === product.unit
    )
    if (next <= 0) {
      if (item) reportResult(notify, removeItem(activeOrder.id, item.id))
      return
    }
    if (item) {
      reportResult(notify, setItemQuantity(activeOrder.id, item.id, next))
    } else {
      reportResult(notify, addItem(product.id, next))
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ActionButton
              onClick={() => {
                setEditingId(null)
                setShowAdd((open) => !open)
              }}
              size="sm"
              tone={showAdd ? "secondary" : "primary"}
            >
              {showAdd ? <X className="size-3.5" /> : <PackagePlus className="size-3.5" />}
              {showAdd ? "Close form" : "Add product"}
            </ActionButton>
            <ActionButton onClick={() => setView("counter")} size="sm" tone="ghost">
              <ShoppingCart className="size-3.5" />
              Counter
            </ActionButton>
          </div>
        }
        description="What the voice parser can hear and what the counter can sell. Prices stay in integer paise."
        eyebrow="Catalogue"
        title="The shelf"
      />
      <Batches/>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ShelfStat
          hint={`${categories.length} categories`}
          icon={<Package className="size-4" />}
          label="Active SKUs"
          value={String(activeCount)}
        />
        <ShelfStat
          hint="At or below minimum"
          icon={<AlertTriangle className="size-4" />}
          label="Low stock"
          tone="warning"
          value={String(lowProducts)}
        />
        <ShelfStat
          hint="Added by voice, needs a check"
          icon={<Sparkles className="size-4" />}
          label="To verify"
          tone="saffron"
          value={String(pending)}
        />
        <ShelfStat
          hint={
            activeOrder
              ? `${activeOrder.customerName}'s cart · ${formatINR(activeOrder.totalPaise)}`
              : "No cart is open"
          }
          icon={<ShoppingCart className="size-4" />}
          label={activeOrder ? "Cart open" : "Cart closed"}
          tone={activeOrder ? "success" : "muted"}
          value={activeOrder ? String(activeOrder.items.length) : "—"}
        />
      </div>

      {!activeOrder ? (
        <Panel className="flex flex-col items-start justify-between gap-3 border-saffron/40 bg-saffron/[0.08] p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-saffron/20 text-[color:var(--clay)]">
              <ShoppingCart className="size-5" />
            </span>
            <div>
              <p className="font-medium text-sm">No cart is open</p>
              <p className="text-muted-foreground text-xs">
                Open a cart to use the add buttons. You can still edit the catalogue.
              </p>
            </div>
          </div>
          <ActionButton
            onClick={() => reportResult(notify, createOrder())}
            size="sm"
            tone="saffron"
          >
            <Plus className="size-3.5" />
            Open a new cart
          </ActionButton>
        </Panel>
      ) : !cartEditable ? (
        <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {activeOrder.customerName}&apos;s cart is {activeOrder.status.toLowerCase().replaceAll("_", " ")}.
          Items can no longer be changed there; open a draft cart to keep selling.
        </p>
      ) : null}

      {showAdd ? (
        <Panel className="p-4">
          <SectionHeader
            description="New items are searchable by voice after saving. Alias examples: doodh, दूध, milk."
            eyebrow="New product"
            title="Add to the shelf"
          />
          <ProductForm
            categories={categories}
            onDone={() => setShowAdd(false)}
          />
        </Panel>
      ) : null}

      {editing ? (
        <Panel className="border-primary/30 p-4">
          <SectionHeader
            action={
              <ActionButton onClick={() => setEditingId(null)} size="sm" tone="ghost">
                <X className="size-3.5" />
                Close
              </ActionButton>
            }
            description={
              editing.pendingVerification
                ? "This item came in from voice with a guessed category. Confirm the details to clear the flag."
                : "Changes apply immediately to new carts and voice commands."
            }
            eyebrow={editing.pendingVerification ? "Verify product" : "Edit product"}
            title={editing.name}
          />
          <ProductForm
            categories={categories}
            onDone={() => setEditingId(null)}
            product={editing}
          />
        </Panel>
      ) : null}

      <Panel className="p-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="Search the catalogue"
              className={cn(inputClass, "pl-9")}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search rice, doodh, HSN 1006…"
              value={query}
            />
          </div>
          <p className="shrink-0 text-[11px] text-muted-foreground">
            {filtered.length} of {state.products.length} products
          </p>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <CategoryChip
            active={category === "all"}
            label="All"
            onClick={() => setCategory("all")}
          />
          {categories.map((name) => (
            <CategoryChip
              active={category === name}
              key={name}
              label={name}
              onClick={() => setCategory(name)}
            />
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="mt-3">
            <EmptyBlock
              action={
                <ActionButton
                  onClick={() => {
                    setQuery("")
                    setCategory("all")
                  }}
                  size="sm"
                  tone="secondary"
                >
                  Clear filters
                </ActionButton>
              }
              description="Change the search or add this item to the shelf."
              icon={<Package className="size-5" />}
              title={`Nothing matches ${query ? `“${query}”` : "this filter"}`}
            />
          </div>
        ) : (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((product) => (
              <ProductCard
                cartEditable={cartEditable}
                hasCart={Boolean(activeOrder)}
                key={product.id}
                onEdit={() => {
                  setShowAdd(false)
                  setEditingId(product.id)
                }}
                onQuantityChange={(next) => changeQuantity(product, next)}
                onToggle={() => reportResult(notify, toggleProduct(product.id))}
                product={product}
                quantity={quantityFor(product)}
              />
            ))}
          </div>
        )}
      </Panel>

      <Panel className="bg-muted/25 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.16em]">
              Voice naming
            </p>
            <p className="mt-1 max-w-2xl text-muted-foreground text-xs leading-relaxed">
              Add English, Hindi or Hinglish aliases so commands like “do kilo chawal”
              and “ek packet doodh” resolve to the right product. Prices are always
              stored as integer paise.
            </p>
          </div>
          <LabelChip>{state.products.reduce((sum, p) => sum + p.aliases.length, 0)} aliases</LabelChip>
        </div>
      </Panel>
    </div>
  )
}

function ProductCard({
  product,
  quantity,
  hasCart,
  cartEditable,
  onQuantityChange,
  onEdit,
  onToggle,
}: {
  product: Product
  quantity: number
  hasCart: boolean
  cartEditable: boolean
  onQuantityChange: (quantity: number) => void
  onEdit: () => void
  onToggle: () => void
}) {
  const low = lowStock(product)
  const out = available(product) <= 0

  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl border border-border/65 bg-card/65 p-3 transition-colors hover:border-ring/35 hover:bg-card",
        !product.active && "opacity-60"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-[10px] text-muted-foreground uppercase tracking-[0.12em]">
            {product.category}
          </p>
          <p className="mt-0.5 truncate font-medium text-sm">{product.name}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground tabular">
            HSN {product.hsn} · {formatINR(product.pricePaise)} /{" "}
            {UNIT_META[product.unit].short}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {product.pendingVerification ? (
            <LabelChip className="border-saffron/50 bg-saffron/15 text-[color:var(--clay)]">
              Verify
            </LabelChip>
          ) : null}
          {!product.active ? (
            <LabelChip className="border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-400">
              Hidden
            </LabelChip>
          ) : null}
          {out ? (
            <LabelChip className="border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              Out
            </LabelChip>
          ) : low ? (
            <LabelChip className="border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Low
            </LabelChip>
          ) : null}
        </div>
      </div>

      <div className="mt-2 flex-1">
        <div className="flex items-baseline justify-between gap-2 rounded-xl bg-muted/45 px-2.5 py-1.5">
          <span className="text-[10px] text-muted-foreground">Shelf</span>
          <span className="font-semibold text-xs tabular">
            {formatQty(available(product))}{" "}
            <span className="font-normal text-[10px] text-muted-foreground">
              {UNIT_META[product.stockUnit].short}
            </span>
          </span>
        </div>
        <MiniBar className="mt-2" max={Math.max(20, product.stock)} value={available(product)} />
        <p className="mt-1 text-[10px] text-muted-foreground">
          {product.aliases.slice(0, 3).join(" · ") || "No aliases yet"}
        </p>
      </div>

      <div className="mt-2.5 flex items-center gap-1.5 border-border/60 border-t pt-2.5">
        <div
          className={cn(
            "min-w-0 flex-1",
            (!hasCart || !cartEditable) && "opacity-60"
          )}
        >
          <AddToCartButton
            className="w-full"
            max={Math.max(1, Math.min(30, Math.round(available(product)) || 1))}
            name={product.name}
            onQuantityChange={onQuantityChange}
            quantity={quantity}
          />
        </div>
        <button
          aria-label={`Edit ${product.name}`}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
          onClick={onEdit}
          type="button"
        >
          <Pencil className="size-3.5" />
        </button>
        <button
          aria-label={
            product.active ? `Hide ${product.name}` : `Show ${product.name}`
          }
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
          onClick={onToggle}
          type="button"
        >
          {product.active ? (
            <EyeOff className="size-3.5" />
          ) : (
            <Eye className="size-3.5" />
          )}
        </button>
      </div>
    </div>
  )
}

function CategoryChip({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "h-7 rounded-full border px-2.5 font-medium text-[11px] transition",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
      )}
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  )
}

function ShelfStat({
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
  tone?: "default" | "warning" | "saffron" | "success" | "muted"
}) {
  const tones = {
    default: "bg-primary/10 text-primary-text",
    warning: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
    saffron: "bg-saffron/20 text-[color:var(--clay)]",
    success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    muted: "bg-muted text-muted-foreground",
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

function ProductForm({
  product,
  categories,
  onDone,
}: {
  product?: Product
  categories: string[]
  onDone: () => void
}) {
  const { addProduct, updateProduct, notify } = useDigiVoice()
  const [name, setName] = React.useState(product?.name ?? "")
  const [category, setCategory] = React.useState(product?.category ?? "")
  const [price, setPrice] = React.useState(
    product ? String(product.pricePaise / 100) : ""
  )
  const [cost, setCost] = React.useState(
    product?.costPaise !== undefined ? String(product.costPaise / 100) : ""
  )
  const [unit, setUnit] = React.useState<Unit>(product?.unit ?? "kg")
  const [stock, setStock] = React.useState(product ? String(product.stock) : "")
  const [stockUnit, setStockUnit] = React.useState<Unit>(
    product?.stockUnit ?? "kg"
  )
  const [hsn, setHsn] = React.useState(product?.hsn === "—" ? "" : (product?.hsn ?? ""))
  const [aliases, setAliases] = React.useState(product?.aliases.join(", ") ?? "")

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        const priceValue = Number(price)
        const stockValue = Number(stock)
        const costValue = cost.trim() ? Number(cost) : undefined
        if (!name.trim()) {
          notify("Give the product a name.", "error")
          return
        }
        if (!Number.isFinite(priceValue) || priceValue < 0) {
          notify("Enter a valid price in rupees.", "error")
          return
        }
        if (!Number.isFinite(stockValue) || stockValue < 0) {
          notify("Stock cannot be negative.", "error")
          return
        }
        if (costValue !== undefined && (!Number.isFinite(costValue) || costValue < 0)) {
          notify("Enter a valid cost price, or leave it blank.", "error")
          return
        }
        const aliasList = aliases
          .split(",")
          .map((alias) => alias.trim())
          .filter(Boolean)
        const patch = {
          name: name.trim(),
          category: category.trim() || "Uncategorised",
          pricePaise: Math.round(priceValue * 100),
          costPaise: costValue === undefined ? undefined : Math.round(costValue * 100),
          unit,
          stock: Math.round(stockValue * 1000) / 1000,
          stockUnit,
          hsn: hsn.trim() || "—",
          aliases: aliasList,
        }
        if (product) {
          const result = updateProduct(product.id, {
            ...patch,
            pendingVerification: false,
          })
          reportResult(notify, result)
          if (result.ok) onDone()
          return
        }
        const result = addProduct({
          name: patch.name,
          category: patch.category,
          price: priceValue,
          cost: costValue,
          unit,
          stock: patch.stock,
          stockUnit,
          hsn: patch.hsn,
          aliases: aliasList,
        })
        reportResult(notify, result)
        if (result.ok) onDone()
      }}
    >
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Product name">
          <input
            className={inputClass}
            onChange={(event) => setName(event.target.value)}
            placeholder="Basmati Rice"
            value={name}
          />
        </Field>
        <Field label="Category">
          <input
            className={inputClass}
            list="digivoice-categories"
            onChange={(event) => setCategory(event.target.value)}
            placeholder="Staples"
            value={category}
          />
          <datalist id="digivoice-categories">
            {categories.map((entry) => (
              <option key={entry} value={entry} />
            ))}
          </datalist>
        </Field>
        <Field label="Price (₹)" hint="Per selling unit. Stored as paise.">
          <input
            className={inputClass}
            inputMode="decimal"
            min={0}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="95"
            step="0.01"
            type="number"
            value={price}
          />
        </Field>
        <Field label="Cost price (₹)" hint="Optional. Used for profit, not billing.">
          <input
            className={inputClass}
            inputMode="decimal"
            min={0}
            onChange={(event) => setCost(event.target.value)}
            placeholder="74"
            step="0.01"
            type="number"
            value={cost}
          />
        </Field>
        <Field label="Selling unit">
          <select
            className={inputClass}
            onChange={(event) => setUnit(event.target.value as Unit)}
            value={unit}
          >
            {UNITS.map((entry) => (
              <option key={entry} value={entry}>
                {UNIT_META[entry].label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Stock on shelf" hint={qtyLabel(Number(stock) || 0, stockUnit)}>
          <input
            className={inputClass}
            inputMode="decimal"
            min={0}
            onChange={(event) => setStock(event.target.value)}
            placeholder="48"
            step="0.001"
            type="number"
            value={stock}
          />
        </Field>
        <Field label="Stock unit">
          <select
            className={inputClass}
            onChange={(event) => setStockUnit(event.target.value as Unit)}
            value={stockUnit}
          >
            {UNITS.map((entry) => (
              <option key={entry} value={entry}>
                {UNIT_META[entry].short}
              </option>
            ))}
          </select>
        </Field>
        <Field label="HSN code">
          <input
            className={inputClass}
            onChange={(event) => setHsn(event.target.value)}
            placeholder="1006"
            value={hsn}
          />
        </Field>
        <Field label="Voice aliases" hint="Comma separated: chawal, चावल, rice">
          <input
            className={inputClass}
            onChange={(event) => setAliases(event.target.value)}
            placeholder="chawal, rice, basmati"
            value={aliases}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {product
            ? `Currently selling at ${unitPriceLabel(product.pricePaise, product.unit)}.`
            : "Name and price are required. Stock defaults to zero if left blank."}
        </p>
        <div className="flex gap-2">
          <ActionButton onClick={onDone} size="sm" tone="ghost" type="button">
            Cancel
          </ActionButton>
          <ActionButton size="sm" type="submit">
            <Check className="size-3.5" />
            {product ? "Save changes" : "Add product"}
          </ActionButton>
        </div>
      </div>
    </form>
  )
}
