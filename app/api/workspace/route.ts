import { ownerAccess, inShop } from "@/lib/server/access"
import { storageFailure } from "@/lib/server/workspace"
import { isDeepStrictEqual } from "node:util"
import { computeBill, lineTotalPaise } from "@/lib/digivoice/billing"
import type { AppState, EmailEvent } from "@/lib/digivoice/types"

export async function GET(request: Request) {
  const owner = await ownerAccess(request)
  if (owner instanceof Response) return owner
  return inShop(owner, async (sql) => {
    const [row] =
      await sql`SELECT revision, snapshot FROM digivoice_workspace WHERE id = 1`
    // SMTP can accept a message after the sending browser has disconnected.
    if (row) {
      const state = row.snapshot as AppState
      const receipts =
        await sql`SELECT invoice, recipient, provider_id, created_at FROM digivoice_mail ORDER BY created_at`
      for (const receipt of receipts) {
        const invoice = state.invoices.find((i) => i.id === receipt.invoice)
        if (!invoice) continue
        const status = receipt.provider_id ? "SENT" : "PENDING"
        if (
          state.emailEvents.some(
            (e) =>
              e.invoiceId === invoice.id &&
              e.recipient === receipt.recipient &&
              (e.status === status ||
                e.status === "DELIVERED" ||
                e.status === "BOUNCED")
          )
        )
          continue
        const event: EmailEvent = {
          id: "smtp-" + invoice.id + "-" + receipt.recipient + "-" + status,
          invoiceId: invoice.id,
          recipient: receipt.recipient,
          subject: "Invoice " + invoice.number,
          status,
          providerId: receipt.provider_id ?? undefined,
          at: new Date(receipt.created_at).toISOString(),
        }
        state.emailEvents.unshift(event)
        invoice.emailStatus = status
      }
    }
    return Response.json(
      { ...(row ?? { revision: 0, snapshot: null }), owner },
      {
        headers: { "Cache-Control": "no-store" },
      }
    )
  }).catch(storageFailure)
}
export async function PUT(request: Request) {
  const owner = await ownerAccess(request)
  if (owner instanceof Response) return owner
  const {
    revision,
    snapshot,
    owner: expectedOwner,
  } = await request.json().catch(() => ({}))
  if (owner && expectedOwner !== owner)
    return new Response("Account changed. Reload your workspace.", {
      status: 409,
    })
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !snapshot?.shop?.id ||
    ![
      "products",
      "orders",
      "tasks",
      "invoices",
      "voiceLogs",
      "emailEvents",
      "dailySales",
    ].every((k) => Array.isArray(snapshot[k]))
  ) {
    return new Response("Invalid workspace.", { status: 400 })
  }
  return inShop(owner, async (sql) => {
    const [previous] =
      await sql`SELECT revision,snapshot FROM digivoice_workspace WHERE id=1 FOR UPDATE`
    if ((previous?.revision ?? 0) !== revision)
      return new Response("Another device saved changes.", { status: 409 })
    const prior = previous?.snapshot as AppState | undefined
    const next = snapshot as AppState
    const numbers = new Set<string>(),
      ids = new Set<string>(),
      orders = new Set<string>()
    try {
      for (const bill of next.invoices) {
        if (
          numbers.has(bill.number) ||
          ids.has(bill.id) ||
          orders.has(bill.orderId)
        )
          throw Error()
        numbers.add(bill.number)
        ids.add(bill.id)
        orders.add(bill.orderId)
        const old = prior?.invoices.find((i) => i.id === bill.id)
        if (old) {
          if (
            !isDeepStrictEqual(
              {
                ...old,
                shop: old.shop ?? prior?.shop,
                emailStatus: bill.emailStatus,
              },
              { ...bill, shop: bill.shop ?? prior?.shop }
            )
          )
            throw Error()
        } else {
          const order = next.orders.find((o) => o.id === bill.orderId)
          if (
            !order ||
            order.status !== "FINALIZED" ||
            order.invoiceId !== bill.id ||
            !bill.items.length ||
            !isDeepStrictEqual(bill.items, order.items)
          )
            throw Error()
          if (
            bill.items.some(
              (i) =>
                !(i.quantity > 0) ||
                !Number.isSafeInteger(i.unitPricePaise) ||
                i.unitPricePaise < 0 ||
                i.lineTotalPaise !==
                  lineTotalPaise(
                    i.quantity,
                    i.unit,
                    i.unitPricePaise,
                    i.productUnit
                  )
            )
          )
            throw Error()
          const totals = computeBill(bill.items, bill.taxPercent)
          if (
            (Object.keys(totals) as (keyof typeof totals)[]).some(
              (k) => bill[k] !== totals[k] || order[k] !== totals[k]
            )
          )
            throw Error()
        }
      }
      if (prior?.invoices.some((i) => !ids.has(i.id))) throw Error()
    } catch {
      return new Response("Invoice data or totals are inconsistent.", {
        status: 422,
      })
    }
    const rows =
      revision === 0
        ? await sql`INSERT INTO digivoice_workspace (id, revision, snapshot) VALUES (1, 1, ${sql.json(snapshot)}) ON CONFLICT DO NOTHING RETURNING revision`
        : await sql`UPDATE digivoice_workspace SET snapshot = ${sql.json(snapshot)}, revision = revision + 1
        WHERE id = 1 AND revision = ${revision} RETURNING revision`
    return rows.length
      ? Response.json(rows[0])
      : new Response("Another device saved changes.", { status: 409 })
  }).catch(storageFailure)
}
