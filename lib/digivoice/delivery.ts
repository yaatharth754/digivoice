import type { EmailEvent } from "./types"

/** Read an exported SMTP delivery report and match it to the recorded outbound message. */
export function matchDeliveryReport(
  raw: string,
  invoiceId: string,
  events: EmailEvent[]
) {
  const source = raw.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ")
  const part = source
    .split(/^Content-Type: message\/delivery-status\b[^\n]*\n/im)[1]
    ?.split(/^--/m)[0]
  if (!part) return
  const envelope = /^Original-Envelope-Id:\s*(\S+)/im.exec(part)?.[1]
  const ids = [
    ...source.matchAll(/^(?:Original-)?Message-ID:[ \t]*(<[^>\n]+>)/gim),
  ].map((match) => match[1])
  for (const block of part.split(/\n\s*\n/)) {
    const recipient = /^Final-Recipient:[ \t]*rfc822;[ \t]*([^\s]+)/im
      .exec(block)?.[1]
      .toLowerCase()
    const action = /^Action:[ \t]*(delivered|failed)[ \t]*$/im
      .exec(block)?.[1]
      .toLowerCase()
    if (!recipient || !action) continue
    const sent = events.find(
      (e) =>
        e.invoiceId === invoiceId &&
        e.recipient.toLowerCase() === recipient &&
        e.status === "SENT" &&
        Boolean(e.providerId) &&
        (envelope === invoiceId || ids.includes(e.providerId!))
    )
    if (sent)
      return {
        sent,
        status:
          action === "delivered"
            ? ("DELIVERED" as const)
            : ("BOUNCED" as const),
        error:
          action === "failed"
            ? (/^Diagnostic-Code:[ \t]*(.+)$/im.exec(block)?.[1] ??
              "Recipient delivery failed.")
            : undefined,
      }
  }
}
