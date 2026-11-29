import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

export const usesSupabase = () =>
  Boolean(process.env.SUPABASE_URL || process.env.SUPABASE_PUBLISHABLE_KEY)
export async function authClient() {
  const jar = await cookies()
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key)
    throw new Error("Configure the Supabase URL and publishable key.")
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        for (const c of values) jar.set(c.name, c.value, c.options)
      },
    },
  })
}
