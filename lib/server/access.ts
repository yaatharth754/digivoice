import type postgres from "postgres"
import { authClient, usesSupabase } from "./supabase"
import { ownerGuard } from "./owner"
import { database, shopDatabase } from "./workspace"

export async function ownerAccess(
  request: Request
): Promise<Response | string | null> {
  if (!usesSupabase()) return ownerGuard(request) ?? null
  if (
    request.method !== "GET" &&
    URL.parse(request.headers.get("origin") ?? "")?.host !==
      request.headers.get("host")
  )
    return Response.json({ error: "Invalid request origin." }, { status: 403 })
  const { data, error } = await (await authClient()).auth.getUser()
  return !error && data.user
    ? data.user.id
    : Response.json({ error: "Sign in to your shop." }, { status: 401 })
}

// Authenticated statements execute with Supabase's unprivileged role and verified user ID.
export async function inShop<T>(
  owner: string | null,
  work: (sql: postgres.Sql) => Promise<T>
): Promise<T> {
  if (!owner) return work(await shopDatabase())
  const result = await database().begin(async (tx) => {
    await tx`set local role authenticated`
    await tx`set local search_path = digivoice, pg_catalog`
    await tx`select set_config('request.jwt.claim.sub', ${owner}, true)`
    return work(tx as unknown as postgres.Sql)
  })
  return result as T
}
