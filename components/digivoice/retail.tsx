"use client"
import { QRCodeSVG } from "qrcode.react"
import { dateKeyInIst } from "@/lib/digi-ai/periods"
import * as React from "react"
import { useDigiVoice, nextOrderCode } from "@/lib/digivoice/store"
import {
  formatINR,
  formatQty,
  qtyLabel,
  invoiceDues,
  netInvoice,
  customerKey,
  computeBill,
  normalizeCustomerPhone,
  dateTime,
} from "@/lib/digivoice/billing"
import {
  today,
  available,
  batchChange,
  collect,
  returnLines,
  loose,
  type Tender,
} from "@/lib/digivoice/transactions"
import { intelligence } from "@/lib/digivoice/intelligence"
import { messageOrder } from "@/lib/digivoice/message-order"
import {
  PAYMENT_METHODS,
  type Invoice,
  type PaymentMethod,
  type Order,
} from "@/lib/digivoice/types"
import { transcribeOnline } from "@/lib/digi-ai/client"
import { ActionButton, inputClass } from "./view-kit"

function Drawer({
  title,
  children,
  open,
}: {
  title: string
  children: React.ReactNode
  open?: boolean
}) {
  return (
    <details className="panel min-w-0 p-4 text-sm" open={open}>
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  )
}
const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
function Field({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block min-w-0 text-xs">
      {label}
      <input {...props} className={inputClass} />
    </label>
  )
}
function value(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim()
}
export function tendersFrom(form: FormData) {
  return PAYMENT_METHODS.flatMap((method) => {
    const amount = value(form, method)
    if (!amount || Number(amount) === 0) return []
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount))
      throw Error("Enter a positive amount with up to two decimal places.")
    return [
      {
        method,
        amountPaise: Math.round(Number(amount) * 100),
        reference: method === "upi" ? value(form, "reference") : undefined,
      },
    ]
  })
}
export function PaymentFields({
  due,
  initial = [],
}: {
  due: number
  initial?: Tender[]
}) {
  const { state } = useDigiVoice()
  const [upi, setUpi] = React.useState(
    initial.find((t) => t.method === "upi")?.amountPaise ?? 0
  )
  const [paid, setPaid] = React.useState(
    initial.reduce((s, t) => s + t.amountPaise, 0)
  )
  return (
    <fieldset
      className="mt-3 space-y-2"
      onChange={(e) => {
        try {
          const tenders = tendersFrom(new FormData(e.currentTarget.form!))
          setUpi(tenders.find((t) => t.method === "upi")?.amountPaise ?? 0)
          setPaid(tenders.reduce((s, t) => s + t.amountPaise, 0))
        } catch {
          setPaid(NaN)
          setUpi(0)
        }
      }}
    >
      <legend className="text-xs font-semibold">
        Amount received · leave unpaid amounts on credit
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {PAYMENT_METHODS.map((m) => {
          const t = initial.find((t) => t.method === m)
          return (
            <Field
              key={m}
              label={m.toUpperCase() + " (₹)"}
              name={m}
              type="number"
              min="0"
              step=".01"
              placeholder="0"
              defaultValue={t ? t.amountPaise / 100 : ""}
            />
          )
        })}
      </div>
      <details>
        <summary className="cursor-pointer text-xs">
          Show UPI payment QR
        </summary>
        {state.shop.upiId !== "sharmakirana@upi" &&
        /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(state.shop.upiId) &&
        paid <= due &&
        (upi || due - paid) > 0 ? (
          <div className="space-y-2 py-2">
            <QRCodeSVG
              title="UPI payment request"
              size={168}
              marginSize={4}
              value={
                "upi://pay?pa=" +
                encodeURIComponent(state.shop.upiId) +
                "&pn=" +
                encodeURIComponent(state.shop.name) +
                "&am=" +
                ((upi || due - paid) / 100).toFixed(2) +
                "&cu=INR"
              }
            />
            <p>
              {state.shop.upiId} · {formatINR(upi || due - paid)}. Verify the
              recipient and amount. Scanning does not record a receipt.
            </p>
          </div>
        ) : (
          <p>
            Enter your shop’s UPI ID in Settings and check the amounts. Demo IDs
            are disabled.
          </p>
        )}
      </details>
      <Field label="UPI reference (optional)" name="reference" maxLength={80} />
      <p aria-live="polite" className="text-sm font-semibold">
        {paid > due || !Number.isFinite(paid)
          ? "Check amounts"
          : "Remaining credit · " + formatINR(due - paid)}
      </p>
      <p className="text-xs text-muted-foreground">
        Recorded by you. Check your bank before accepting UPI.
      </p>
    </fieldset>
  )
}

