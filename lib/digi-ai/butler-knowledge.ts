/** Patterns are full utterances. Slots are resolved against current shop records before use. */
export const BUTLER_KNOWLEDGE = {
  customer: {
    openCart: [
      "Open a cart for {customer}",
      "Open cart for {customer}",
      "Create a cart for {customer}",
      "Start billing for {customer}",
      "Make a bill for {customer}",
      "Select {customer} and open his cart",
      "Select {customer} and open her cart",
      "Switch to {customer}",
      "Switch to {customer}'s cart",
      "Switch to cart {order}",
      "{customer} ke liye cart kholo",
      "{customer} ke naam se cart banao",
      "{customer} ki billing start karo",
      "{customer} ka naya bill banao",
      "{customer} ka cart kholo",
      "Open {customer}'s cart",
      "Open cart number {order}",
      "Open {order}",
      "{order} kholo",
      "{customer} का कार्ट खोलो",
    ],
    newCart: [
      "Create a new cart",
      "Make a new cart",
      "Start a new cart",
      "Create a new cart for {customer}",
      "Create a cart named {customer}",
      "Make a cart for {customer}",
      "Make a cart named {customer}",
      "{customer} ke liye naya cart banao",
    ],
    renameCart: [
      "Rename this cart to {customer}",
      "Rename the cart to {customer}",
      "Rename cart to {customer}",
      "Change the customer's name to {customer}",
      "Change customer name to {customer}",
      "Is cart ka naam {customer} rakho",
    ],
    customerPhone: [
      "Add a phone number to this customer",
      "Add phone number {phone} to this customer",
      "Set customer phone to {phone}",
      "Update customer phone to {phone}",
    ],
    customerEmail: [
      "Add a customer email",
      "Add email {email} to this customer",
      "Add {email} to this cart",
      "Set customer email to {email}",
    ],
    listCarts: [
      "Show all active carts",
      "Show active carts",
      "List active carts",
      "Saare active carts dikhao",
    ],
    selectCustomer: [
      "Select customer {customer}",
      "Change customer to {customer}",
      "Customer {customer} select karo",
    ],
    newCustomer: [
      "Add a new customer named {customer}",
      "Naya customer {customer} add karo",
    ],
    customerDetails: [
      "Find customer {customer}",
      "Show {customer}'s details",
      "{customer} ki details dikhao",
      "{customer} की जानकारी दिखाओ",
    ],
    lastOrder: [
      "Show {customer}'s last order",
      "{customer} ka pichhla order dikhao",
    ],
    repeatOrder: [
      "Repeat {customer}'s last order",
      "Repeat the previous order",
      "Repeat last order",
      "Duplicate {customer}'s last purchase into a new cart",
      "Duplicate {customer}'s previous purchase",
      "{customer} ka pichhla order repeat karo",
    ],
    history: [
      "Show {customer}'s purchase history",
      "{customer} ki purchase history dikhao",
    ],
    customerFavorites: [
      "Which products does {customer} buy most",
      "{customer} sabse zyada kya kharidte hain",
    ],
    customerOrderCount: [
      "How many orders has {customer} placed",
      "{customer} ke kitne order hain",
    ],
    inactiveCustomers: [
      "Find customers who haven't visited recently",
      "Kaun se customer kaafi din se nahi aaye",
    ],
    regularCustomers: ["Show my regular customers", "Regular customers dikhao"],
  },
  cart: {
    addDiscounted: [
      "Add {items} at {percent}% discount",
      "{items} {percent}% discount par jodo",
    ],
    add: [
      "Add another {items}",
      "Increase {items}",
      "Add {items} to {customer}'s cart",
      "Add {items} to {customer} cart",
      "{customer} ke cart mein {items} jodo",
      "Add {items} to the cart",
      "Add {items}",
      "{items} cart mein jodo",
      "{items} aur dalo",
      "{items} और जोड़ो",
      "{items} जोड़ो",
    ],
    remove: [
      "Remove {items} from {customer}'s cart",
      "Delete {items} from {customer}'s cart",
      "Remove {items} from {customer} cart",
      "Delete {items} from {customer} cart",
      "Reduce {items} from {customer}'s cart",
      "{customer} ke cart se {items} hatao",
      "Remove {items} from the cart",
      "Delete {items} from the cart",
      "Delete {items} from cart",
      "Reduce {product} by {quantity}",
      "Decrease {product} by {quantity}",
      "Remove {items}",
      "{items} cart se hatao",
      "{items} हटाओ",
    ],
    changeQuantity: [
      "Change {product} quantity to {quantity}",
      "Set {product} quantity to {quantity}",
      "Update {product} quantity to {quantity}",
      "Change {product} to {quantity}",
      "Set {product} to {quantity}",
      "{product} ki quantity {quantity} karo",
    ],
    followQuantity: [
      "Make it {quantity}",
      "Actually make it {quantity}",
      "Ise {quantity} kar do",
      "इसे {quantity} कर दो",
    ],
    multiplyQuantity: [
      "Double the {product} quantity",
      "Double {product}",
      "Double it",
      "Halve the {product} quantity",
      "Make {product} half",
      "Make it half",
      "Ise aadha kar do",
    ],
    showCart: [
      "Show my current cart",
      "Show this cart",
      "Show the cart",
      "Show cart",
      "What is in my cart",
      "Current cart dikhao",
      "Cart dikhao",
      "मौजूदा कार्ट दिखाओ",
    ],
    clearCart: [
      "Clear the cart",
      "Clear this cart",
      "Clear cart",
      "Empty this cart",
      "Empty the cart",
      "Cart khaali karo",
      "कार्ट खाली करो",
    ],
    holdCart: [
      "Hold this order",
      "Hold this cart",
      "Hold the cart",
      "Hold {customer}'s order",
      "{customer} ka order rok do",
    ],
    resumeCart: [
      "Resume this order",
      "Resume this cart",
      "Resume {customer}'s order",
      "Resume order",
    ],
    pendingCart: [
      "Mark this order pending",
      "Mark this cart pending",
      "Mark {customer}'s order pending",
      "Pending karo",
    ],
    urgentCart: [
      "Mark this order urgent",
      "Mark this cart urgent",
      "Mark {customer}'s order urgent",
      "{customer} ko urgent karo",
    ],
    readyCart: [
      "Mark this order ready",
      "Mark this cart ready",
      "Mark {customer}'s order ready",
      "{customer} ready karo",
    ],
    cancelCart: [
      "Remove {customer}'s cart",
      "Remove {customer}'s order",
      "Remove cart for {customer}",
      "Remove cart {order}",
      "Delete {customer}'s cart",
      "Delete {customer}'s order",
      "Delete cart for {customer}",
      "Delete cart {order}",
      "Cancel {customer}'s cart",
      "Cancel {customer}'s order",
      "Cancel cart for {customer}",
      "Cancel cart number {order}",
      "Cancel order {order}",
      "{customer} ka cart hatao",
      "{customer} ka cart delete karo",
      "{customer} ka cart cancel karo",
      "{customer} ka order cancel karo",
      "{customer} का कार्ट हटाओ",
      "Remove this cart",
      "Remove the cart",
      "Remove my cart",
      "Remove current cart",
      "Delete this cart",
      "Delete the cart",
      "Delete my cart",
      "Delete current cart",
      "Cancel this cart",
      "Cancel the cart",
      "Cancel my cart",
      "Cancel current cart",
      "Cancel this order",
      "Cancel the order",
      "Cancel my order",
      "Cart hatao",
      "Cart delete karo",
      "Cart cancel karo",
      "कार्ट हटाओ",
      "Remove {customer} cart",
      "Delete {customer} cart",
      "Cancel {customer} cart",
    ],
    undo: [
      "Undo",
      "Undo karo",
      "Undo the last operation",
      "Undo the last change",
      "Undo the last item",
      "Pichhla item undo karo",
      "वापस करो",
    ],
    redo: [
      "Redo",
      "Redo karo",
      "Redo the previous operation",
      "Redo the last operation",
      "Redo the last change",
    ],
    cartTotal: [
      "What's the total amount",
      "What's the total",
      "Cart ka total kitna hai",
      "कार्ट का कुल कितना है",
    ],
    cartCount: ["How many items are in the cart", "Cart mein kitne items hain"],
    namedCart: ["Show the cart for {customer}", "{customer} ka cart dikhao"],
    repeatItems: ["Add the same items again", "Wahi items phir se jodo"],
  },
  pricing: {
    lineDiscount: [
      "Give {percent}% discount on {product}",
      "Change {product} discount to {percent}%",
      "{product} par {percent}% discount do",
      "{product} पर {percent}% छूट दो",
    ],
    customerDiscount: [
      "Give {customer} {percent}% discount",
      "{customer} ko {percent}% discount do",
    ],
    clearDiscount: [
      "Remove discount from {product}",
      "{product} se discount hatao",
    ],
    flatDiscount: [
      "Give ₹{amount} off on this item",
      "Give ₹{amount} off on {product}",
      "Is item par ₹{amount} kam karo",
    ],
    billDiscount: [
      "Give {percent}% discount on the whole bill",
      "Poore bill par {percent}% discount do",
    ],
    discountedTotal: [
      "What's the final amount after discount",
      "Discount ke baad total kitna hai",
    ],
    dailyDiscount: [
      "How much discount did I give today",
      "Aaj kitna discount diya",
    ],
    lowMargins: [
      "Show products with low profit margins",
      "Kam margin wale products dikhao",
    ],
    orderProfit: [
      "What is my profit on this order",
      "Is order par kitna profit hai",
    ],
    customerDiscountRank: [
      "Which customer received the most discounts",
      "Sabse zyada discount kis customer ko mila",
    ],
  },
  invoices: {
    generateBill: [
      "Generate the bill",
      "Generate the bill for {customer}",
      "Generate the bill for order {order}",
      "Bill banao",
      "{customer} ka bill banao",
      "बिल बनाओ",
    ],
    finalBill: ["Show the final bill", "Final bill dikhao"],
    printBill: ["Print this bill", "Ye bill print karo"],
    downloadBills: [
      "Download today's invoices",
      "Aaj ke invoices download karo",
    ],
    findInvoice: [
      "Find invoice number {invoice}",
      "Invoice number {invoice} dikhao",
    ],
    lastBill: ["Show the last bill", "Aakhri bill dikhao"],
    cancelBill: ["Cancel this bill", "Ye bill cancel karo"],
    duplicateBill: [
      "Create a duplicate invoice copy",
      "Bill ki duplicate copy banao",
    ],
    sendBill: [
      "Send {customer} his bill",
      "Send {customer} her bill",
      "{customer} ko bill bhejo",
      "{customer} को बिल भेजो",
    ],
    billCount: ["How many bills did I generate today", "Aaj kitne bill bane"],
    cancelledBills: [
      "Show today's cancelled bills",
      "Aaj ke cancelled bill dikhao",
    ],
  },
  payments: {
    payment: [
      "{customer} paid ₹{amount}",
      "{customer} ne {amount} rupaye diye",
      "Record ₹{amount} {method} payment from {customer}",
      "{customer} paid through {method}",
      "{customer} ने {amount} रुपये दिए",
      "{customer} paid ₹{amount} through {method}",
    ],
    customerDue: [
      "How much does {customer} owe me",
      "Show {customer}'s udhaar",
      "{customer} ka kitna udhaar hai",
      "{customer} का कितना उधार है",
    ],
    pendingPayments: [
      "Show all pending payments",
      "Show outstanding customer balances",
      "Show outstanding balances",
      "Show balances",
      "Pending payments dikhao",
      "बकाया दिखाओ",
    ],
    largestDue: [
      "Who owes me the most money",
      "Sabse zyada udhaar kis par hai",
    ],
    dailyCredit: ["How much udhaar did I give today", "Aaj kitna udhaar diya"],
    overdue: [
      "Show customers with overdue payments",
      "Overdue customers dikhao",
    ],
    settle: [
      "{customer} cleared all his dues",
      "{customer} cleared all her dues",
      "{customer} ne saara udhaar chuka diya",
      "{customer} cleared all dues through {method}",
    ],
    paymentReminder: [
      "Send {customer} a payment reminder",
      "{customer} ko payment reminder bhejo",
    ],
    collected: [
      "How much money did I collect today",
      "Aaj kitni payment aayi",
      "आज कितना पैसा मिला",
    ],
    collectedByMethod: [
      "Show today's cash and UPI collections",
      "Aaj cash aur UPI kitna mila",
    ],
  },
  inventory: {
    stock: [
      "How much {product} is left",
      "Check {product} inventory",
      "{product} ka stock kitna hai",
      "{product} कितना बचा है",
    ],
    lowStock: ["Show low-stock products", "Low stock wale products dikhao"],
    outOfStock: [
      "Which products are out of stock",
      "Which products have no stock",
      "Show out-of-stock products",
      "Kaun se products ka stock khatam hai",
    ],
    stockAdd: [
      "Add {items} to inventory",
      "Add {items} to stock",
      "We received {items}",
      "{items} stock mein jodo",
      "{items} inventory mein jodo",
      "{items} स्टॉक में जोड़ो",
    ],
    stockRemove: [
      "Reduce {product} stock by {quantity}",
      "Reduce {items}",
      "{items} stock se ghatao",
    ],
    stockSet: [
      "Set {product} stock to {quantity}",
      "{product} ka stock {quantity} set karo",
    ],
    batchReceive: [
      "Register a new stock batch",
      "Register a new batch for {product}",
      "Add batch for {product}",
    ],
    waste: [
      "Record damaged stock",
      "Record expired stock",
      "Record wastage",
      "Record {quantity} damaged {product}",
      "Record {quantity} expired {product}",
      "Record {quantity} waste of {product}",
      "{quantity} {product} got damaged",
      "{quantity} {product} expired",
    ],
    expiry: [
      "Show products expiring soon",
      "Show products expiring this week",
      "Is hafte expire hone wale products dikhao",
      "Jaldi expire hone wale products dikhao",
    ],
    runOut: [
      "Predict which products will run out soon",
      "Which products will run out soon",
      "When will {product} finish",
      "{product} kab khatam hoga",
    ],
    fastSelling: [
      "Which products are selling fastest",
      "Sabse tez kaun se products bik rahe hain",
    ],
    slowSelling: [
      "Which products haven't sold recently",
      "Kaun se products kaafi din se nahi bike",
    ],
    stockChanges: ["Show today's stock changes", "Aaj ke stock changes dikhao"],
    minStock: [
      "Set minimum stock for {product} to {quantity}",
      "Set the minimum stock of {product} to {quantity}",
      "Set reorder level for {product} to {quantity}",
      "{product} ka minimum stock {quantity} rakho",
    ],
    reorder: [
      "Generate a reorder list",
      "Which products should I reorder",
      "What should I reorder today",
      "Aaj kya reorder karna chahiye",
    ],
    stockValue: [
      "Show inventory valuation",
      "Show total inventory value",
      "Stock ki kul keemat dikhao",
    ],
  },
  products: {
    addProduct: [
      "Add a new product to inventory",
      "Add a new product called {product}",
      "Naya product {product} add karo",
      "{product} नया सामान जोड़ो",
    ],
    price: [
      "What's the price of {product}",
      "{product} ka daam kya hai",
      "{product} का दाम क्या है",
    ],
    changePrice: [
      "Change the selling price of {product} to ₹{amount}",
      "Change the selling price of {product} to {amount}",
      "Change the selling price of {product}",
      "Change {product}'s price to ₹{amount}",
      "Change {product} price to ₹{amount}",
      "Change {product} price to {amount}",
      "Set {product} price to ₹{amount}",
      "{product} ka daam ₹{amount} karo",
    ],
    changeCost: [
      "Change {product} purchase cost to ₹{amount}",
      "Update {product} purchase price to ₹{amount}",
      "Update {product} purchase price to {amount}",
      "{product} ki khareed keemat ₹{amount} karo",
    ],
    renameProduct: [
      "Rename product {product} to {newName}",
      "Rename {product} to {newName}",
    ],
    changeCategory: [
      "Change {product} category to {category}",
      "Set {product} category to {category}",
    ],
    addAlias: [
      "Add alias {alias} to {product}",
      "Add {alias} as alias for {product}",
    ],
    activateProduct: [
      "Activate {product}",
      "Enable {product}",
    ],
    deactivateProduct: [
      "Deactivate {product}",
      "Disable {product}",
    ],
    deleteProduct: [
      "Delete this product",
      "Delete product {product}",
      "Remove {product} from the catalogue",
      "Remove product {product} from catalogue",
      "Ye product hatao",
    ],
    priceFilter: [
      "Find all products under ₹{amount}",
      "₹{amount} se kam daam wale products dikhao",
    ],
    brandFilter: [
      "Show all products from {brand}",
      "{brand} ke products dikhao",
    ],
    barcode: [
      "Update the barcode for {product} to {barcode}",
      "Update the barcode for {product}",
      "{product} ka barcode update karo",
      "{product} ka barcode {barcode} karo",
    ],
    productList: [
      "Show my complete product list",
      "Saare products dikhao",
      "सारा सामान दिखाओ",
    ],
  },
  analytics: {
    salesToday: [
      "How much did I sell today",
      "Aaj kitni sale hui",
      "आज कितनी बिक्री हुई",
    ],
    salesYesterday: ["What were yesterday's sales", "Kal kitni sale hui"],
    salesWeek: ["Show this week's sales", "Is hafte ki sale dikhao"],
    profitToday: ["How much profit did I make today", "Aaj kitna profit hua"],
    salesMonth: [
      "What is my total revenue this month",
      "Is mahine ki total sale kitni hai",
    ],
    topToday: ["Which product sold the most today", "Aaj sabse zyada kya bika"],
    topProducts: [
      "Show my top {limit} products",
      "What are my best-selling products",
      "Top {limit} products dikhao",
    ],
    topProfit: [
      "Which product generated the highest profit",
      "Sabse zyada profit kis product par hua",
    ],
    compareSales: [
      "Compare today's sales with yesterday",
      "Aaj aur kal ki sale compare karo",
    ],
    visitors: ["How many customers visited today", "Aaj kitne customer aaye"],
    averageBill: [
      "What was my average bill value",
      "Average bill kitne ka tha",
    ],
    busiest: ["Show my busiest hours", "Sabse busy time dikhao"],
    gst: ["How much GST did I collect", "Kitna GST collect hua"],
    salesByMethod: [
      "Show my sales by payment method",
      "Payment method ke hisaab se sale dikhao",
    ],
  },
  daily: {
    dashboard: ["Open today's dashboard", "Aaj ka dashboard kholo"],
    navigate: [
      "Navigate to the {section}",
      "Navigate to {section}",
      "Go to the {section}",
      "Go to {section}",
      "Open {section}",
      "Switch to {section}",
      "{section} kholo",
      "{section} dikhao",
      "{section} par jao",
    ],
    theme: [
      "Switch to {theme} mode",
      "Set theme to {theme}",
      "{theme} mode on karo",
      "Theme {theme} kar do",
    ],
    setOwner: [
      "Set my name to {customer}",
      "Change owner name to {customer}",
      "Mera naam {customer} rakho",
    ],
    expenses: [
      "Show today's expenses",
      "What are my expenses today",
      "Aaj ke kharche dikhao",
      "आज के खर्च दिखाओ",
    ],
    recordExpense: [
      "Add ₹{amount} as {expense} expense",
      "Record ₹{amount} {expense} expense",
      "₹{amount} ka {expense} kharcha likho",
      "₹{amount} का {expense} खर्च लिखो",
    ],
    drawer: [
      "How much cash should be in the drawer",
      "Show today's cash balance",
      "Galle mein kitna cash hona chahiye",
    ],
    close: [
      "Start today's closing",
      "Close today's accounts",
      "आज का हिसाब बंद करो",
      "Help me close the shop",
      "Aaj ka hisaab band karo",
    ],
    reconcile: [
      "Opening ₹{opening}, cash payouts ₹{payouts}, counted ₹{counted}",
      "Opening ₹{opening}, cash kharcha ₹{payouts}, galla ₹{counted}",
      "शुरुआती ₹{opening}, नकद खर्च ₹{payouts}, गिना ₹{counted}",
    ],
    summary: [
      "Show my daily summary",
      "Give me today's business summary",
      "Aaj ka hisaab dikhao",
      "आज का हिसाब दिखाओ",
    ],
    earnings: ["How much did I earn today", "Aaj kitni kamai hui"],
    exportDay: [
      "Export today's business data",
      "Aaj ka business data export karo",
    ],
    backup: ["Back up my shop data", "Dukaan ka backup lo"],
  },
  assistant: {
    greet: ["Good morning Digi", "Namaste Digi", "नमस्ते डिजी"],
    help: ["What can you do", "Tum kya kar sakte ho", "तुम क्या कर सकते हो"],
    contactDebtors: [
      "Which customers should I contact for pending payments",
      "Udhaar ke liye kin customers se baat karoon",
    ],
    productProfit: [
      "Am I making a profit on {product}",
      "{product} par munafa ho raha hai",
    ],
    supplierReminder: [
      "Remind me to pay a supplier tomorrow",
      "Kal supplier ko payment yaad dilana",
    ],
    weekPerformance: [
      "Explain my business performance this week",
      "Is hafte ka business kaisa raha",
    ],
  },
} as const

