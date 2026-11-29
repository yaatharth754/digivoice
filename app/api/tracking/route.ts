import { ownerAccess, inShop } from "@/lib/server/access"
import { nextStatuses, type DeliveryRecord } from "@/lib/digivoice/tracking"

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const error = (message: string, status: number) =>
  Response.json({ error: message }, { status })
export async function GET(request: Request) {
  const owner = await ownerAccess(request)
  if (owner instanceof Response) return owner
  const params = new URL(request.url).searchParams
  const tracking = params.get("tracking")
  if (tracking !== null && !uuid.test(tracking))
    return error("Enter the complete tracking number.", 400)
  const order = params.get("order")
  if (!order && !tracking)
    return error("Enter an order or tracking number.", 400)
  return inShop(owner, async (sql) => {
    const [row] =
      await sql`select tracking,order_id,history from deliveries where ${tracking ? sql`tracking=${tracking}::uuid` : sql`order_id=${order!}`}`
    return row
      ? Response.json(row, { headers: { "Cache-Control": "no-store" } })
      : error("No delivery found.", 404)
  })
}
export async function POST(request: Request) {
  const owner = await ownerAccess(request)
  if (owner instanceof Response) return owner
  const input = await request.json().catch(() => null)
  if (!input || typeof input.order !== "string")
    return error("Choose a finalized order.", 400)
  return inShop(owner, async (sql) => {
    const [row] = await sql`insert into deliveries(order_id)
      select ${input.order} where exists (select 1 from digivoice_workspace w,jsonb_array_elements(w.snapshot->'orders') o
      where w.id=1 and o->>'id'=${input.order} and o->>'status'='FINALIZED')
      on conflict do nothing returning tracking,order_id,history`
    const saved =
      row ??
      (
        await sql`select tracking,order_id,history from deliveries where order_id=${input.order}`
      )[0]
    return saved
      ? Response.json(saved)
      : error("Save and finalize the order before creating a delivery.", 409)
  })
}
export async function PATCH(request: Request) {
  const owner = await ownerAccess(request)
  if (owner instanceof Response) return owner
  const input = await request.json().catch(() => null)
  if (
    !input ||
    !uuid.test(input.tracking) ||
    !nextStatuses(input.from).includes(input.to)
  )
    return error("Invalid delivery transition.", 400)
  return inShop(owner, async (sql) => {
    const [row] = await sql<
      DeliveryRecord[]
    >`update deliveries set history=history || jsonb_build_array(jsonb_build_object('status',${input.to}::text,'at',now()))
      where tracking=${input.tracking} and history->-1->>'status'=${input.from} returning tracking,order_id,history`
    return row
      ? Response.json(row)
      : error("Delivery changed or could not be found. Look it up again.", 409)
  })
}