export function Settlement({ bill }: { bill: Invoice }) {
  const { state, transact } = useDigiVoice()
  const due = invoiceDues(state.invoices, state.payments).get(bill.id)!
  const net = netInvoice(bill)
  const [ids, setIds] = React.useState<string[]>([])
  const credit = computeBill(
    net.items.filter((i) => ids.includes(i.id)),
    bill.taxPercent
  ).totalPaise
  return (
    <Drawer
      title={
        "Settlement · " +
        (!net.items.length
          ? "Returned"
          : due <= 0
            ? "Paid"
            : formatINR(due) + " due")
      }
      open
    >
      <p>
        {bill.number} · Net billed {formatINR(net.totalPaise)} · Received{" "}
        {formatINR(net.totalPaise - due)}
      </p>
      {due > 0 && (
        <form
          key={due}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            transact(
              (s) =>
                collect(
                  s,
                  customerKey(bill.customerName, bill.customerPhone),
                  tendersFrom(data),
                  bill.id
                ),
              "Receipt saved."
            )
          }}
        >
          <PaymentFields due={due} />
          <ActionButton type="submit" size="sm">
            Save receipt
          </ActionButton>
        </form>
      )}
      {net.items.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            Return items &amp; refund
          </summary>
          <form
            className="space-y-2 py-2"
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              if (
                transact(
                  (s) =>
                    returnLines(
                      s,
                      bill.id,
                      ids,
                      value(data, "reason"),
                      value(data, "method") as PaymentMethod
                    ),
                  "Return recorded."
                ).ok
              ) {
                setIds([])
                e.currentTarget.reset()
              }
            }}
          >
            {net.items.map((i) => (
              <label key={i.id} className="block">
                <input
                  type="checkbox"
                  checked={ids.includes(i.id)}
                  onChange={(e) =>
                    setIds(
                      e.target.checked
                        ? [...ids, i.id]
                        : ids.filter((id) => id !== i.id)
                    )
                  }
                />{" "}
                {i.name} · {qtyLabel(i.quantity, i.unit)}
              </label>
            ))}
            <Field
              label="Return reason"
              name="reason"
              required
              maxLength={120}
            />
            <label>
              Refund method
              <select className={inputClass} name="method">
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <p>
              Restore selected lines to stock. Reduce dues by{" "}
              {formatINR(Math.min(credit, due))}. Record{" "}
              {formatINR(Math.max(0, credit - due))} refunded outside DigiVoice.
            </p>
            <ActionButton
              type="submit"
              disabled={!ids.length}
              tone="danger"
              size="sm"
            >
              Confirm return
            </ActionButton>
          </form>
        </details>
      )}
      <details>
        <summary className="cursor-pointer">Transaction history</summary>
        <p>
          {dateTime(bill.createdAt)} · Issued {formatINR(bill.totalPaise)}
        </p>
        {state.payments
          .filter((p) => p.invoiceId === bill.id)
          .map((p) => (
            <p key={p.id}>
              {dateTime(p.createdAt)} · {p.createdVia} · {p.method}{" "}
              {formatINR(p.amountPaise)} {p.reference} {p.note}
            </p>
          ))}
        {bill.credits?.map((c) => (
          <p key={c.id}>
            {dateTime(c.at)} · Return {formatINR(c.amountPaise)} · {c.reason}
          </p>
        ))}
        {state.stockChanges
          ?.filter((c) => c.invoiceId === bill.id)
          .map((c, i) => (
            <p key={i}>
              {c.reason} · {c.product} {formatQty(c.before)} →{" "}
              {qtyLabel(c.after, c.unit)}
            </p>
          ))}
      </details>
    </Drawer>
  )
}

