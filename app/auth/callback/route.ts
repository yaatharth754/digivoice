import { NextResponse } from "next/server"
import { authClient } from "@/lib/server/supabase"
export async function GET(request: Request) {
  const url = new URL(request.url)
  const base = process.env.APP_URL ?? url.origin
  const code = url.searchParams.get("code")
  if (code) {
    try {
      const { error } = await (
        await authClient()
      ).auth.exchangeCodeForSession(code)
      if (!error)
        return NextResponse.redirect(
          new URL(
            url.searchParams.get("recovery") === "1" ? "/login?recovery=1" : "/",
            base
          )
        )
    } catch {
      // Missing or invalid Supabase settings fall through to the sign-in page.
    }
  }
  return NextResponse.redirect(new URL("/login?error=callback", base))
}
