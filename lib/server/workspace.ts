import postgres from "postgres"

let client: ReturnType<typeof postgres> | undefined
export function database() {
  if (!process.env.DATABASE_URL)
    throw new Error("Configure DATABASE_URL for shared storage.")
  return (client ??= postgres(process.env.DATABASE_URL, {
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
  return sql
}