export type ButlerIntent = {
  [
    Category in keyof typeof BUTLER_KNOWLEDGE
  ]: keyof (typeof BUTLER_KNOWLEDGE)[Category]
}[keyof typeof BUTLER_KNOWLEDGE]

const numeric = "[+-]?(?:\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)"
const slotPatterns: Record<string, string> = {
  amount: numeric,
  opening: numeric,
  payouts: numeric,
  counted: numeric,
  percent: numeric,
  limit: "\\d+",
  quantity:
    "(?:\\d+(?:/\\d+)?(?:\\.\\d{1,3})?|[a-z\\u0900-\\u097F]+)(?:\\s+(?:kg|kgs|kilo|kilos|kilograms?|g|gm|gms|grams?|litre|litres|liter|liters|ltr|ml|pieces?|pcs?|dozens?|darjan|packets?|packs?|pkt|box(?:es)?|dabba|bundles?|gaddi|units?|किलो|किलोग्राम|ग्राम|लीटर|मिलीलीटर|पैकेट|दर्जन|पीस|डिब्बे|इकाई|यूनिट))?",
  method: "cash|upi|card|other|online|gpay|phonepe|paytm|नकद|यूपीआई|कार्ड",
  barcode: "\\d{8,14}",
  section: "dashboard|catalogue|catalog|inventory|invoices|bills|customers|settings|queue|counter|insights",
  theme: "dark|light|system",
  phone: "[+\\d][\\d\\s-]{7,18}",
  email: "[a-z0-9._%+-]+@[a-z0-9.-]+\\.[a-z]{2,}",
}