export function Briefing({ full = false }: { full?: boolean }) {
  const { state } = useDigiVoice()
  const report = intelligence(state)
  const list = report.purchase.join("\n")
  return (
    <Drawer
      open
      title={full ? "Demand & purchase plan" : "Digi’s daily briefing"}
    >
      <p>{report.briefing}</p>
      <p className="text-muted-foreground">{report.summary}</p>
      {report.alerts.slice(0, 3).map((a, i) => (
        <p key={i} className="border-l-2 border-amber-500 pl-2">
          {a}
        </p>
      ))}
      {report.alerts.length > 3 && (
        <details>
          <summary>All {report.alerts.length} alerts</summary>
          {report.alerts.map((a, i) => (
            <p key={i}>{a}</p>
          ))}
        </details>
      )}
      <details open={full}>
        <summary className="cursor-pointer">
          Purchase list · {report.purchase.length} products
        </summary>
        {report.purchase.map((p) => (
          <p key={p} className="my-2">
            {p}
          </p>
        ))}
        {list && (
          <a
            className="text-primary underline"
            download="purchase-list.txt"
            href={"data:text/plain;charset=utf-8," + encodeURIComponent(list)}
          >
            Download purchase list
          </a>
        )}
        <p className="my-2 text-xs">
          Demand uses 60% of the last 7 days and 40% of the last 30 days,
          adjusted for season. Missing days count as zero. Reorder at lead-time
          demand plus safety stock. Sales and profit reflect returns against the
          original sale date.
        </p>
        <div className="max-h-80 overflow-auto">
          {report.forecast.map((f) => (
            <div className="border-t py-2" key={f.p.id}>
              <p>{f.reason}</p>
              <span className="text-xs text-muted-foreground">
                Daily averages in {f.p.stockUnit} · 7 days {formatQty(f.daily)}{" "}
                · 30 days {formatQty(f.month)} · weekdays {formatQty(f.weekday)}{" "}
                · weekends {formatQty(f.holiday)}
              </span>
            </div>
          ))}
        </div>
      </details>
      {full && <Closing />}
    </Drawer>
  )
}

export function Batches() {
  const { state, transact, updateProduct, notify } = useDigiVoice()
  const [selected, set] = React.useState("")
  const p =
    state.products.find((row) => row.id === selected) ?? state.products[0]
  if (!p) return null
  return (
    <Drawer title="Batches, expiry & reorder settings">
      <select
        className={inputClass}
        aria-label="Batch product"
        value={p.id}
        onChange={(e) => set(e.target.value)}
      >
        {state.products.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </select>
      <div key={p.id} className="space-y-3">
        <p>
          {qtyLabel(available(p), p.stockUnit)} sellable · {formatQty(loose(p))}{" "}
          undated · {formatQty(p.stock - available(p))} blocked. Batches are
          blocked from the expiry date in India.
        </p>
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const r = updateProduct(p.id, {
              minimumStock: Number(data.get("minimum")),
              leadDays: Number(data.get("lead")),
              seasonalPercent: Number(data.get("season")),
            })
            notify(r.message, r.ok ? "success" : "error")
          }}
        >
          <Field
            label="Safety stock"
            type="number"
            name="minimum"
            min={0}
            step=".001"
            required
            defaultValue={p.minimumStock ?? 10}
          />
          <Field
            label="Delivery lead (days)"
            type="number"
            name="lead"
            min={0}
            max={365}
            required
            defaultValue={p.leadDays ?? 2}
          />
          <Field
            label="Seasonal demand (%)"
            type="number"
            name="season"
            min={1}
            max={500}
            required
            defaultValue={p.seasonalPercent ?? 100}
          />
          <ActionButton type="submit" size="sm" tone="secondary">
            Save reorder settings
          </ActionButton>
        </form>
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault()
            const d = new FormData(e.currentTarget)
            if (
              transact(
                (s) =>
                  batchChange(
                    s,
                    p.id,
                    {
                      code: value(d, "code"),
                      made: value(d, "made"),
                      expiry: value(d, "expiry"),
                      quantity: Number(d.get("qty")),
                      costPaise: Math.round(Number(d.get("cost")) * 100),
                    },
                    0,
                    "",
                    d.has("assign")
                  ),
                "Batch saved."
              ).ok
            )
              e.currentTarget.reset()
          }}
        >
          <Field label="Batch number" name="code" required maxLength={48} />
          <Field label="Manufactured" name="made" type="date" required />
          <Field label="Expires" name="expiry" type="date" required />
          <Field
            label={"Incoming quantity (" + p.stockUnit + ")"}
            name="qty"
            type="number"
            min=".001"
            step=".001"
            required
          />
          <Field
            label={"Batch cost (₹ per " + p.unit + ")"}
            name="cost"
            type="number"
            step=".01"
            min={0}
            required
          />
          <label>
            <input type="checkbox" name="assign" /> Assign from undated stock
            instead of adding stock
          </label>
          <ActionButton type="submit" size="sm">
            Receive batch
          </ActionButton>
        </form>
        {p.batches
          ?.filter((b) => b.quantity > 0)
          .map((b) => (
            <form
              key={b.code}
              className={grid + " border-t pt-2"}
              onSubmit={(e) => {
                e.preventDefault()
                const d = new FormData(e.currentTarget)
                if (
                  transact(
                    (s) =>
                      batchChange(
                        s,
                        p.id,
                        b.code,
                        Number(d.get("qty")),
                        value(d, "reason")
                      ),
                    "Waste recorded."
                  ).ok
                )
                  e.currentTarget.reset()
              }}
            >
              <p>
                {b.code} · {qtyLabel(b.quantity, p.stockUnit)} ·{" "}
                {formatINR(b.costPaise)}/{p.unit} · expires {b.expiry}
              </p>
              <Field
                label="Waste quantity"
                name="qty"
                type="number"
                min=".001"
                max={b.quantity}
                step=".001"
                required
              />
              <Field
                label="Waste reason"
                name="reason"
                required
                maxLength={100}
              />
              <ActionButton type="submit" tone="danger" size="sm">
                Record waste
              </ActionButton>
            </form>
          ))}
        {state.stockChanges
          ?.filter((c) => c.productId === p.id && c.lossPaise !== undefined)
          .map((c, i) => (
            <p key={i}>
              {dateTime(c.at)} · {c.reason} · Loss {formatINR(c.lossPaise!)}
            </p>
          ))}
      </div>
    </Drawer>
  )
}

