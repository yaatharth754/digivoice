import nodemailer from "nodemailer"
import { ownerGuard } from "@/lib/server/owner"
import { shopDatabase } from "@/lib/server/workspace"

export async function POST(request: Request) {
  const denied = ownerGuard(request)
  if (denied) return denied
  const {
    SMTP_HOST,
    SMTP_PORT = "465",
    SMTP_USER,
    SMTP_PASSWORD,
    SMTP_FROM,
  } = process.env
  if (!SMTP_HOST || !SMTP_FROM || !process.env.DATABASE_URL)
    return Response.json(
      { error: "Configure SMTP and shared storage first." },
      { status: 503 }
    )
  const { invoiceId, number, recipient, attachment } = await request.json()
  if (
    typeof recipient !== "string" ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient) ||
    typeof invoiceId !== "string" ||
    typeof number !== "string" ||
    !/^[\p{L}\p{N}_-]{1,100}$/u.test(number) ||
    typeof attachment !== "string" ||
    attachment.length > 4_000_000 ||
    !attachment.startsWith("JVBERi0")
  ) {
    return Response.json(
      { error: "Invalid invoice, address or PDF attachment." },
      { status: 400 }
    )
  }
  const sql = await shopDatabase()
  const [saved] = await sql`SELECT 1 FROM digivoice_workspace w,
    jsonb_array_elements(w.snapshot->'invoices') i
    WHERE w.id = 1 AND i->>'id' = ${invoiceId} AND i->>'number' = ${number}`
  if (!saved)
    return Response.json(
      { error: "Wait for the invoice to save before sending." },
      { status: 409 }
    )
  const address = recipient.toLowerCase()
  const claimed =
    await sql`INSERT INTO digivoice_mail (invoice, recipient) VALUES (${invoiceId}, ${address})
    ON CONFLICT DO NOTHING RETURNING invoice`
  if (!claimed.length) {
    const [prior] =
      await sql`SELECT provider_id FROM digivoice_mail WHERE invoice=${invoiceId} AND recipient=${address}`
    return prior?.provider_id
      ? Response.json({ providerId: prior.provider_id })
      : Response.json(
          {
            error: "A send is pending. Check the mailbox before retrying.",
            pending: true,
          },
          { status: 409 }
        )
  }
  const mailer = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: SMTP_PORT === "465",
    requireTLS: SMTP_PORT !== "465",
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
    connectionTimeout: 8000,
    socketTimeout: 15000,
  })
  try {
    const sent = await mailer.sendMail({
      from: SMTP_FROM,
      to: address,
      subject: `Invoice ${number}`,
      dsn: {
        id: invoiceId,
        return: "headers",
        notify: ["success", "failure"],
        recipient: address,
      },
      text: `Please find your invoice ${number} attached.`,
      attachments: [
        {
          filename: number + ".pdf",
          content: Buffer.from(attachment, "base64"),
          contentType: "application/pdf",
        },
      ],
    })
    await sql`UPDATE digivoice_mail SET provider_id=${sent.messageId} WHERE invoice=${invoiceId} AND recipient=${address}`
    return Response.json({ providerId: sent.messageId })
  } catch (error) {
    const failure = error as { code?: string; responseCode?: number }
    if (
      failure.code === "EAUTH" ||
      failure.code === "ECONNECTION" ||
      failure.responseCode
    ) {
      await sql`DELETE FROM digivoice_mail WHERE invoice=${invoiceId} AND recipient=${address} AND provider_id IS NULL`
      return Response.json(
        {
          error:
            "SMTP rejected the message. Check the recipient and mailbox settings.",
        },
        { status: 502 }
      )
    }
    return Response.json(
      {
        error: "SMTP outcome unknown. Check the sending mailbox.",
        pending: true,
      },
      { status: 502 }
    )
  }
}
