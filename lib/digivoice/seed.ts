import {
  computeBill,
  dayKey,
  lineTotalPaise,
} from "@/lib/digivoice/billing"
import type {
  AppState,
  DailySalesPoint,
  EmailEvent,
  EmailStatus,
  Invoice,
  Order,
  OrderItem,
  Priority,
  PriorityTask,
  Product,
  Shop,
  Unit,
  VoiceCommandLog,
} from "@/lib/digivoice/types"

const NOW = new Date()

function at(daysAgo: number, hour: number, minute = 0) {
  const d = new Date(NOW)
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

function minutesAgo(minutes: number) {
  return new Date(NOW.getTime() - minutes * 60_000).toISOString()
}

const shop: Shop = {
  id: "shop-sharma",
  name: "Sharma Kirana Store",
  ownerName: "Ramesh Kumar",
  address: "12, MG Road, Jaipur, Rajasthan 302001",
  gstin: "08ABCDE1234F1Z5",
  phone: "+91 98290 44120",
  email: "sharmakirana@gmail.com",
  taxPercent: 5,
  taxLabel: "GST 5%",
  invoicePrefix: "INV",
  upiId: "sharmakirana@upi",
  avatarSeed: "Ramesh Kumar:3",
  avatarVariant: 3,
  notes: "Shop opens 7 AM – 10 PM. Home delivery within 3 km.",
}

function product(
  id: string,
  name: string,
  aliases: string[],
  category: string,
  priceRupees: number,
  unit: Unit,
  stock: number,
  stockUnit: Unit,
  hsn: string
): Product {
  return {
    id,
    name,
    aliases,
    category,
    pricePaise: Math.round(priceRupees * 100),
    unit,
    stock,
    stockUnit,
    hsn,
    active: true,
    createdVia: "seed",
  }
}

const products: Product[] = [
  product("p-basmati", "Basmati Rice", ["chawal", "rice", "बासमती चावल", "चावल", "basmati"], "Staples", 95, "kg", 48, "kg", "1006"),
  product("p-sona", "Sona Masoori Rice", ["sona rice", "sona chawal"], "Staples", 62, "kg", 36, "kg", "1006"),
  product("p-atta", "Aashirvaad Atta", ["atta", "flour", "gehu atta", "आटा", "गेहूं का आटा"], "Staples", 210, "packet", 22, "packet", "1101"),
  product("p-sugar", "Sugar", ["cheeni", "chini", "शक्कर", "चीनी"], "Staples", 46, "kg", 40, "kg", "1701"),
  product("p-toor", "Toor Dal", ["arhar dal", "tur dal", "dal", "तूर दाल", "अरहर दाल"], "Staples", 140, "kg", 28, "kg", "0713"),
  product("p-moong", "Moong Dal", ["moong", "green dal", "मूंग दाल"], "Staples", 132, "kg", 18, "kg", "0713"),
  product("p-chana", "Chana Dal", ["chana", "bengal gram", "चना दाल"], "Staples", 98, "kg", 24, "kg", "0713"),
  product("p-milk", "Amul Taaza Milk", ["milk", "doodh", "दूध", "amul milk", "amul"], "Dairy", 30, "packet", 54, "packet", "0401"),
  product("p-curd", "Amul Curd", ["curd", "dahi", "दही"], "Dairy", 45, "packet", 16, "packet", "0403"),
  product("p-paneer", "Fresh Paneer", ["paneer", "पनीर"], "Dairy", 95, "packet", 12, "packet", "0406"),
  product("p-butter", "Amul Butter", ["butter", "makhan", "मक्खन"], "Dairy", 56, "packet", 20, "packet", "0405"),
  product("p-oil", "Sunflower Oil", ["oil", "tel", "तेल", "sunflower"], "Staples", 135, "litre", 26, "litre", "1512"),
  product("p-mustard", "Mustard Oil", ["sarson tel", "mustard", "सरसों तेल"], "Staples", 160, "litre", 14, "litre", "1514"),
  product("p-tea", "Tata Tea Gold", ["tea", "chai", "chai patti", "चाय", "चाय पत्ती"], "Beverages", 220, "packet", 18, "packet", "0902"),
  product("p-coffee", "Nescafe Coffee", ["coffee", "nescafe", "कॉफी"], "Beverages", 180, "packet", 9, "packet", "2101"),
  product("p-salt", "Tata Salt", ["salt", "namak", "नमक"], "Staples", 25, "packet", 44, "packet", "2501"),
  product("p-haldi", "Turmeric Powder", ["haldi", "turmeric", "हल्दी"], "Staples", 70, "packet", 21, "packet", "0910"),
  product("p-mirch", "Red Chilli Powder", ["lal mirch", "mirch", "chilli", "लाल मिर्च"], "Staples", 85, "packet", 17, "packet", "0904"),
  product("p-dhaniya", "Coriander Powder", ["dhaniya", "coriander", "धनिया"], "Staples", 55, "packet", 15, "packet", "0909"),
  product("p-jeera", "Cumin Seeds", ["jeera", "cumin", "जीरा"], "Staples", 90, "packet", 11, "packet", "0909"),
  product("p-onion", "Onion", ["pyaz", "onion", "प्याज", "kanda"], "Vegetables", 35, "kg", 30, "kg", "0703"),
  product("p-potato", "Potato", ["aloo", "potato", "आलू"], "Vegetables", 28, "kg", 42, "kg", "0701"),
  product("p-tomato", "Tomato", ["tamatar", "tomato", "टमाटर"], "Vegetables", 40, "kg", 18, "kg", "0702"),
  product("p-gobhi", "Cauliflower", ["gobhi", "phool gobhi", "फूल गोभी"], "Vegetables", 45, "piece", 10, "piece", "0704"),
  product("p-mirchi", "Green Chilli", ["hari mirch", "green chilli", "हरी मिर्च"], "Vegetables", 20, "packet", 13, "packet", "0709"),
  product("p-banana", "Banana", ["kela", "banana", "केला"], "Fruits", 60, "dozen", 8, "dozen", "0803"),
  product("p-apple", "Apple", ["seb", "apple", "सेब"], "Fruits", 160, "kg", 7, "kg", "0808"),
  product("p-eggs", "Farm Eggs", ["eggs", "ande", "अंडे"], "Dairy", 84, "dozen", 15, "dozen", "0407"),
  product("p-bread", "Britannia Bread", ["bread", "double roti", "ब्रेड"], "Bakery", 40, "packet", 19, "packet", "1905"),
  product("p-biscuit", "Parle-G Biscuits", ["biscuit", "parle g", "बिस्किट"], "Snacks", 10, "packet", 62, "packet", "1905"),
  product("p-maggi", "Maggi Noodles", ["maggi", "noodles", "मैगी"], "Snacks", 14, "packet", 48, "packet", "1902"),
  product("p-chips", "Lays Chips", ["lays", "chips", "चिप्स"], "Snacks", 20, "packet", 35, "packet", "2005"),
  product("p-coke", "Coca-Cola", ["coke", "cola", "cold drink", "कोक"], "Beverages", 40, "packet", 24, "packet", "2202"),
  product("p-surf", "Surf Excel", ["surf", "detergent", "कपड़े धोने का पाउडर"], "Household", 135, "packet", 12, "packet", "3402"),
  product("p-soap", "Lifebuoy Soap", ["soap", "sabun", "साबुन"], "Personal Care", 45, "piece", 27, "piece", "3401"),
  product("p-colgate", "Colgate Toothpaste", ["colgate", "toothpaste", "मंजन"], "Personal Care", 95, "piece", 9, "piece", "3306"),
]

const productById = new Map(products.map((p) => [p.id, p]))

function item(
  productId: string,
  quantity: number,
  unit: Unit = productById.get(productId)?.unit ?? "piece",
  discountPercent = 0
): OrderItem {
  const p = productById.get(productId)
  if (!p) throw new Error(`Unknown seed product ${productId}`)
  return {
    id: `oi-${productId}-${Math.random().toString(36).slice(2, 7)}`,
    productId,
    name: p.name,
    quantity,
    unit,
    productUnit: p.unit,
    unitPricePaise: p.pricePaise,
    discountPercent,
    taxPercent: shop.taxPercent,
    lineTotalPaise: lineTotalPaise(quantity, unit, p.pricePaise, p.unit),
  }
}

function makeOrder(args: {
  id: string
  code: string
  customerName: string
  customerPhone?: string
  customerEmail?: string
  status: Order["status"]
  priority: Priority
  createdAt: string
  items: OrderItem[]
  notes?: string
}): Order {
  const bill = computeBill(args.items, shop.taxPercent)
  const finalized = args.status === "FINALIZED"
  return {
    id: args.id,
    code: args.code,
    customerName: args.customerName,
    customerPhone: args.customerPhone,
    customerEmail: args.customerEmail,
    status: args.status,
    priority: args.priority,
    items: args.items.map((line) => ({
      ...line,
      lineTotalPaise: lineTotalPaise(
        line.quantity,
        line.unit,
        line.unitPricePaise,
        line.productUnit
      ),
    })),
    ...bill,
    createdAt: args.createdAt,
    updatedAt: args.createdAt,
    finalizedAt: finalized ? args.createdAt : undefined,
    notes: args.notes,
    history: [],
  }
}

const activeOrders: Order[] = [
  makeOrder({
    id: "ord-ramesh",
    code: "ORD-1048",
    customerName: "Ramesh Verma",
    customerPhone: "+91 97850 11223",
    customerEmail: "ramesh.verma@example.com",
    status: "DRAFT",
    priority: "HIGH",
    createdAt: minutesAgo(14),
    items: [
      item("p-atta", 1, "packet"),
      item("p-basmati", 2, "kg"),
      item("p-toor", 1, "kg"),
      item("p-milk", 2, "packet"),
      item("p-salt", 1, "packet"),
    ],
    notes: "Customer is waiting. Add fresh coriander if available.",
  }),
  makeOrder({
    id: "ord-sunita",
    code: "ORD-1049",
    customerName: "Sunita Devi",
    customerPhone: "+91 94140 88217",
    status: "DRAFT",
    priority: "NORMAL",
    createdAt: minutesAgo(27),
    items: [
      item("p-sugar", 1, "kg"),
      item("p-tea", 1, "packet"),
      item("p-oil", 1, "litre"),
      item("p-banana", 1, "dozen"),
    ],
  }),
  makeOrder({
    id: "ord-imran",
    code: "ORD-1050",
    customerName: "Imran Khan",
    customerPhone: "+91 99280 77341",
    customerEmail: "imran.k@example.com",
    status: "ON_HOLD",
    priority: "URGENT",
    createdAt: minutesAgo(53),
    items: [
      item("p-paneer", 2, "packet"),
      item("p-butter", 1, "packet"),
      item("p-bread", 2, "packet"),
    ],
    notes: "Wants delivery by 6 PM. Payment pending.",
  }),
  makeOrder({
    id: "ord-kavita",
    code: "ORD-1051",
    customerName: "Kavita Sharma",
    customerPhone: "+91 90019 22874",
    status: "READY",
    priority: "HIGH",
    createdAt: minutesAgo(84),
    items: [
      item("p-milk", 4, "packet"),
      item("p-eggs", 1, "dozen"),
      item("p-bread", 1, "packet"),
      item("p-biscuit", 3, "packet"),
    ],
  }),
]

const finalizedSeeds: {
  order: Order
  emailStatus: EmailStatus
}[] = [
  {
    order: makeOrder({
      id: "ord-anil",
      code: "ORD-1042",
      customerName: "Anil Gupta",
      customerPhone: "+91 98290 55210",
      customerEmail: "anil.gupta@example.com",
      status: "FINALIZED",
      priority: "NORMAL",
      createdAt: at(0, 9, 10),
      items: [
        item("p-basmati", 5, "kg"),
        item("p-atta", 2, "packet"),
        item("p-oil", 2, "litre"),
        item("p-sugar", 2, "kg"),
      ],
    }),
    emailStatus: "DELIVERED",
  },
  {
    order: makeOrder({
      id: "ord-meena",
      code: "ORD-1043",
      customerName: "Meena Kumari",
      customerPhone: "+91 96600 41882",
      customerEmail: "meena.k@example.com",
      status: "FINALIZED",
      priority: "NORMAL",
      createdAt: at(0, 11, 5),
      items: [
        item("p-milk", 6, "packet"),
        item("p-curd", 2, "packet"),
        item("p-butter", 1, "packet"),
        item("p-eggs", 1, "dozen"),
      ],
    }),
    emailStatus: "SENT",
  },
  {
    order: makeOrder({
      id: "ord-rajesh",
      code: "ORD-1044",
      customerName: "Rajesh Singh",
      customerPhone: "+91 93400 77210",
      customerEmail: "rajesh.singh@example.com",
      status: "FINALIZED",
      priority: "HIGH",
      createdAt: at(1, 18, 40),
      items: [
        item("p-toor", 3, "kg"),
        item("p-moong", 2, "kg"),
        item("p-chana", 2, "kg"),
        item("p-haldi", 2, "packet"),
      ],
    }),
    emailStatus: "DELIVERED",
  },
  {
    order: makeOrder({
      id: "ord-farhan",
      code: "ORD-1045",
      customerName: "Farhan Ali",
      customerPhone: "+91 98280 69112",
      customerEmail: "farhan.ali@example.com",
      status: "FINALIZED",
      priority: "NORMAL",
      createdAt: at(1, 12, 15),
      items: [
        item("p-maggi", 12, "packet"),
        item("p-chips", 6, "packet"),
        item("p-coke", 4, "packet"),
        item("p-biscuit", 10, "packet"),
      ],
    }),
    emailStatus: "NOT_SENT",
  },
  {
    order: makeOrder({
      id: "ord-deepa",
      code: "ORD-1041",
      customerName: "Deepa Nair",
      customerPhone: "+91 99820 31004",
      customerEmail: "deepa.nair@example.com",
      status: "FINALIZED",
      priority: "NORMAL",
      createdAt: at(3, 17, 25),
      items: [
        item("p-onion", 3, "kg"),
        item("p-potato", 4, "kg"),
        item("p-tomato", 2, "kg"),
        item("p-gobhi", 2, "piece"),
      ],
    }),
    emailStatus: "DELIVERED",
  },
  {
    order: makeOrder({
      id: "ord-vikram",
      code: "ORD-1040",
      customerName: "Vikram Joshi",
      customerPhone: "+91 94140 20773",
      customerEmail: "vikram.j@example.com",
      status: "FINALIZED",
      priority: "LOW",
      createdAt: at(5, 10, 45),
      items: [
        item("p-surf", 2, "packet"),
        item("p-soap", 4, "piece"),
        item("p-colgate", 2, "piece"),
      ],
    }),
    emailStatus: "DELIVERED",
  },
  {
    order: makeOrder({
      id: "ord-neha",
      code: "ORD-1039",
      customerName: "Neha Agarwal",
      customerPhone: "+91 90019 55448",
      customerEmail: "neha.a@example.com",
      status: "FINALIZED",
      priority: "NORMAL",
      createdAt: at(8, 16, 20),
      items: [
        item("p-apple", 2, "kg"),
        item("p-banana", 2, "dozen"),
        item("p-milk", 3, "packet"),
      ],
    }),
    emailStatus: "DELIVERED",
  },
  {
    order: makeOrder({
      id: "ord-suresh",
      code: "ORD-1038",
      customerName: "Suresh Patel",
      customerPhone: "+91 98790 11008",
      customerEmail: "suresh.patel@example.com",
      status: "FINALIZED",
      priority: "NORMAL",
      createdAt: at(12, 11, 55),
      items: [
        item("p-mustard", 3, "litre"),
        item("p-coffee", 2, "packet"),
        item("p-tea", 2, "packet"),
      ],
    }),
    emailStatus: "DELIVERED",
  },
]

const invoiceCounters = new Map<string, number>()
const invoices: Invoice[] = []
const emailEvents: EmailEvent[] = []

for (const [index, seed] of finalizedSeeds.entries()) {
  const key = dayKey(seed.order.finalizedAt ?? seed.order.createdAt)
  const seq = (invoiceCounters.get(key) ?? 0) + 1
  invoiceCounters.set(key, seq)
  const number = `INV-${key.replaceAll("-", "")}-${String(seq).padStart(4, "0")}`
  const invoice: Invoice = {
    id: `inv-${index + 1}`,
    number,
    orderId: seed.order.id,
    customerName: seed.order.customerName,
    customerPhone: seed.order.customerPhone,
    customerEmail: seed.order.customerEmail,
    items: seed.order.items,
    subtotalPaise: seed.order.subtotalPaise,
    discountPaise: seed.order.discountPaise,
    taxPaise: seed.order.taxPaise,
    totalPaise: seed.order.totalPaise,
    taxLabel: shop.taxLabel,
    taxPercent: shop.taxPercent,
    createdAt: seed.order.finalizedAt ?? seed.order.createdAt,
    emailStatus: seed.emailStatus,
  }
  invoices.push(invoice)
  seed.order.invoiceId = invoice.id
  if (seed.emailStatus !== "NOT_SENT") {
    const atIso = new Date(
      new Date(invoice.createdAt).getTime() + 8 * 60_000
    ).toISOString()
    emailEvents.push({
      id: `em-${index + 1}`,
      invoiceId: invoice.id,
      recipient: seed.order.customerEmail ?? "customer@example.com",
      subject: `Invoice ${invoice.number} from ${shop.name}`,
      status: seed.emailStatus,
      providerId: `resend_${Math.random().toString(36).slice(2, 10)}`,
      at: atIso,
    })
  }
}

const orders = [...activeOrders, ...finalizedSeeds.map((entry) => entry.order)]

const tasks: PriorityTask[] = [
  {
    id: "task-1",
    title: "Call Gupta ji about 5 kg atta order",
    priority: "URGENT",
    done: false,
    dueLabel: "Today, 4:00 PM",
    createdAt: minutesAgo(48),
  },
  {
    id: "task-2",
    title: "Restock Amul milk — only 54 packs left",
    priority: "HIGH",
    done: false,
    dueLabel: "Before evening rush",
    createdAt: minutesAgo(95),
  },
  {
    id: "task-3",
    title: "Pay electricity bill",
    priority: "NORMAL",
    done: false,
    dueLabel: "Tomorrow",
    createdAt: at(1, 9, 0),
  },
  {
    id: "task-4",
    title: "Collect pending payment from Imran",
    priority: "HIGH",
    done: true,
    dueLabel: "Done today",
    createdAt: at(1, 10, 0),
  },
  {
    id: "task-5",
    title: "Reorder Maggi and Lays for weekend",
    priority: "LOW",
    done: false,
    dueLabel: "Friday",
    createdAt: at(2, 12, 0),
  },
]

function dailySalesSeed(): DailySalesPoint[] {
  let seed = 20261127
  const random = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return seed / 4_294_967_296
  }
  const out: DailySalesPoint[] = []
  for (let i = 179; i >= 0; i--) {
    const d = new Date(NOW)
    d.setDate(d.getDate() - i)
    const weekday = d.getDay()
    const weekend = weekday === 0 || weekday === 6
    const base = weekend ? 10_500 : 13_800
    const grocery = Math.round(base * 100 * (0.78 + random() * 0.28))
    const dairy = Math.round(2_350 * 100 * (0.72 + random() * 0.4))
    const household = Math.round(1_450 * 100 * (0.65 + random() * 0.5))
    out.push({
      date: dayKey(d),
      groceryPaise: grocery,
      dairyPaise: dairy,
      householdPaise: household,
      totalPaise: grocery + dairy + household,
      orders: 14 + Math.round(random() * 13),
    })
  }
  const today = out[out.length - 1]
  if (today) {
    const todayActual = orders
      .filter((order) => order.finalizedAt && dayKey(order.finalizedAt) === today.date)
      .reduce((sum, order) => sum + order.totalPaise, 0)
    if (todayActual > 0) {
      today.totalPaise = todayActual + Math.round(4_200 * 100)
      today.groceryPaise = Math.round(today.totalPaise * 0.62)
      today.dairyPaise = Math.round(today.totalPaise * 0.22)
      today.householdPaise =
        today.totalPaise - today.groceryPaise - today.dairyPaise
      today.orders = 9
    }
  }
  return out
}

