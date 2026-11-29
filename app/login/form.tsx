"use client"
import { demoEmail, demoPassword } from "@/lib/digivoice/demo"
import Link from "next/link"
import { useActionState, useState } from "react"
import ParticleButton from "@/components/kokonutui/particle-button"
import { authenticate } from "./actions"

export function LoginForm({
  accountEnabled,
  reset,
  error,
}: {
  accountEnabled: boolean
  reset: boolean
  error?: string
}) {
  const [mode, setMode] = useState(reset ? "reset" : "login")
  const [email, setEmail] = useState("")
  const [message, action, pending] = useActionState(authenticate, "")
  const labels: Record<string, string> = {
    login: "Sign in",
    signup: "Create account",
    forgot: "Send reset link",
    reset: "Save new password",
  }
  return (
    <main className="app-canvas grid min-h-svh place-items-center p-4">
      <section className="panel w-full max-w-sm space-y-4 p-6">
        <p>DigiVoice</p>
        {accountEnabled && !reset && (
          <p className="text-sm text-muted-foreground">
            Create an account to set up your own shop, or try the sample shop
            below.
          </p>
        )}
        <h1 className="font-display text-2xl">{labels[mode]}</h1>
        <form action={action} className="space-y-3">
          {mode !== "reset" && (
            <label className="block">
              Email
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                name="email"
                required
                type="email"
                className="block w-full rounded-lg border p-2"
              />
            </label>
          )}
          {mode !== "forgot" && (
            <label className="block">
              Password
              <input
                type="password"
                name="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={mode === "login" ? 1 : 8}
                required
                className="block w-full rounded-lg border p-2"
              />
            </label>
          )}
          <ParticleButton
            name="mode"
            value={mode}
            type="submit"
            status={pending ? "pending" : "idle"}
            pendingLabel="Please wait…"
            particles={false}
            disabled={pending}
            className="w-full"
          >
            {labels[mode]}
          </ParticleButton>
          {accountEnabled && mode === "login" && (
            <button
              formNoValidate
              disabled={pending}
              name="mode"
              value="google"
              className="w-full rounded-lg border p-2"
            >
              Continue with Google
            </button>
          )}
        </form>
        <p role="status">{message || error}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          {(accountEnabled ? ["login", "signup", "forgot"] : [])
            .filter((m) => m !== mode)
            .map((m) => (
              <button
                disabled={pending}
                key={m}
                onClick={() => setMode(m)}
                className="underline"
              >
                {m === "forgot" ? "Forgot password?" : labels[m]}
              </button>
            ))}
        </div>
        {!reset && (
          <div className="space-y-1 border-t pt-3 text-sm">
            <Link href="/demo" className="font-semibold text-primary underline">
              Try the demo shop
            </Link>
            <p className="text-muted-foreground">Public demo login</p>
            <p>
              Email <code>{demoEmail}</code>
            </p>
            <p>
              Password <code>{demoPassword}</code>
            </p>
          </div>
        )}
      </section>
    </main>
  )
}
