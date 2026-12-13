import { detectLanguage } from "@/lib/digivoice/parser"

export type ButlerLanguage = "en" | "hinglish" | "hi"
export type Localized = readonly [
  english: string,
  hinglish: string,
  hindi: string,
]

export function localize(language: ButlerLanguage, values: Localized) {
  return values[language === "en" ? 0 : language === "hinglish" ? 1 : 2]
}

export function butlerLanguage(
  text: string,
  previous: ButlerLanguage = "hinglish"
): ButlerLanguage {
  if (
    /^(?:ok|yes|no|please|thanks|thank you|cash|upi|card|other|[\d., ₹]+)[.!?]*$/i.test(
      text.trim()
    )
  )
    return previous
  const language = detectLanguage(text)
  if (language === "Hindi") return "hi"
  if (
    language === "Hinglish" ||
    /\b(?:dikhao|batao|kholo|karo|kaisi|kaisa|ne|diye|yaad|namaste|udhaar|udhar)\b/i.test(
      text
    )
  )
    return "hinglish"
  return /[a-z]/i.test(text) ? "en" : previous
}

export type ButlerIssue = keyof typeof issues

const issues = {
  customerMissing: [
    "I couldn't find that customer, sir. Please try the full name or phone number.",
    "Sir, customer nahi mila. Poora naam ya phone number batayein.",
    "सर, ग्राहक नहीं मिला। पूरा नाम या फ़ोन नंबर बताइए।",
  ],
  customerAmbiguous: [
    "I found more than one customer. Please give me the full name or phone number.",
    "Sir, ek se zyada customer mile. Poora naam ya phone number batayein.",
    "एक से ज़्यादा ग्राहक मिले। कृपया पूरा नाम या फ़ोन नंबर बताइए।",
  ],
  productMissing: [
    "I couldn't find that product. Please use its catalogue name.",
    "Product nahi mila, sir. Catalogue wala naam batayein.",
    "सामान नहीं मिला, सर। सूची में दर्ज नाम बताइए।",
  ],
  productAmbiguous: [
    "Which product did you mean, sir? Please give the full name.",
    "Kaunsa product, sir? Poora naam batayein.",
    "कौन-सा सामान, सर? पूरा नाम बताइए।",
  ],
  insufficientStock: [
    "There isn't enough stock for that change. Please check the balance and try a smaller quantity.",
    "Stock kam hai, sir. Bacha hua stock dekhkar kam quantity batayein.",
    "इस बदलाव के लिए स्टॉक कम है। बची मात्रा देखकर कम मात्रा बताइए।",
  ],
  quantity: [
    "Please give a valid quantity and unit, sir.",
    "Sir, sahi quantity aur unit batayein.",
    "सर, सही मात्रा और इकाई बताइए।",
  ],
  discount: [
    "Please give a discount between 0 and 100 percent.",
    "Discount 0 se 100 percent ke beech batayein.",
    "छूट 0 से 100 प्रतिशत के बीच बताइए।",
  ],
  payment: [
    "I couldn't confirm that payment, sir. Check the outstanding amount and payment records before retrying.",
    "Sir, payment confirm nahi hua. Dobara karne se pehle udhaar aur payment records dekhein.",
    "सर, भुगतान की पुष्टि नहीं हुई। फिर कोशिश करने से पहले बकाया और भुगतान का रिकॉर्ड देखिए।",
  ],
  invoice: [
    "I couldn't complete the invoice request. Check the selected cart or invoice, then try again.",
    "Invoice ka kaam poora nahi hua. Cart ya invoice dekhkar dobara koshish karein.",
    "बिल का काम पूरा नहीं हुआ। चुना हुआ कार्ट या बिल देखकर फिर कोशिश कीजिए।",
  ],
  database: [
    "The shop records are unavailable. Please reconnect before trying again.",
    "Shop records abhi nahi khul rahe. Connection dekhkar dobara koshish karein.",
    "दुकान का रिकॉर्ड अभी नहीं खुल रहा। कनेक्शन देखकर फिर कोशिश कीजिए।",
  ],
  transcription: [
    "I couldn't catch that, sir. Please say it once more or type it.",
    "Sir, awaaz saaf nahi aayi. Phir se boliye ya type kijiye.",
    "सर, आवाज़ साफ़ नहीं आई। फिर से बोलिए या लिखिए।",
  ],
  network: [
    "The connection was interrupted. Check the shop records before trying again.",
    "Connection toot gaya. Dobara koshish karne se pehle shop records dekhein.",
    "कनेक्शन टूट गया। फिर कोशिश करने से पहले दुकान का रिकॉर्ड देखिए।",
  ],
  unauthorized: [
    "This action needs access to the signed-in shop. Please sign in and try again.",
    "Is kaam ke liye shop account mein sign in kijiye.",
    "इस काम के लिए दुकान के खाते में साइन इन कीजिए।",
  ],
  missing: [
    "I need one more detail, sir. Please include the name, quantity or amount in the request.",
    "Sir, ek detail aur chahiye. Naam, quantity ya amount ke saath batayein.",
    "सर, एक जानकारी और चाहिए। नाम, मात्रा या रकम के साथ बताइए।",
  ],
  unsupported: [
    "That operation is unavailable here, sir. Ask what DigiVoice can do for the available options.",
    "Yeh kaam yahan available nahi hai, sir. Options ke liye poochhiye, DigiVoice kya kar sakta hai?",
    "यह काम यहाँ उपलब्ध नहीं है, सर। विकल्प जानने के लिए पूछिए, डिजीवॉइस क्या कर सकता है?",
  ],
  noCart: [
    "Please open a cart first, sir.",
    "Pehle cart kholiye, sir.",
    "पहले कार्ट खोलिए, सर।",
  ],
  noInvoice: [
    "I couldn't find that invoice. Please give the invoice number or ask for the last bill.",
    "Invoice nahi mila, sir. Invoice number batayein ya aakhri bill maangiye.",
    "बिल नहीं मिला, सर। बिल नंबर बताइए या पिछला बिल माँगिए।",
  ],
  noRecords: [
    "There are no matching records, sir.",
    "Iske liye koi record nahi mila, sir.",
    "इसका कोई रिकॉर्ड नहीं मिला, सर।",
  ],
  conflict: [
    "The shop records changed while I was waiting. Please check them and ask again.",
    "Shop records badal gaye hain. Records dekhkar phir se boliye.",
    "दुकान का रिकॉर्ड बदल गया है। उसे देखकर फिर से कहिए।",
  ],
  expired: [
    "That reference has expired, sir. Please say the customer, product or invoice name again.",
    "Sir, pichhli baat ka reference expire ho gaya. Naam ya invoice number phir batayein.",
    "सर, पिछला संदर्भ अब उपलब्ध नहीं है। नाम या बिल नंबर फिर से बताइए।",
  ],
  cancelled: [
    "Very well, sir. I cancelled the request.",
    "Theek hai, sir. Request cancel kar di.",
    "ठीक है, सर। अनुरोध रद्द कर दिया।",
  ],
} satisfies Record<string, Localized>