export function MessageOrders() {
  const { state, transact, notify, customers } = useDigiVoice()
  const [name, setName] = React.useState(""),
    [phone, setPhone] = React.useState(""),
    [text, setText] = React.useState("")
  const [preview, setPreview] = React.useState<Order>(),
    [busy, setBusy] = React.useState(false)
  const dues = invoiceDues(state.invoices, state.payments)
  return (
    <Drawer title="WhatsApp orders & deliveries">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          try {
            setPreview(
              messageOrder(
                state,
                name,
                phone,
                text,
                nextOrderCode(state.orders)
              )
            )
          } catch (e) {
            notify((e as Error).message, "error")
          }
        }}
      >
        <div className={grid}>
          <Field
            label="WhatsApp phone"
            value={phone}
            required
            onChange={(e) => {
              const v = e.target.value
              setPhone(v)
              setPreview(undefined)
              setName(
                customers.find(
                  (c) =>
                    normalizeCustomerPhone(c.phone) ===
                    normalizeCustomerPhone(v)
                )?.name ?? ""
              )
            }}
          />
          <Field
            label="Delivery customer"
            value={name}
            required
            onChange={(e) => {
              setName(e.target.value)
              setPreview(undefined)
            }}
          />
          <Field
            label="Voice note · transcribed online"
            type="file"
            disabled={busy}
            accept="audio/*,.opus,.ogg"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              e.target.value = ""
              setBusy(true)
              setPreview(undefined)
              try {
                const blob = /\.(opus|ogg)$/i.test(f.name)
                  ? f.slice(0, f.size, "audio/ogg")
                  : f
                setText(
                  (
                    await transcribeOnline(blob, {
                      id: crypto.randomUUID(),
                      durationMs: 0,
                      signal: AbortSignal.timeout(90000),
                    })
                  ).text
                )
              } catch (e) {
                notify((e as Error).message, "error")
              } finally {
                setBusy(false)
              }
            }}
          />
        </div>
        <label>
          Customer message
          <textarea
            className={inputClass + " min-h-20"}
            required
            disabled={busy}
            value={text}
            placeholder="2 kilo chawal, 1 kilo cheeni, 3 Maggi"
            onChange={(e) => {
              setText(e.target.value)
              setPreview(undefined)
            }}
          />
        </label>
        <ActionButton type="submit" disabled={busy} size="sm">
          {busy ? "Transcribing…" : "Review order"}
        </ActionButton>
      </form>
      {preview && (
        <div>
          <p>
            {preview.customerName} ·{" "}
            {preview.items
              .map((i) => qtyLabel(i.quantity, i.unit) + " " + i.name)
              .join(", ")}{" "}
            · {formatINR(preview.totalPaise)}
          </p>
          <ActionButton
            size="sm"
            onClick={() => {
              if (
                transact((s) => {
                  const o = messageOrder(
                    s,
                    name,
                    phone,
                    text,
                    nextOrderCode(s.orders)
                  )
                  if (
                    o.code !== preview.code ||
                    JSON.stringify(o.items) !== JSON.stringify(preview.items)
                  )
                    throw Error("Cart or prices changed. Review again.")
                  return { ...s, activeOrderId: o.id, orders: [o, ...s.orders] }
                }, "Delivery cart opened.").ok
              ) {
                setPreview(undefined)
                setText("")
                setName("")
                setPhone("")
              }
            }}
          >
            Confirm delivery cart
          </ActionButton>
        </div>
      )}
      {state.orders
        .filter((o) => o.delivery && o.status !== "CANCELLED")
        .map((o) => {
          const next = o.delivery === "Preparing" ? "Dispatched" : "Delivered"
          const reply =
            "Hello " +
            o.customerName +
            ", " +
            o.code +
            " · " +
            o.delivery +
            ". " +
            o.items
              .map((i) => qtyLabel(i.quantity, i.unit) + " " + i.name)
              .join(", ") +
            ". Total " +
            formatINR(o.totalPaise) +
            (o.invoiceId
              ? ". Due " + formatINR(dues.get(o.invoiceId) ?? 0)
              : "")
          return (
            <div className="space-y-2 border-t pt-2" key={o.id}>
              <p>{reply}</p>
              <a
                className="mr-3 underline"
                href={
                  "https://wa.me/91" +
                  normalizeCustomerPhone(o.customerPhone) +
                  "?text=" +
                  encodeURIComponent(reply)
                }
                target="_blank"
                rel="noreferrer"
              >
                Review WhatsApp reply
              </a>
              {o.invoiceId && o.delivery !== "Delivered" && (
                <ActionButton
                  size="sm"
                  onClick={() =>
                    transact(
                      (s) => ({
                        ...s,
                        orders: s.orders.map((row) =>
                          row.id === o.id
                            ? {
                                ...row,
                                delivery: next,
                                updatedAt: new Date().toISOString(),
                              }
                            : row
                        ),
                      }),
                      "Delivery status updated."
                    )
                  }
                >
                  Mark {next}
                </ActionButton>
              )}
            </div>
          )
        })}
    </Drawer>
  )
}

