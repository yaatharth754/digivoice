import { usesSupabase } from "@/lib/server/supabase"
import { LoginForm } from "./form"
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ recovery?: string; error?: string }>
}) {
  const params = await searchParams
  return (
    <LoginForm
      accountEnabled={usesSupabase()}
      reset={usesSupabase() && params.recovery === "1"}
      error={
        params.error
          ? "Sign-in link expired or was cancelled. Request a new link."
          : undefined
      }
    />
  )
}
