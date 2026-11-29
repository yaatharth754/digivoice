import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { ownerGuard } from "./lib/server/owner"

export async function proxy(request: NextRequest) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env
  if (SUPABASE_URL || SUPABASE_PUBLISHABLE_KEY) {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY)
      return new Response("Configure Supabase Auth.", { status: 503 })
    let response = NextResponse.next({ request })
    const client = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (values, headers) => {
          for (const c of values) request.cookies.set(c.name, c.value)
          response = NextResponse.next({ request })
          for (const [name, value] of Object.entries(headers))
            response.headers.set(name, value)
          for (const c of values)
            response.cookies.set(c.name, c.value, c.options)
        },
      },
    })
    const { data, error } = await client.auth.getUser()
    if (error || !data.user) {
      const denied =
        request.nextUrl.pathname === "/"
          ? NextResponse.redirect(new URL("/login", request.url))
          : NextResponse.json(
              { error: "Sign in to access your shop." },
              { status: 401 }
            )
      for (const c of response.cookies.getAll()) denied.cookies.set(c)
      return denied
    }
    response.headers.set("Cache-Control", "private, no-store")
    return response
  }
  if (
    request.nextUrl.pathname === "/" &&
    (process.env.DATABASE_URL || process.env.DIGIVOICE_OWNER_PASSWORD)
  )
    return ownerGuard(request)
}
export const config = {
  matcher: ["/", "/api/workspace", "/api/tracking"],
}
