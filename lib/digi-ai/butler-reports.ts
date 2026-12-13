import { intelligence } from "../digivoice/intelligence"
import { lowStock, available, stockValue } from "@/lib/digivoice/transactions"
import { invoiceDues, netInvoice } from "../digivoice/billing"
import {
  billedLine,
  customerKey,
  formatINR,
  lineCogsPaise,
  itemDiscountPaise,
  qtyLabel,
  topProducts,
} from "@/lib/digivoice/billing"
import { buildCustomerProfiles } from "@/lib/digivoice/customer-360"
import type { AppState, Order } from "@/lib/digivoice/types"
import { dateKeyInIst, salesForPeriod } from "./periods"
import type { ButlerRequest } from "./butler-knowledge"
import type { Localized } from "./butler-responses"

const sum = <T>(records: T[], value: (record: T) => number) =>
  records.reduce((total, record) => total + value(record), 0)
const money = formatINR
const dayMs = 86_400_000
const missingCost: Localized = [
  "Some purchase costs are missing. Add them before relying on this figure, sir.",
  "Kuch purchase costs darj nahi hain. Sahi hisaab ke liye pehle woh jodiye.",
  "कुछ खरीद लागतें दर्ज नहीं हैं। सही हिसाब के लिए पहले उन्हें जोड़िए।",
]