const voiceLogs: VoiceCommandLog[] = [
  {
    id: "vc-seed-1",
    raw: "do kilo basmati chawal add karo",
    language: "Hinglish",
    intent: "ADD_ITEM",
    entities: { product: "Basmati Rice", quantity: 2, unit: "kg" },
    status: "SUCCESS",
    result: "Added 2 kg Basmati Rice to Ramesh Verma's cart.",
    confidence: 0.96,
    at: minutesAgo(24),
    orderId: "ord-ramesh",
  },
  {
    id: "vc-seed-2",
    raw: "aaj kitna becha?",
    language: "Hinglish",
    intent: "QUERY_SALES",
    entities: { period: "today", metric: "revenue" },
    status: "SUCCESS",
    result: "Today's finalized sales are shown from the ledger.",
    confidence: 0.94,
    at: minutesAgo(61),
  },
  {
    id: "vc-seed-3",
    raw: "mark Imran's order urgent",
    language: "English",
    intent: "SET_PRIORITY",
    entities: { customer: "Imran Khan", priority: "URGENT" },
    status: "SUCCESS",
    result: "Imran Khan's order marked URGENT.",
    confidence: 0.92,
    at: at(0, 9, 42),
    orderId: "ord-imran",
  },
]

export function createSeedState(): AppState {
  return {
    shop,
    products,
    orders,
    activeOrderId: "ord-ramesh",
    invoices,
    emailEvents,
    tasks,
    voiceLogs,
    dailySales: dailySalesSeed(),
  }
}
