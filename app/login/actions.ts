"use server"
import { demoEmail, demoPassword } from "@/lib/digivoice/demo"
import { redirect } from "next/navigation"
import { authClient } from "@/lib/server/supabase"

export async function authenticate(_: string, form: FormData) {
  const mode = form.get("mode")
  const email = String(form.get("email") ?? "").trim()
  const password = String(form.get("password") ?? "")
  if (mode === "login" && email.toLowerCase() === demoEmail) {
    if (password === demoPassword) redirect("/demo")
    return "Enter the demo password shown below."
  }
  let destination = "/"
  try {
    const client = await authClient()
    const base = process.env.APP_URL
    if (!base) return "Set APP_URL on the server to enable authentication."
    const callback = new URL("/auth/callback", base).href
    if (mode === "google") {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback },
      })
      if (error || !data.url)
        return error?.message ?? "Google sign-in could not start."
      destination = data.url
    } else if (mode === "reset") {
      if (password.length < 8) return "Use at least eight characters."
      const { error } = await client.auth.updateUser({ password })
      if (error) return error.message
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return "Enter a valid email address."
      if (mode === "forgot") {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: callback + "?recovery=1",
        })
        return (
          error?.message ??
          "If this address has an account, check your inbox for a reset link."
        )
      }
      if (mode === "signup") {
        if (password.length < 8) return "Use at least eight characters."
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callback },
        })
        if (error) return error.message
        if (!data.session)
          return "Check your inbox for a confirmation link. If you already registered, sign in or reset your password."
      } else if (mode === "login") {
        const { error } = await client.auth.signInWithPassword({
          email,
          password,
        })
        if (error) return error.message
      } else return "Unknown sign-in option."
    }
  } catch {
    return "The authentication service is unavailable. Try again or check the server configuration."
  }
  redirect(destination)
}
export async function logout() {
  const client = await authClient()
  const { error } = await client.auth.signOut({ scope: "local" })
  return error ? "Sign-out failed. Please retry." : null
}
