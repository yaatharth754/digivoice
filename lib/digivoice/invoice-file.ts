import type { Invoice, Shop } from "./types"
import { dateTime, formatINR, itemDiscountPaise, qtyLabel, unitPriceLabel } from "./billing"

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export async function invoicePdf(invoice: Invoice, fallback: Shop) {
  const { jsPDF } = await import("jspdf")
  const pdf = new jsPDF()
  const shop = invoice.shop ?? fallback
  let y = 18
  // Browser text shaping preserves Devanagari names, ligatures and the rupee sign.
  const canvas = document.createElement("canvas")
  canvas.width = 1456
  canvas.height = 66
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("PDF rendering is unavailable in this browser.")
  function line(text: string, large = false) {
    if (!ctx || !text) return
    const font = large ? "bold 44px sans-serif" : "29px sans-serif"
    ctx.font = font
    const words = text.split(/\s+/)
    let current = ""
    function draw(value: string) {
      if (!ctx) return
      if (y > 276) {
        pdf.addPage()
        y = 18
      }
      ctx.fillStyle = "#fff"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = "#162d23"
      ctx.fillText(value, 0, 47, canvas.width)
      pdf.addImage(
        canvas.toDataURL("image/png"),
        "PNG",
        14,
        y,
        182,
        8.25,
        undefined,
        "FAST"
      )
      y += large ? 10 : 7
    }
    for (const word of words) {
      const next = current ? current + " " + word : word
      if (current && ctx.measureText(next).width > canvas.width) {
        draw(current)
        current = word
      } else current = next
    }
    if (current) draw(current)
  }
  line(shop.name, true)
  line(shop.address)
  line(
    [shop.email, shop.phone, shop.gstin && "GSTIN " + shop.gstin]
      .filter(Boolean)
      .join("  ·  ")
  )
  line("Tax invoice " + invoice.number, true)
  line(dateTime(invoice.createdAt))
  line("Billed to " + invoice.customerName)
  line(
    [invoice.customerPhone, invoice.customerEmail].filter(Boolean).join("  ·  ")
  )
  y += 4
  for (const item of invoice.items) {
    line(item.name)
    const discount = itemDiscountPaise(item, item.lineTotalPaise)
    line(
      `${qtyLabel(item.quantity, item.unit)} × ${unitPriceLabel(item.unitPricePaise, item.productUnit)}  =  ${formatINR(item.lineTotalPaise)}${discount ? "  ·  Discount " + formatINR(discount) : ""}`
    )
  }
  y += 4
  line("Subtotal  " + formatINR(invoice.subtotalPaise))
  line("Discount  " + formatINR(invoice.discountPaise))
  line(
    `${invoice.taxLabel} (${invoice.taxPercent}%)  ${formatINR(invoice.taxPaise)}`
  )
  line("Total  " + formatINR(invoice.totalPaise), true)
  return pdf
}