export function butlerIssue(language: ButlerLanguage, issue: ButlerIssue) {
  return localize(language, issues[issue])
}

export function toolResult(
  language: ButlerLanguage,
  name: string,
  result: Record<string, unknown>
) {
  const value = (key: string) => String(result[key] ?? "")
  switch (name) {
    case "record_customer_payment":
      return localize(language, [
        `I've recorded ${value("amount")} from ${value("customer")}. The balance is ${value("outstandingAfter")}, sir.`,
        `${value("customer")} ka ${value("amount")} payment darj ho gaya. Ab ${value("outstandingAfter")} baaki hai.`,
        `${value("customer")} का ${value("amount")} भुगतान दर्ज है। अब ${value("outstandingAfter")} बाकी है।`,
      ])
    case "update_inventory":
      return localize(language, [
        `${value("product")} stock now stands at ${value("stockLabel")}, sir.`,
        `${value("product")} ka stock ab ${value("stockLabel")} hai, sir.`,
        `${value("product")} का स्टॉक अब ${value("stockLabel")} है, सर।`,
      ])
    case "generate_bill":
      return result.alreadyBilled
        ? localize(language, [
            `Invoice ${value("invoice")} is already on file, sir.`,
            `Invoice ${value("invoice")} pehle se darj hai, sir.`,
            `बिल ${value("invoice")} पहले से दर्ज है, सर।`,
          ])
        : localize(language, [
            `Invoice ${value("invoice")} is ready for ${value("customer")}, for ${value("total")}.`,
            `${value("customer")} ka ${value("total")} ka invoice ${value("invoice")} taiyaar hai.`,
            `${value("customer")} का ${value("total")} का बिल ${value("invoice")} तैयार है।`,
          ])
    case "add_priority_item":
      return localize(language, [
        `I've added “${value("title")}” to your task list, sir.`,
        `“${value("title")}” aapki kaam ki list mein jod diya hai, sir.`,
        `“${value("title")}” आपकी काम की सूची में जोड़ दिया है, सर।`,
      ])
    default:
      return null
  }
}

