/**
 * Supabase's server configuration. The newer publishable-key names are
 * preferred, but the long-standing anon-key names are accepted so an existing
 * project can be reused without renaming every variable. These helpers stay
 * free of `next/headers` so middleware (proxy.ts) can import them too.
 */
const first = (...values: (string | undefined)[]) =>
  values.map((value) => value?.trim()).find(Boolean) ?? ""

export function supabaseConfig() {
  const url = first(
    process.env.SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL
  )
  const key = first(
    process.env.SUPABASE_PUBLISHABLE_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
  return {
    url,
    key,
    /** Any Supabase variable present: sign-in is the intended mode. */
    configured: Boolean(url || key),
    /** Both halves present: auth and shared records can work. */
    ready: Boolean(url && key),
  }
}
