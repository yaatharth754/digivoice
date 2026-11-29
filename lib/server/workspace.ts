import postgres from "postgres"

let client: ReturnType<typeof postgres> | undefined
export function database() {
  if (client) return client
  const url = URL.parse(process.env.DATABASE_URL ?? "")
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.password ||
    decodeURIComponent(url.password).includes("[YOUR-DATABASE-PASSWORD]")
  ) {
    throw new Error("DATABASE_CONFIGURATION")
  }
  if (
    url.hostname.endsWith(".pooler.supabase.com") &&
    !url.searchParams.has("sslmode")
  ) {
    url.searchParams.set("sslmode", "require")
  }
  return (client = postgres(url.href, {
    max: 1,
    prepare: false,
    idle_timeout: 20,
  }))
}

let schema: Promise<ReturnType<typeof database>> | undefined
export function shopDatabase() {
  return (schema ??= initialize().catch((error) => {
    schema = undefined
    throw error
  }))
}
async function initialize() {
  const sql = database()
  await sql`CREATE TABLE IF NOT EXISTS digivoice_workspace (
    id integer PRIMARY KEY, revision integer NOT NULL, snapshot jsonb NOT NULL)`
  await sql`CREATE TABLE IF NOT EXISTS digivoice_mail (
    invoice text, recipient text, provider_id text, PRIMARY KEY(invoice, recipient))`
  await sql`ALTER TABLE digivoice_mail ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`
  await sql`CREATE TABLE IF NOT EXISTS deliveries (
    tracking uuid primary key default gen_random_uuid(), order_id text not null unique,
    history jsonb not null default jsonb_build_array(jsonb_build_object('status','Placed','at',now())))`
  return sql
}

export function storageFailure(error: unknown) {
  const code =
    error && typeof error === "object" && "code" in error
      ? error.code
      : undefined
  const configurationError =
    error instanceof Error && error.message === "DATABASE_CONFIGURATION"
  const message =
    configurationError || code === "28P01"
      ? "The shop database credentials need to be configured. Ask the app administrator to check DATABASE_URL."
      : code === "42P01" || code === "3F000" || code === "42501"
        ? "Shop storage is awaiting setup. Ask the app administrator to check the Supabase migration and access policies."
        : "Shop storage is temporarily unavailable. Try again in a moment."
  console.error(
    "Shop storage error",
    configurationError ? "DATABASE_CONFIGURATION" : (code ?? "UNKNOWN")
  )
  return Response.json(
    { error: message },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  )
}