function pattern(example: string) {
  const parts = example.split(/\{(\w+)\}/)
  return new RegExp(
    "^" +
      parts
        .map((part, i) =>
          i % 2
            ? `(?<${part}>${slotPatterns[part] ?? ".+?"})`
            : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        )
        .join("") +
      "$",
    "iu"
  )
}

const rules = Object.entries(BUTLER_KNOWLEDGE)
  .flatMap(([category, definitions]) =>
    Object.entries(definitions).flatMap(([intent, examples]) =>
      examples.map((example: string) => ({
        category,
        intent: intent as ButlerIntent,
        example,
        match: pattern(example),
      }))
    )
  )
  .sort(
    (a, b) =>
      specificity(b.example) - specificity(a.example) ||
      (a.intent === "navigate" ? -1 : b.intent === "navigate" ? 1 : 0)
  )

function specificity(example: string) {
  return example.replace(/\{\w+\}/g, "").length
}

export function recognizeButler(text: string) {
  const clean = text
    .trim()
    .replace(/[.?!।]+$/, "")
    .replace(/[’‘]/g, "'")
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
    .replace(/\s+/g, " ")
  // Fold Latin accents only within cart syntax. Preserve the original name
  // when it matches a shop record, and keep the raw utterance in the transcript.
  const folded = clean
    .normalize("NFD")
    .replace(/([a-z])[\u0300-\u036f]+/gi, "$1")
    .normalize("NFC")
  const corrected = folded
    .replace(
      /^(?:open|opan) (?:a |the )?(?:cart|card|kard|guard) for (.+)$/i,
      "Open a cart for $1"
    )
    .replace(
      /^(.+) (ka|ke liye) (?:card|kard|guard) kholo$/i,
      "$1 $2 cart kholo"
    )
    .replace(/^open (.+)'s (?:card|kard|guard)$/i, "Open $1's cart")
  for (const rule of rules) {
    const match =
      rule.match.exec(clean) ??
      (rule.intent === "openCart" ? rule.match.exec(corrected) : null)
    if (!match) continue
    if (
      rule.intent === "cancelCart" &&
      /\bfrom\b/i.test(match.groups?.customer ?? "")
    )
      continue
    if (
      ["add", "remove"].includes(rule.intent) &&
      match.groups?.customer &&
      /^(?:the|this|my|a|an|that|current)$/i.test(match.groups.customer.trim())
    )
      continue
    return {
      category: rule.category,
      intent: rule.intent,
      entities: match.groups ?? {},
    }
  }
  return null
}

export type ButlerRequest = NonNullable<ReturnType<typeof recognizeButler>>
