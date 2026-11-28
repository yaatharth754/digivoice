"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import {
  BadgeIndianRupee,
  Check,
  Database,
  Languages,
  Moon,
  Palette,
  RotateCcw,
  Save,
  ShieldAlert,
  Store,
  Sun,
} from "lucide-react"

import AvatarPicker, {
  avatarSeed,
  type AvatarValue,
} from "@/components/kokonutui/avatar-picker"
import HoldButton from "@/components/kokonutui/hold-button"
import SaveStatus from "@/components/kokonutui/save-status"
import SwitchButton from "@/components/kokonutui/switch-button"
import {
  LabelChip,
  Panel,
  SectionHeader,
} from "@/components/digivoice/ui"
import {
  ActionButton,
  Field,
  inputClass,
  reportResult,
} from "@/components/digivoice/view-kit"
import { buildInvoiceNumber, formatINR } from "@/lib/digivoice/billing"
import { useDigiVoice } from "@/lib/digivoice/store"
import { cn } from "@/lib/utils"

function parseAvatar(seed: string, fallbackName: string, fallbackVariant: number): AvatarValue {
  const [name, variant] = seed.split(":")
  return {
    displayName: name?.trim() || fallbackName,
    variant: Number.isFinite(Number(variant)) ? Number(variant) : fallbackVariant,
  }
}

