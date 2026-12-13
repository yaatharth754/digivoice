"use client"
import * as React from "react"
import { useTheme } from "next-themes"
import { useDigiVoice } from "@/lib/digivoice/store"
import { downloadFile, invoicePdf } from "@/lib/digivoice/invoice-file"
import { invoiceGmailUrl } from "@/lib/digivoice/gmail"
import { detectLanguage } from "@/lib/digivoice/parser"
import {
  localPlan,
  needsPlanning,
  confirmationWord,
} from "@/lib/digi-ai/voice-routing"
import { planSchema, readOnly, type Operation } from "@/lib/digi-ai/voice-tools"
import { preparePlan } from "@/lib/digi-ai/voice-executor"
import { voiceRecords } from "@/lib/digi-ai/voice-retrieval"
import type { AppState, ParsedCommand } from "@/lib/digivoice/types"

type Proposal = {
  id: string
  source: string
  original: string
  steps: Operation[]
  before: AppState
  preview: ReturnType<typeof preparePlan>
  expires: number
  revision: number
  owner: string
}

export function useVoicePlan(
  reply: (message: string, tone: "success" | "info" | "error") => void
) {
  const shop = useDigiVoice()
  const { setTheme, theme } = useTheme()
  const latest = React.useRef({ shop, theme })
  React.useLayoutEffect(() => {
    latest.current = { shop, theme }
  })
  const [proposal, setProposal] = React.useState<Proposal | null>(null)
  const [working, setWorking] = React.useState(false)
  const [enabled, setEnabled] = React.useState<boolean>()
  const lock = React.useRef(false)
  const request = React.useRef<AbortController | null>(null)
  const memory = React.useRef<{
    turns: string[]
    expires: number
    owner: string
    cart: string
    waiting: boolean
  } | null>(null)
  React.useEffect(() => {
    const ctrl = new AbortController()
    fetch("/api/digi-ai/plan", { signal: ctrl.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((data) =>
        setEnabled(
          data.configured === true &&
            (latest.current.shop.shared || data.requiresAuth !== true)
        )
      )
      .catch(() => {})
    return () => {
      ctrl.abort()
      request.current?.abort()
    }
  }, [])
  const reset = React.useCallback(() => {
    request.current?.abort()
    memory.current = null
    setProposal(null)
  }, [])

  const execute = React.useCallback(
    async (plan: Proposal) => {
      const { shop: live } = latest.current
      if (
        plan.expires < Date.now() ||
        plan.owner !== live.historyKey ||
        live.getWorkspaceSnapshot() !== plan.before ||
        live.getWorkspaceRevision() !== plan.revision
      )
        throw Error(
          "The shop changed or this request expired. Please repeat your request."
        )
      const { state, results, effects } = plan.preview
      const messages = [...results]
      if (state !== plan.before) {
        memory.current = memory.current
          ? { ...memory.current, cart: state.activeOrderId }
          : null
        const result = live.transact((current) => {
          if (
            current !== plan.before ||
            current.voiceLogs.some((log) => log.id === plan.id)
          )
            throw Error("This action has already run or its records changed.")
          return {
            ...state,
            voiceLogs: [
              {
                id: plan.id,
                raw: plan.original,
                edited: plan.source,
                intent: "VOICE_PLAN",
                language: detectLanguage(plan.source),
                entities: { tools: plan.steps.map((s) => s.tool).join(", ") },
                status: "SUCCESS",
                confidence: 1,
                result: results.join("\n"),
                at: new Date().toISOString(),
              },
              ...current.voiceLogs,
            ],
          }
        }, "")
        if (!result.ok) throw Error(result.message)
        if (
          !(await live.waitForWorkspaceSave()) ||
          !live.getWorkspaceSnapshot().voiceLogs.some((log) => log.id === plan.id)
        )
          throw Error(
            "The change is visible locally but saving is unverified. Check storage before retrying."
          )
      }
      for (const op of effects) {
        try {
          if (op.tool === "navigate" || op.tool === "set_theme") {
            if (op.tool === "navigate") live.setView(op.view)
            else setTheme(op.theme)
            const applied = () =>
              op.tool === "navigate"
                ? latest.current.shop.view === op.view
                : latest.current.theme === op.theme
            for (let tries = 0; tries < 30 && !applied(); tries++)
              await new Promise((resolve) => setTimeout(resolve, 25))
            if (!applied())
              throw Error("Screen or theme could not be verified.")
            messages.push(
              op.tool === "navigate"
                ? "Opened " + op.view
                : "Theme set to " + op.theme
            )
          } else if (op.tool === "export_records") {
            downloadFile(
              new Blob([JSON.stringify(state[op.section] ?? [], null, 2)], {
                type: "application/json",
              }),
              op.section + ".json"
            )
            messages.push("Download requested for " + op.section)
          } else {
            const bill = state.invoices.find((i) => i.number === op.invoice)!
            if (op.mode === "email") {
              const draft = window.open(
                invoiceGmailUrl(bill, state.shop, bill.customerEmail!),
                "_blank"
              )
              if (!draft) throw Error("Allow pop-ups to open the Gmail draft.")
              draft.opener = null
              messages.push("Opened Gmail draft for " + bill.number)
            } else {
              ;(await invoicePdf(bill, state.shop)).save(bill.number + ".pdf")
              messages.push("PDF download requested for " + bill.number)
            }
          }
        } catch (error) {
          throw Error(
            [
              ...messages,
              error instanceof Error
                ? error.message
                : "Could not finish the last step.",
            ].join("\n")
          )
        }
      }
      reply(messages.join("\n"), "success")
    },
    [reply, setTheme]
  )

  const respond = React.useCallback(
    async (approve: boolean) => {
      if (!proposal || lock.current) return
      lock.current = true
      setProposal(null)
      setWorking(true)
      try {
        if (approve) await execute(proposal)
        else {
          memory.current = null
          reply("Cancelled. No changes saved.", "info")
        }
      } catch (error) {
        reply(
          error instanceof Error ? error.message : "Unable to save changes.",
          "error"
        )
      } finally {
        lock.current = false
        setWorking(false)
      }
    },
    [execute, proposal, reply]
  )

  const route = React.useCallback(
    async (text: string, parsed: ParsedCommand, original = text) => {
      if (lock.current) return true
      if (proposal) {
        const choice = confirmationWord(text)
        if (choice === undefined)
          reply("Say confirm or cancel for the displayed plan.", "info")
        else await respond(choice)
        return true
      }
      const snapshot = shop.getWorkspaceSnapshot()
      const previous = memory.current
      const context =
        previous &&
        previous.owner === shop.historyKey &&
        previous.cart === shop.state.activeOrderId &&
        previous.expires > Date.now()
          ? previous
          : null
      const quick = localPlan(text)
      if (
        !quick &&
        !context?.waiting &&
        (enabled === false || !needsPlanning(text, parsed))
      )
        return false
      const ctrl = new AbortController()
      request.current = ctrl
      lock.current = true
      setWorking(true)
      try {
        let steps = quick
        if (!steps) {
          const followUp =
            context?.waiting ||
            /\b(it|them|him|her|same|that|this|usko|isko|ise|wahi)\b|उसे|इसे|वही/i.test(
              text
            )
          const prior = followUp ? (context?.turns ?? []) : []
          const response = await fetch("/api/digi-ai/plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              screen: shop.view,
              transcript: text,
              previous: prior,
              records: voiceRecords(shop.state, [...prior, text].join(" ")),
            }),
            signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(41000)]),
          })
          const data = await response.json().catch(() => null)
          if (
            data?.configured === false ||
            (!shop.shared && (response.status === 401 || response.status === 403))
          ) {
            setEnabled(false)
            return false
          }
          if (!response.ok)
            throw Error(
              typeof data?.error === "string"
                ? data.error
                : "Planner access unavailable. Check your sign-in and provider settings."
            )
          steps = planSchema.parse(data.plan)
        }
        ctrl.signal.throwIfAborted()
        if (latest.current.shop.getWorkspaceSnapshot() !== snapshot)
          throw Error("Shop records changed. Repeat the request.")
        const clarification = steps.find((s) => s.tool === "clarify")
        memory.current = {
          owner: shop.historyKey,
          cart: shop.state.activeOrderId,
          expires: Date.now() + 180000,
          turns: [
            ...(context?.waiting ? context.turns : []),
            text,
            ...(clarification ? [clarification.question] : []),
          ].slice(-4),
          waiting: !!clarification,
        }
        if (clarification) {
          reply(clarification.question, "info")
          return true
        }
        if (!(await shop.waitForWorkspaceSave()))
          throw Error("Wait for the current shop changes to save.")
        ctrl.signal.throwIfAborted()
        const plan = {
          id: crypto.randomUUID(),
          source: text,
          original,
          steps,
          before: snapshot,
          expires: Date.now() + 90000,
          owner: shop.historyKey,
          revision: shop.getWorkspaceRevision(),
          preview: preparePlan(snapshot, steps),
        }
        if (steps.every(readOnly)) await execute(plan)
        else {
          setProposal(plan)
          reply("Review the proposed changes. Say confirm or cancel.", "info")
        }
        return true
      } catch (error) {
        if (!ctrl.signal.aborted)
          reply(
            error instanceof Error ? error.message : "Planning failed.",
            "error"
          )
        return true
      } finally {
        lock.current = false
        setWorking(false)
      }
    },
    [enabled, execute, proposal, reply, respond, shop]
  )
  return { route, working, proposal, respond, reset, enabled }
}