export function shopReports(
  request: ButlerRequest,
  state: AppState,
  now: number
) {
  const todayKey = dateKeyInIst(new Date(now))
  const isToday = (at: string) => dateKeyInIst(at) === todayKey
  const today = salesForPeriod(state.orders, "today", now)
  const yesterday = salesForPeriod(state.orders, "yesterday", now)
  const week = salesForPeriod(state.orders, "week", now)
  const month = salesForPeriod(state.orders, "month", now)
  const paidToday = state.payments.filter((payment) =>
    isToday(payment.createdAt)
  )
  const invoicesToday = state.invoices
    .map(netInvoice)
    .filter((invoice) => isToday(invoice.createdAt))
  const net = (orders: Order[]) =>
    sum(orders, (order) => order.subtotalPaise - order.discountPaise)
  const gross = (orders: Order[]) => sum(orders, (order) => order.totalPaise)
  const total = (amount: number) => money(amount)
  const cash = () =>
    money(
      sum(
        paidToday.filter((payment) => payment.method === "cash"),
        (payment) => payment.amountPaise
      )
    )
  const upi = () =>
    money(
      sum(
        paidToday.filter((payment) => payment.method === "upi"),
        (payment) => payment.amountPaise
      )
    )
  const names = (records: { name: string }[]) =>
    records.map((record) => record.name)
  const products = state.products.filter((product) => product.active)
  const profiles = () =>
    buildCustomerProfiles(
      state.invoices,
      state.payments,
      state.orders,
      state.customers
    )
  const rank = (entries: string[], labels: Localized) => ({
    text: labels.map(
      (label) => `${label} ${entries.length}.`
    ) as unknown as Localized,
    entries,
  })
  const result = (text: Localized, entries?: string[]) => ({ text, entries })
  const profit = (orders: Order[]) => {
    const costs = orders.flatMap((order) => order.items.map(lineCogsPaise))
    return costs.some((cost) => cost === null)
      ? null
      : net(orders) - sum(costs, (cost) => cost ?? 0)
  }
  switch (request.intent) {
    case "salesToday":
      return result([
        `Today's billed sales stand at ${total(gross(today))}, sir.`,
        `Aaj ${total(gross(today))} ki billing hui, sir.`,
        `आज ${total(gross(today))} की बिलिंग हुई, सर।`,
      ])
    case "salesYesterday":
      return result([
        `Yesterday's billed sales were ${total(gross(yesterday))}, sir.`,
        `Kal ${total(gross(yesterday))} ki billing hui thi.`,
        `कल ${total(gross(yesterday))} की बिलिंग हुई थी।`,
      ])
    case "salesWeek":
    case "weekPerformance":
      return result([
        `This week, ${week.length} sales were billed for ${total(gross(week))}, sir.`,
        `Is hafte ${week.length} bill bane, kul ${total(gross(week))} ke.`,
        `इस हफ़्ते ${week.length} बिल बने, कुल ${total(gross(week))} के।`,
      ])
    case "salesMonth":
      return result([
        `This month's sales after discounts and before tax stand at ${total(net(month))}.`,
        `Is mahine discount ke baad, tax se pehle ${total(net(month))} ki sale hui.`,
        `इस महीने छूट के बाद और कर से पहले ${total(net(month))} की बिक्री हुई।`,
      ])
    case "compareSales":
      return result([
        `Today is at ${total(gross(today))}, versus ${total(gross(yesterday))} yesterday.`,
        `Aaj ${total(gross(today))} ki billing hai, kal ${total(gross(yesterday))} thi.`,
        `आज ${total(gross(today))} की बिलिंग हुई। कल ${total(gross(yesterday))} हुई थी।`,
      ])
    case "summary":
      return result([
        `Today's billed sales are ${total(gross(today))} across ${today.length} bills. Recorded collections are ${money(sum(paidToday, (payment) => payment.amountPaise))}.`,
        `Aaj ${today.length} bill mein ${total(gross(today))} ki sale hui. ${money(sum(paidToday, (payment) => payment.amountPaise))} payment darj hai.`,
        `आज ${today.length} बिलों में ${total(gross(today))} की बिक्री हुई। ${money(sum(paidToday, (payment) => payment.amountPaise))} का भुगतान दर्ज है।`,
      ])
    case "earnings": {
      const grossProfit = profit(today)
      if (grossProfit === null) return result(missingCost)
      const expenses = sum(
        (state.expenses ?? []).filter((expense) => isToday(expense.at)),
        (expense) => expense.amountPaise
      )
      const waste = sum(
        (state.stockChanges ?? []).filter((c) => isToday(c.at)),
        (c) => c.lossPaise ?? 0
      )
      const earnings = money(grossProfit - expenses - waste)
      return result([
        `Today's gross profit less expenses and wastage is ${earnings}, sir.`,
        `Aaj gross profit se darj kharche ghata kar ${earnings} bache, sir.`,
        `आज सकल मुनाफ़े से दर्ज खर्च घटाने पर ${earnings} बचे, सर।`,
      ])
    }
    case "profitToday": {
      const amount = profit(today)
      if (amount === null) return result(missingCost)
      return result([
        `Today's gross profit before expenses is ${money(amount)}, sir.`,
        `Aaj kharche se pehle ${money(amount)} ka gross profit hai.`,
        `आज खर्च से पहले सकल मुनाफ़ा ${money(amount)} है।`,
      ])
    }
    case "averageBill": {
      const average = money(
        today.length ? Math.round(gross(today) / today.length) : 0
      )
      return result([
        `Today's average bill is ${average} across ${today.length} sales.`,
        `Aaj ${today.length} bills ka average ${average} hai.`,
        `आज ${today.length} बिलों की औसत रकम ${average} है।`,
      ])
    }
    case "gst": {
      const tax = money(sum(invoicesToday, (invoice) => invoice.taxPaise))
      return result([
        `Today's invoices show ${tax} in GST.`,
        `Aaj ke invoices mein ${tax} GST darj hai.`,
        `आज के बिलों में ${tax} जीएसटी दर्ज है।`,
      ])
    }
    case "dailyDiscount": {
      const amount = money(
        sum(invoicesToday, (invoice) => invoice.discountPaise)
      )
      return result([
        `Today's invoiced discounts total ${amount}.`,
        `Aaj bills par kul ${amount} discount diya.`,
        `आज बिलों पर कुल ${amount} की छूट दी गई।`,
      ])
    }
    case "billCount":
      return result([
        `You issued ${invoicesToday.length} invoices today, sir.`,
        `Aaj ${invoicesToday.length} invoices bane, sir.`,
        `आज ${invoicesToday.length} बिल बने, सर।`,
      ])
    case "collected": {
      const amount = money(sum(paidToday, (payment) => payment.amountPaise))
      return result([
        `Today's recorded collections total ${amount}, sir.`,
        `Aaj ${amount} payment darj hui, sir.`,
        `आज ${amount} का भुगतान दर्ज है, सर।`,
      ])
    }
    case "collectedByMethod":
    case "salesByMethod": {
      const other = money(
        sum(
          paidToday.filter(
            (payment) => !["cash", "upi"].includes(payment.method)
          ),
          (payment) => payment.amountPaise
        )
      )
      return result(
        [
          `Today's recorded collections are ${cash()} cash and ${upi()} UPI.`,
          `Aaj ${cash()} cash aur ${upi()} UPI darj hai.`,
          `आज ${cash()} नकद और ${upi()} यूपीआई दर्ज है।`,
        ],
        request.intent === "salesByMethod"
          ? ["Cash · " + cash(), "UPI · " + upi(), "Card and other · " + other]
          : undefined
      )
    }
    case "dailyCredit": {
      const dues = invoiceDues(state.invoices, state.payments)
      const amount = money(
        sum(invoicesToday, (i) => Math.max(0, dues.get(i.id)!))
      )
      return result([
        `Today's invoices have ${amount} unpaid after payments linked to those invoices.`,
        `Aaj ke bills par linked payments ke baad ${amount} baaki hai.`,
        `आज के बिलों में उनसे जुड़े भुगतान के बाद ${amount} शेष है।`,
      ])
    }
    case "visitors": {
      const count = new Set(
        invoicesToday.map((invoice) =>
          customerKey(invoice.customerName, invoice.customerPhone)
        )
      ).size
      return result([
        `Today's invoices cover ${count} distinct customers. The shop does not record visits separately.`,
        `Aaj ${count} alag customers ke bill bane. Visits alag se darj nahi hain.`,
        `आज ${count} अलग ग्राहकों के बिल बने। आने वालों का अलग रिकॉर्ड नहीं है।`,
      ])
    }
    case "busiest": {
      const counts = new Map<string, number>()
      for (const invoice of state.invoices) {
        const hour =
          new Intl.DateTimeFormat("en-GB", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          })
            .format(new Date(invoice.createdAt))
            .slice(0, 2) + ":00"
        counts.set(hour, (counts.get(hour) ?? 0) + 1)
      }
      const ordered = [...counts].sort((a, b) => b[1] - a[1])
      const first = ordered[0]
      if (!first) return null
      return result(
        [
          `The busiest billing hour starts at ${first[0]} IST, with ${first[1]} invoices on record.`,
          `${first[0]} IST se shuru hone wale ghante mein sabse zyada, ${first[1]} bill bane.`,
          `${first[0]} आईएसटी से शुरू होने वाले घंटे में सबसे ज़्यादा ${first[1]} बिल बने।`,
        ],
        ordered.map(([hour, count]) => `${hour} · ${count}`)
      )
    }
    case "topToday":
    case "fastSelling":
    case "topProducts": {
      const limit = Math.max(
        1,
        Math.min(100, Number(request.entities.limit ?? 5))
      )
      const periodOrders =
        request.intent === "topToday"
          ? today
          : request.intent === "fastSelling"
            ? week
            : state.orders
      const leaders = topProducts(periodOrders, "all", Number.MAX_SAFE_INTEGER)
        .sort((a, b) =>
          request.intent === "topProducts"
            ? b.revenuePaise - a.revenuePaise
            : b.orders - a.orders
        )
        .slice(0, request.intent === "topToday" ? 1 : limit)
      const first = leaders[0]
      if (!first) return null
      return result(
        request.intent === "topProducts"
          ? [
              `${first.name} leads by billed revenue at ${money(first.revenuePaise)}.`,
              `Billed revenue mein ${first.name} sabse aage hai, ${money(first.revenuePaise)}.`,
              `बिल की रकम में ${first.name} सबसे आगे है, ${money(first.revenuePaise)}।`,
            ]
          : [
              `${first.name} appeared on the most bills, ${first.orders} ${request.intent === "topToday" ? "today" : "this week"}.`,
              `${request.intent === "topToday" ? "Aaj" : "Is hafte"} ${first.name} sabse zyada, ${first.orders} bills mein tha.`,
              `${request.intent === "topToday" ? "आज" : "इस हफ़्ते"} ${first.name} सबसे ज़्यादा ${first.orders} बिलों में था।`,
            ],
        leaders.map(
          (row) => `${row.name} · ${money(row.revenuePaise)} · ${row.orders}`
        )
      )
    }
    case "topProfit": {
      const byProduct = new Map<string, { name: string; profit: number }>()
      for (const item of state.invoices
        .map(netInvoice)
        .flatMap((invoice) => invoice.items)) {
        const cost = lineCogsPaise(item)
        if (cost === null) return result(missingCost)
        const key = item.productId ?? item.name
        const profit =
          (byProduct.get(key)?.profit ?? 0) +
          item.lineTotalPaise -
          itemDiscountPaise(item, item.lineTotalPaise) -
          cost
        byProduct.set(key, { name: item.name, profit })
      }
      const first = [...byProduct.values()].sort(
        (a, b) => b.profit - a.profit
      )[0]
      return first
        ? result([
            `${first.name} leads with ${money(first.profit)} in recorded gross profit.`,
            `${first.name} par sabse zyada ${money(first.profit)} gross profit darj hai.`,
            `${first.name} का दर्ज सकल मुनाफ़ा सबसे ज़्यादा है, ${money(first.profit)}।`,
          ])
        : null
    }
    case "lowMargins":
      return rank(
        products
          .filter(
            (p) =>
              p.costPaise !== undefined &&
              p.pricePaise > 0 &&
              (p.pricePaise - p.costPaise) / p.pricePaise < 0.1
          )
          .map(
            (p) =>
              `${p.name} · ${(((p.pricePaise - p.costPaise!) / p.pricePaise) * 100).toFixed(1)}%`
          ),
        [
          "Products below 10% catalogue margin",
          "10% se kam catalogue margin wale products",
          "10% से कम सूचीबद्ध मार्जिन वाले सामान",
        ]
      )
    case "expiry": {
      const cutoff = dateKeyInIst(new Date(now + 7 * dayMs))
      const entries = products.flatMap((p) =>
        (p.batches ?? [])
          .filter((b) => b.quantity > 0 && b.expiry <= cutoff)
          .map(
            (b) =>
              p.name +
              " · " +
              b.code +
              " · " +
              qtyLabel(b.quantity, p.stockUnit) +
              " · " +
              b.expiry +
              (b.expiry <= todayKey ? " · blocked" : "")
          )
      )
      return rank(entries, [
        "Expired or expiring within seven days",
        "Expire ho chuke ya 7 din mein expire hone wale batches",
        "समाप्त या सात दिन में समाप्त होने वाले बैच",
      ])
    }
    case "stockValue": {
      const retail = sum(products, (p) => stockValue(p, false, todayKey) ?? 0)
      const values = products.map((p) => stockValue(p, true, todayKey))
      const missingCount = values.filter((v) => v === null).length
      const amount = money(sum(values, (v) => v ?? 0))
      if (missingCount > 0) {
        return result([
          `Retail inventory value is ${money(retail)}; recorded purchase cost is ${amount} (${missingCount} product${missingCount === 1 ? " is" : "s are"} missing purchase cost).`,
          `Retail stock value ${money(retail)} hai; darj purchase cost ${amount} hai (${missingCount} products ki purchase cost baaki hai).`,
          `खुदरा स्टॉक मूल्य ${money(retail)} है; दर्ज खरीद लागत ${amount} है (${missingCount} उत्पादों की खरीद लागत दर्ज नहीं है)।`,
        ])
      }
      return result([
        `Active inventory is worth ${amount} at recorded purchase cost (${money(retail)} at retail).`,
        `Khareed ke daam par active stock ki keemat ${amount} hai (retail ${money(retail)}).`,
        `दर्ज खरीद भाव पर सक्रिय स्टॉक की कीमत ${amount} है (खुदरा ${money(retail)})।`,
      ])
    }
    case "runOut": {
      const requested = request.entities.product?.trim()
      const intel = intelligence(state, todayKey)
      if (requested) {
        const lowerReq = requested.toLowerCase()
        const match = intel.forecast.find(
          (row) =>
            row.p.name.toLowerCase().includes(lowerReq) ||
            row.p.aliases.some((a) => a.toLowerCase().includes(lowerReq))
        )
        const prod = match?.p ?? state.products.find(
          (p) =>
            p.active &&
            (p.name.toLowerCase().includes(lowerReq) ||
              p.aliases.some((a) => a.toLowerCase().includes(lowerReq)))
        )
        if (!prod) return undefined
        const msg =
          match?.reason ??
          `${prod.name} has ${qtyLabel(available(prod), prod.stockUnit)} in stock with steady velocity.`
        return result([msg, msg, msg])
      }
      return rank(
        intel.forecast.map((f) => f.reason),
        [
          "Run-out forecast from recent sales",
          "Haliya sale ke hisaab se stock chalne ka andaza",
          "हाल की बिक्री के अनुसार स्टॉक खत्म होने का अनुमान",
        ]
      )
    }
    case "reorder":
      return rank(intelligence(state, todayKey).purchase, [
        "Recommended purchases",
        "Kharidne ki salah",
        "खरीद के सुझाव",
      ])
    case "lowStock":
    case "outOfStock": {
      const entries = products
        .filter((p) =>
          request.intent === "outOfStock" ? available(p) <= 0 : lowStock(p)
        )
        .sort((a, b) => available(a) - available(b))
        .map((p) => `${p.name} · ${qtyLabel(available(p), p.stockUnit)}`)
      return rank(
        entries,
        request.intent === "outOfStock"
          ? ["Out of stock", "Stock khatam", "स्टॉक खत्म"]
          : [
              "At or below the reorder threshold",
              "Reorder level par ya usse neeche",
              "दोबारा मँगाने की सीमा पर या उससे नीचे",
            ]
      )
    }
    case "slowSelling": {
      const recent = new Set(
        state.invoices
          .map(netInvoice)
          .filter(
            (invoice) => Date.parse(invoice.createdAt) >= now - 30 * dayMs
          )
          .flatMap((invoice) =>
            invoice.items.flatMap((item) => [
              item.productId,
              item.name.toLowerCase(),
            ])
          )
      )
      return rank(
        names(
          products.filter(
            (p) => !recent.has(p.id) && !recent.has(p.name.toLowerCase())
          )
        ),
        [
          "Products without a billed sale in 30 days",
          "30 din mein bill par nahi bike",
          "30 दिन में बिल पर नहीं बिके",
        ]
      )
    }
    case "stockChanges":
      return rank(
        (state.stockChanges ?? [])
          .filter((change) => isToday(change.at))
          .map(
            (change) =>
              `${change.product} · ${qtyLabel(change.before, change.unit)} → ${qtyLabel(change.after, change.unit)}`
          ),
        [
          "Stock adjustments logged today",
          "Aaj darj stock changes",
          "आज दर्ज स्टॉक बदलाव",
        ]
      )
    case "productList":
      return rank(
        products.map((p) => `${p.name} · ${money(p.pricePaise)}/${p.unit}`),
        [
          "Active products in the catalogue",
          "Catalogue mein active products",
          "सूची में सक्रिय सामान",
        ]
      )
    case "priceFilter": {
      const threshold =
        Number(request.entities.amount.replaceAll(",", "")) * 100
      return rank(
        products
          .filter((p) => p.pricePaise < threshold)
          .map((p) => `${p.name} · ${money(p.pricePaise)}/${p.unit}`),
        [
          `Products priced below ${money(threshold)} per sale unit`,
          `Bikri ki unit par ${money(threshold)} se kam daam wale products`,
          `प्रति बिक्री इकाई ${money(threshold)} से कम दाम वाला सामान`,
        ]
      )
    }
    case "brandFilter": {
      const brand = request.entities.brand.toLocaleLowerCase()
      return rank(
        names(
          products.filter(
            (p) =>
              p.name
                .toLocaleLowerCase()
                .split(/[^\p{L}\p{N}]+/u)
                .join(" ")
                .startsWith(brand + " ") || p.name.toLocaleLowerCase() === brand
          )
        ),
        [
          "Catalogue names matching the brand",
          "Brand naam se milte catalogue products",
          "ब्रांड के नाम से मेल खाता सूचीबद्ध सामान",
        ]
      )
    }
    case "regularCustomers":
      return rank(
        names(
          profiles()
            .filter((profile) => profile.invoiceCount >= 2)
            .sort((a, b) => b.invoiceCount - a.invoiceCount)
        ),
        [
          "Customers with at least two invoices",
          "Do ya zyada bill wale customers",
          "दो या ज़्यादा बिल वाले ग्राहक",
        ]
      )
    case "inactiveCustomers":
      return rank(
        names(
          profiles().filter(
            (profile) =>
              profile.lastPurchaseAt &&
              Date.parse(profile.lastPurchaseAt) < now - 30 * dayMs
          )
        ),
        [
          "Customers whose last billed purchase was over 30 days ago",
          "Jinki pichhli khareed 30 din se purani hai",
          "जिनकी पिछली बिल वाली खरीद 30 दिन से पुरानी है",
        ]
      )
    case "pendingPayments":
    case "contactDebtors":
    case "largestDue": {
      const entries = profiles().filter(
        (profile) => profile.outstandingPaise > 0
      )
      const first = entries[0]
      if (request.intent === "largestDue" && first)
        return result([
          `${first.name} has the highest outstanding balance, ${money(first.outstandingPaise)}.`,
          `${first.name} par sabse zyada ${money(first.outstandingPaise)} baaki hai.`,
          `${first.name} पर सबसे ज़्यादा ${money(first.outstandingPaise)} बकाया है।`,
        ])
      return rank(
        entries.map(
          (profile) => `${profile.name} · ${money(profile.outstandingPaise)}`
        ),
        [
          "Customers with outstanding balances",
          "Jin customers ka udhaar baaki hai",
          "बकाया रकम वाले ग्राहक",
        ]
      )
    }
    case "customerDiscountRank": {
      const first = profiles()
        .filter((profile) => profile.totalDiscountPaise > 0)
        .sort((a, b) => b.totalDiscountPaise - a.totalDiscountPaise)[0]
      return first
        ? result([
            `${first.name} received the most recorded discounts, ${money(first.totalDiscountPaise)}.`,
            `${first.name} ko sabse zyada ${money(first.totalDiscountPaise)} discount mila.`,
            `${first.name} को सबसे ज़्यादा ${money(first.totalDiscountPaise)} की छूट मिली।`,
          ])
        : null
    }
    default:
      return undefined
  }
}

export function orderProfit(order: Order) {
  const costs = order.items.map(lineCogsPaise)
  if (costs.some((cost) => cost === null)) return missingCost
  const amount = money(
    sum(order.items, (line) => billedLine({ ...line, taxPercent: 0 })) -
      sum(costs, (cost) => cost ?? 0)
  )
  return [
    `The gross profit on ${order.code} is ${amount} before expenses, sir.`,
    `${order.code} par kharche se pehle ${amount} gross profit hai.`,
    `${order.code} में खर्च से पहले ${amount} सकल मुनाफ़ा है।`,
  ] satisfies Localized
}