export function readToolResult(
  language: ButlerLanguage,
  name: string,
  result: Record<string, unknown>
): { message: string; entries?: string[] } {
  const value = (key: string) => String(result[key] ?? "")
  const nested = (key: string) => (result[key] ?? {}) as Record<string, unknown>
  const rows = (key: string) =>
    Array.isArray(result[key]) ? (result[key] as Record<string, unknown>[]) : []
  const formatRows = (key: string, ...fields: string[]) =>
    rows(key).map((row) =>
      fields
        .map((field) => row[field])
        .filter((value) => value !== undefined && value !== null)
        .join(" · ")
    )
  const reply = (text: Localized, entries?: string[]) => ({
    message: localize(language, text),
    entries,
  })
  switch (name) {
    case "get_today_sales":
      return reply([
        `Billed sales for the requested period total ${value("revenue")} across ${value("bills")} bills.`,
        `Is period mein ${value("bills")} bill bane, kul ${value("revenue")} ke.`,
        `इस अवधि में ${value("bills")} बिल बने, कुल ${value("revenue")} के।`,
      ])
    case "get_daily_profit":
      if (!result.complete)
        return reply([
          "Some purchase costs are missing, sir. Add them to calculate complete gross profit.",
          "Sir, kuch purchase costs darj nahi hain. Poore profit ke liye unhe jodiye.",
          "सर, कुछ खरीद लागतें दर्ज नहीं हैं। पूरा मुनाफ़ा निकालने के लिए उन्हें जोड़िए।",
        ])
      return reply([
        `Gross profit for the requested period is ${value("grossProfit")}, before expenses.`,
        `Is period mein kharche se pehle gross profit ${value("grossProfit")} hai.`,
        `इस अवधि में खर्च से पहले सकल मुनाफ़ा ${value("grossProfit")} है।`,
      ])
    case "get_inventory":
    case "get_low_stock_items": {
      const low = name === "get_low_stock_items"
      const count = value(low ? "count" : "matches")
      const entries = formatRows(
        low ? "items" : "products",
        "name",
        "stockLabel",
        "price"
      )
      if (entries.length === 1) {
        const first = rows(low ? "items" : "products")[0]
        return reply(
          [
            `${first.name} has ${first.stockLabel} in stock, sir.`,
            `${first.name} ka ${first.stockLabel} stock hai, sir.`,
            `${first.name} का ${first.stockLabel} स्टॉक है, सर।`,
          ],
          entries
        )
      }
      return reply(
        [
          `I found ${count} ${low ? "low-stock" : "matching"} products, sir.`,
          `Sir, ${count} ${low ? "kam stock wale" : "milte-julte"} products mile.`,
          `सर, ${count} ${low ? "कम स्टॉक वाले" : "मेल खाने वाले"} सामान मिले।`,
        ],
        entries
      )
    }
    case "get_customer_details":
    case "get_customer_outstanding": {
      const matches = rows("matches")
      const first = matches[0]
      const entries = formatRows(
        "matches",
        "name",
        "phone",
        "email",
        "outstanding"
      )
      if (!first) return { message: butlerIssue(language, "customerMissing") }
      if (result.ambiguous)
        return { message: butlerIssue(language, "customerAmbiguous"), entries }
      return reply(
        [
          `${first.name} has ${first.outstanding} outstanding, sir.`,
          `${first.name} ka ${first.outstanding} baaki hai, sir.`,
          `${first.name} पर ${first.outstanding} बकाया है, सर।`,
        ],
        entries
      )
    }
    case "get_pending_deliveries":
      return reply(
        [
          `${value("count")} pending deliveries are shown, sir.`,
          `${value("count")} pending deliveries dikh rahi hain, sir.`,
          `${value("count")} लंबित डिलीवरी दिख रही हैं, सर।`,
        ],
        formatRows("deliveries", "tracking", "customer", "status")
      )
    case "get_recent_transactions":
      return reply(
        [
          `I found ${value("count")} recent finalized transactions, sir.`,
          `${value("count")} haal ki pakki sales mili, sir.`,
          `हाल की ${value("count")} पूरी हुई बिक्री मिलीं, सर।`,
        ],
        formatRows("transactions", "invoice", "customer", "total")
      )
    case "get_priority_list":
      return reply(
        [
          `There are ${value("totalCarts")} open carts. I've listed the priority entries.`,
          `${value("totalCarts")} carts khule hain. Zaroori entries yahan hain.`,
          `${value("totalCarts")} कार्ट खुले हैं। प्राथमिकता वाली प्रविष्टियाँ यहाँ हैं।`,
        ],
        [
          ...formatRows("carts", "code", "customer", "priority"),
          ...formatRows("tasks", "title", "due"),
        ]
      )
    case "get_business_summary": {
      const today = nested("today")
      const dues = nested("dues")
      return reply([
        `Today's billed sales are ${today.revenue}. Customers have ${dues.total} outstanding.`,
        `Aaj ${today.revenue} ki billing hui. Customers par ${dues.total} baaki hai.`,
        `आज ${today.revenue} की बिलिंग हुई। ग्राहकों का ${dues.total} बकाया है।`,
      ])
    }
    default:
      return { message: butlerIssue(language, "unsupported") }
  }
}