export default function SettingsView() {
  const { state, shared, smtp, updateShop, resetDemo, notify, todayRevenue } = useDigiVoice()
  const { theme, setTheme } = useTheme()
  const shop = state.shop

  const [name, setName] = React.useState(shop.name)
  const [ownerName, setOwnerName] = React.useState(shop.ownerName)
  const [phone, setPhone] = React.useState(shop.phone)
  const [email, setEmail] = React.useState(shop.email)
  const [address, setAddress] = React.useState(shop.address)
  const [gstin, setGstin] = React.useState(shop.gstin)
  const [cartLimit, setCartLimit] = React.useState(String(shop.maxActiveCarts ?? 5))
  const [taxPercent, setTaxPercent] = React.useState(String(shop.taxPercent))
  const [taxLabel, setTaxLabel] = React.useState(shop.taxLabel)
  const [invoicePrefix, setInvoicePrefix] = React.useState(shop.invoicePrefix)
  const [upiId, setUpiId] = React.useState(shop.upiId)
  const [avatar, setAvatar] = React.useState<AvatarValue>(() =>
    parseAvatar(shop.avatarSeed, shop.ownerName, shop.avatarVariant)
  )

  const preview = buildInvoiceNumber(
    (invoicePrefix || "INV").toUpperCase(),
    state.invoices
  )

  return (
    <div className="space-y-4">
      <SectionHeader
        description="Manage the shop details and billing defaults used for new invoices."
        eyebrow="Settings"
        title="Shop setup"
      />

      <div className="grid gap-4 xl:grid-cols-[1.4fr_0.9fr]">
        <Panel className="p-4">
          <SectionHeader
            action={<LabelChip>{shared ? "Shared shop" : "Browser storage"}</LabelChip>}
            description="These details appear on invoices, emails and printed receipts."
            eyebrow="Identity"
            title="Shop details"
          />

          <form
            className="mt-3 space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim()) {
                notify("The shop needs a name.", "error")
                return
              }
              const taxValue = Number(taxPercent)
              if (!Number.isFinite(taxValue) || taxValue < 0 || taxValue > 100) {
                notify("Tax must be between 0 and 100.", "error")
                return
              }
              const prefix = invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
              if (!prefix) {
                notify("Give the invoice prefix at least one letter or digit.", "error")
                return
              }
              reportResult(
                notify,
                updateShop({
                  maxActiveCarts: Number(cartLimit),
                  name: name.trim(),
                  ownerName: ownerName.trim() || shop.ownerName,
                  phone: phone.trim(),
                  email: email.trim(),
                  address: address.trim(),
                  gstin: gstin.trim().toUpperCase(),
                  taxPercent: taxValue,
                  taxLabel: taxLabel.trim() || `GST ${taxValue}%`,
                  invoicePrefix: prefix.slice(0, 8),
                  upiId: upiId.trim(),
                })
              )
            }}
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="Shop name">
                <input
                  className={inputClass}
                  onChange={(event) => setName(event.target.value)}
                  value={name}
                />
              </Field>
              <Field label="Owner name">
                <input
                  className={inputClass}
                  onChange={(event) => setOwnerName(event.target.value)}
                  value={ownerName}
                />
              </Field>
              <Field label="Phone">
                <input
                  className={inputClass}
                  onChange={(event) => setPhone(event.target.value)}
                  value={phone}
                />
              </Field>
              <Field label="Email">
                <input
                  className={inputClass}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  value={email}
                />
              </Field>
            </div>

            <Field label="Address">
              <textarea
                className="min-h-16 w-full resize-y rounded-xl border border-border bg-background/80 px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/20"
                onChange={(event) => setAddress(event.target.value)}
                value={address}
              />
            </Field>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="GSTIN">
                <input
                  className={cn(inputClass, "tabular")}
                  onChange={(event) => setGstin(event.target.value)}
                  value={gstin}
                />
              </Field>
              <Field label="UPI ID">
                <input
                  className={inputClass}
                  onChange={(event) => setUpiId(event.target.value)}
                  value={upiId}
                />
              </Field>
              <Field label="Tax percent" hint="Applied to every new line item.">
                <input
                  className={inputClass}
                  max={100}
                  min={0}
                  onChange={(event) => setTaxPercent(event.target.value)}
                  step="0.01"
                  type="number"
                  value={taxPercent}
                />
              </Field>
              <Field label="Tax label" hint="Shown on invoices and receipts.">
                <input
                  className={inputClass}
                  onChange={(event) => setTaxLabel(event.target.value)}
                  value={taxLabel}
                />
              </Field>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field
                label="Invoice prefix"
                hint={`Next bill looks like ${preview}.`}
              >
                <input
                  className={cn(inputClass, "uppercase tabular")}
                  maxLength={8}
                  onChange={(event) => setInvoicePrefix(event.target.value)}
                  value={invoicePrefix}
                />
              </Field>
              <div className="flex items-end">
                <div className="w-full rounded-xl border border-border/60 bg-muted/35 px-3 py-2">
                  <p className="font-semibold text-[9px] text-muted-foreground uppercase tracking-[0.14em]">
                    Today so far
                  </p>
                  <p className="font-display text-lg leading-tight tabular">
                    {formatINR(todayRevenue)}
                  </p>
                </div>
              </div>
            </div>

            <label className="block text-xs">Maximum active carts
              <input type="number" min={1} max={100} required className={inputClass} value={cartLimit} onChange={e => setCartLimit(e.target.value)} />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 border-border/60 border-t pt-3">
              <p className="text-[11px] text-muted-foreground">
                Existing invoices keep their original shop details.
              </p>
              <ActionButton type="submit">
                <Save className="size-4" />
                Save shop details
              </ActionButton>
            </div>

          </form>
        </Panel>

        <div className="space-y-4">
          <Panel className="overflow-hidden p-4">
            <SectionHeader
              description="Used on the profile menu and as the shop's face."
              eyebrow="Avatar"
              title="Owner identity"
            />
            <div className="mt-2">
              <AvatarPicker
                description="Spin the coin to pick a face, or edit the name."
                onChange={(value) => setAvatar(value)}
                onComplete={(value) => {
                  const seed = avatarSeed(value.displayName, value.variant)
                  reportResult(
                    notify,
                    updateShop({
                      avatarSeed: seed,
                      avatarVariant: value.variant,
                    })
                  )
                }}
                submitLabel="Use this face"
                title="Pick an avatar"
                value={avatar}
              />
            </div>
          </Panel>

          <Panel className="p-4">
            <SectionHeader
              description="The shop's standing note. Saves automatically after you pause."
              eyebrow="Notes"
              title="Counter memo"
            />
            <div className="mt-3">
              <SaveStatus
                defaultText={shop.notes}
                idleMs={800}
                onSave={async (text) => {
                  updateShop({ notes: text })
                }}
                title="Shop notes"
              />
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel className="p-4">
          <SectionHeader
            description="Switch the full interface, including charts and receipts."
            eyebrow="Appearance"
            title="Theme"
          />
          <div className="mt-3 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary-text">
              {theme === "dark" ? (
                <Moon className="size-5" />
              ) : (
                <Sun className="size-5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-sm">
                {theme === "dark" ? "Dark counter" : "Warm daylight"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Saved by the theme provider.
              </p>
            </div>
            <SwitchButton
              onThemeChange={(next) => setTheme(next)}
              size="lg"
              theme={theme === "dark" ? "dark" : "light"}
            />
          </div>
        </Panel>

        <Panel className="p-4">
          <SectionHeader
            description="The parser handles these without a network call."
            eyebrow="Language"
            title="Voice input"
          />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {["English", "हिंदी", "Hinglish"].map((language) => (
              <span
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card/70 px-3 font-medium text-xs"
                key={language}
              >
                <Languages className="size-3.5 text-saffron" />
                {language}
              </span>
            ))}
          </div>
          <p className="mt-2 text-muted-foreground text-[11px] leading-relaxed">
            Examples: “add 2 kg basmati rice”, “do kilo chawal”, “aaj kitna
            becha?”, “mark Imran urgent”.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <LabelChip>Rule-based</LabelChip>
            <LabelChip>On-device</LabelChip>
            <LabelChip>Paise-exact</LabelChip>
          </div>
        </Panel>

        {!shared && <Panel className="border-red-200/70 bg-red-50/35 p-4 dark:border-red-500/25 dark:bg-red-500/[0.06]">
          <SectionHeader
            description="Restores the seeded shop, carts, invoices and history."
            eyebrow="Danger zone"
            title="Reset the demo"
          />
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200/80 bg-card/70 px-2.5 py-2 dark:border-red-500/25">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-red-600 dark:text-red-300" />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              This clears every local change, including new products, carts and email
              events. Hold the button to confirm.
            </p>
          </div>
          <div className="mt-3">
            <HoldButton
              holdDuration={1400}
              holdingLabel="Keep holding to reset…"
              onHoldComplete={() => resetDemo()}
              resetAfter={0}
              variant="red"
            >
              <RotateCcw className="size-4" />
              Hold to reset demo
            </HoldButton>
          </div>
        </Panel>}
      </div>

      <Panel className="bg-muted/25 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary-text">
              <Database className="size-5" />
            </span>
            <div>
              <p className="font-medium text-sm">{shared ? "Shared shop storage" : "Local demo store"}</p>
              <p className="mt-0.5 max-w-xl text-muted-foreground text-xs leading-relaxed">
                {shared ? "Shop records save to the owner’s database." : "Shop records save in this browser."} {smtp ? "Invoice emails use the configured SMTP mailbox." : "Download an email draft with the invoice PDF and send it from your mail app."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <LabelChip>
              <Store className="mr-1 size-3" />
              {state.products.length} products
            </LabelChip>
            <LabelChip>
              <BadgeIndianRupee className="mr-1 size-3" />
              {state.invoices.length} invoices
            </LabelChip>
            <LabelChip>
              <Palette className="mr-1 size-3" />
              {state.orders.length} orders
            </LabelChip>
          </div>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Check className="size-3 text-emerald-600 dark:text-emerald-300" />
          Demo data is reproducible: the reset recreates a known seed.
        </p>
      </Panel>
    </div>
  )
}
