import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { supabaseConfig } from "./supabase-config"

export const usesSupabase = () => supabaseConfig().configured
export async function authClient() {
  const jar = await cookies()
  const { url, key } = supabaseConfig()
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