function Closing() {
  const { state, closeDay, notify } = useDigiVoice()
  const date = today()
  const saved = state.closings?.find((c) => c.date === date)
  const [opening, setOpening] = React.useState(""),
    [payouts, setPayouts] = React.useState(""),
    [count, setCount] = React.useState("")
  const receivedPaise = state.payments
    .filter((p) => p.method === "cash" && dateKeyInIst(p.createdAt) === date)
    .reduce((s, p) => s + p.amountPaise, 0)
  const openingPaise = saved?.openingPaise ?? Math.round(Number(opening) * 100)
  const payoutsPaise = saved?.payoutsPaise ?? Math.round(Number(payouts) * 100)
  const countedPaise = saved?.countedPaise ?? Math.round(Number(count) * 100)
  const expected =
    openingPaise + (saved?.receivedPaise ?? receivedPaise) - payoutsPaise
  return (
    <details>
      <summary className="cursor-pointer font-semibold">
        Cash reconciliation · {date}
      </summary>
      <p>
        Net cash receipts {formatINR(saved?.receivedPaise ?? receivedPaise)} ·
        Expected {formatINR(expected)} · Difference{" "}
        {formatINR(countedPaise - expected)}
      </p>
      {saved ? (
        <p>Closed with {formatINR(countedPaise)} counted.</p>
      ) : (
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault()
            const result = closeDay({
              date,
              at: new Date().toISOString(),
              openingPaise,
              payoutsPaise,
              countedPaise,
              receivedPaise,
            })
            notify(result.message, result.ok ? "success" : "error")
          }}
        >
          <Field
            label="Opening cash (₹)"
            type="number"
            required
            min="0"
            step=".01"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
          />
          <Field
            label="Cash payouts excluding refunds (₹)"
            type="number"
            required
            min="0"
            step=".01"
            value={payouts}
            onChange={(e) => setPayouts(e.target.value)}
          />
          <Field
            label="Cash counted (₹)"
            type="number"
            required
            min="0"
            step=".01"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
          <p>Closing locks today’s cash receipts and cash refunds.</p>
          <ActionButton type="submit" size="sm">
            Confirm cash closing
          </ActionButton>
        </form>
      )}
    </details>
  )
}
