"use client"
import { useState } from "react"
import { useDigiVoice } from "@/lib/digivoice/store"
import {
  deliverySteps,
  nextStatuses,
  type DeliveryRecord,
} from "@/lib/digivoice/tracking"
import { ActionButton, inputClass } from "../view-kit"
import { Panel, SectionHeader } from "../ui"

export function TrackingPanel() {
  const { shared, state } = useDigiVoice()
  const orders = state.orders.filter((o) => o.status === "FINALIZED")
  const [order, setOrder] = useState("")
  const [number, setNumber] = useState("")
  const [record, setRecord] = useState<DeliveryRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const current = record?.history.at(-1)?.status
  async function request(method: string, body?: object) {
    setBusy(true)
    setError("")
    try {
      const response = await fetch(
        "/api/tracking" +
          (method === "GET"
            ? "?tracking=" + encodeURIComponent(number.trim())
            : ""),
        {
          method,
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        }
      )
      const data = await response.json()
      if (!response.ok)
        throw new Error(data.error ?? "Could not load delivery.")
      setRecord(data)
      setNumber(data.tracking)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach the server.")
      setRecord(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel className="space-y-4 p-4">
      <SectionHeader eyebrow="Fulfilment" title="Delivery tracking" />
      {!shared ? (
        <p className="text-sm">
          Connect a shared database to create and track deliveries.
        </p>
      ) : (
        <>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              void request("POST", { order })
            }}
          >
            <label className="block text-sm">
              Finalized order
              <select
                required
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                className={inputClass}
              >
                <option value="">Choose an order</option>
                {orders.map((o) => (
                  <option value={o.id} key={o.id}>
                    {o.code} · {o.customerName}
                  </option>
                ))}
              </select>
            </label>
            <ActionButton type="submit" disabled={busy || !order}>
              Open or create delivery
            </ActionButton>
          </form>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              void request("GET")
            }}
          >
            <label className="block text-sm">
              Tracking number
              <input
                value={number}
                required
                className={inputClass}
                onChange={(e) => setNumber(e.target.value)}
              />
            </label>
            <ActionButton type="submit" disabled={busy} tone="secondary">
              Look up delivery
            </ActionButton>
          </form>
          <p role="status">{busy ? "Loading delivery…" : error}</p>
          {record && current && (
            <section className="space-y-3">
              <strong>{current}</strong>
              <p className="text-xs break-all">{record.tracking}</p>
              <ol
                aria-label="Delivery history"
                className="space-y-2 border-l pl-3"
              >
                {record.history.map((event, i) => (
                  <li key={i}>
                    {event.status} ·{" "}
                    <time dateTime={event.at}>
                      {new Date(event.at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
              {deliverySteps.includes(
                current as (typeof deliverySteps)[number]
              ) &&
                current !== "Delivered" && (
                  <p className="text-sm text-muted-foreground">
                    Remaining:{" "}
                    {deliverySteps
                      .slice(
                        deliverySteps.indexOf(
                          current as (typeof deliverySteps)[number]
                        ) + 1
                      )
                      .join(" → ")}
                  </p>
                )}
              <div className="flex flex-wrap gap-2">
                {nextStatuses(current).map((to) => (
                  <ActionButton
                    disabled={busy}
                    key={to}
                    onClick={() =>
                      void request("PATCH", {
                        tracking: record.tracking,
                        from: current,
                        to,
                      })
                    }
                  >
                    {to}
                  </ActionButton>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </Panel>
  )
}
