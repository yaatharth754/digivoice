import { ownerGuard } from "@/lib/server/owner"
import type { AppState, EmailEvent } from "@/lib/digivoice/types"
import { shopDatabase } from "@/lib/server/workspace"

export async function GET(request: Request) {
  const denied = ownerGuard(request)
  if (denied) return denied
  const sql = await shopDatabase()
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
  return Response.json(row ?? { revision: 0, snapshot: null }, {
    headers: { "Cache-Control": "no-store" },
  })
}
export async function PUT(request: Request) {
  const denied = ownerGuard(request)
  if (denied) return denied
  const { revision, snapshot } = await request.json()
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
  const sql = await shopDatabase()
  const rows =
    revision === 0
      ? await sql`INSERT INTO digivoice_workspace VALUES (1, 1, ${sql.json(snapshot)}) ON CONFLICT DO NOTHING RETURNING revision`
      : await sql`UPDATE digivoice_workspace SET snapshot = ${sql.json(snapshot)}, revision = revision + 1
        WHERE id = 1 AND revision = ${revision} RETURNING revision`
  return rows.length
    ? Response.json(rows[0])
    : new Response("Another device saved changes.", { status: 409 })
}
