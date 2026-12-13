// Explicitly invoked, proposal-only benchmark. Uses synthetic records and real provider quotas.
import { providers, requestPlan } from "../lib/server/voice-provider"
import { relevantTools, voiceRecords } from "../lib/digi-ai/voice-retrieval"
import { createSeedState } from "../lib/digivoice/seed"
import type { Operation } from "../lib/digi-ai/voice-tools"

const cases: [string, (plan: Operation[]) => boolean][] = [
  [
    "Switch to dark mode",
    ([op]) => op?.tool === "set_theme" && op.theme === "dark",
  ],
  ["काउंटर खोलो", ([op]) => op?.tool === "navigate" && op.view === "counter"],
  [
    "Inventory mein 2 kg basmati rice badha do",
    ([op]) =>
      op?.tool === "stock" &&
      op.mode === "add" &&
      op.quantity === 2 &&
      op.unit === "kg",
  ],
  ["Add a new item in inventory", ([op]) => op?.tool === "clarify"],
  [
    "Create a new cart for Maya and add 2 kg Basmati Rice",
    ([cart, item]) =>
      cart?.tool === "open_cart" &&
      cart.customer === "Maya" &&
      cart.create &&
      item?.tool === "cart_item" &&
      item.quantity === 2 &&
      item.mode === "add",
  ],
  [
    "Show outstanding customer balances",
    ([op]) => op?.tool === "report" && op.topic === "dues",
  ],
]
const state = createSeedState()
const available = providers()
if (!available.length) console.log("No live provider configured.")
for (const provider of available) {
  let correct = 0
  const started = Date.now()
  for (const [transcript, accept] of cases) {
    try {
      const result = await requestPlan(
        provider,
        JSON.stringify({
          transcript,
          screen: "dashboard",
          records: voiceRecords(state, transcript),
          previous: [],
        }),
        relevantTools(transcript),
        new AbortController().signal
      )
      if (accept(result.plan)) correct++
      else
        console.log(
          provider,
          "Mismatch:",
          transcript,
          result.plan.map((step) => step.tool)
        )
    } catch {
      console.log(provider, "Request failed:", transcript)
    }
  }
  console.log(provider, {
    correct,
    total: cases.length,
    averageMs: Math.round((Date.now() - started) / cases.length),
  })
  if (correct !== cases.length) process.exitCode = 1
}
