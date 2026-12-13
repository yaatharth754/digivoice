import { dateTime, formatINR, qtyLabel } from "./billing"
import type { Invoice, Shop } from "./types"

export function invoiceGmailUrl(
  invoice: Invoice,
  fallback: Shop,
  address: string
) {
  const recipient = address.trim()
  if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(recipient)) {
    throw new Error("Enter a valid customer email address.")
  }

  const shop = invoice.shop ?? fallback
  const items = invoice.items
    .slice(0, 12)
    .map(
      (item) =>
        `${item.name} × ${qtyLabel(item.quantity, item.unit)} — ${formatINR(item.lineTotalPaise)}`
    )
  const body = [
    `Hi ${invoice.customerName},`,
    "",
    `Here are the details of your invoice ${invoice.number} from ${shop.name}.`,
    `Date: ${dateTime(invoice.createdAt)}`,
    "",
    ...items,
    ...(invoice.items.length > items.length
      ? ["See the PDF for the complete item list."]
      : []),
    "",
    `Subtotal: ${formatINR(invoice.subtotalPaise)}`,
    `Discount: ${formatINR(invoice.discountPaise)}`,
    `${invoice.taxLabel}: ${formatINR(invoice.taxPaise)}`,
    `Invoice total: ${formatINR(invoice.totalPaise)}`,
    ...(shop.upiId ? [`UPI: ${shop.upiId}`] : []),
    "",
    "Thank you,",
    shop.name,
  ].join("\n")

  const url = new URL("https://mail.google.com/mail/")
  url.search = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: recipient,
    su: `Invoice ${invoice.number} from ${shop.name}`,
    body,
  }).toString()
  return url.toString()
}
