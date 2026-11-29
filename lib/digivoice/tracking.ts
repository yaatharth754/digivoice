export const deliverySteps = [
  "Placed",
  "Processing",
  "Dispatched",
  "Out for delivery",
  "Delivered",
] as const
export type DeliveryStatus =
  (typeof deliverySteps)[number] | "Failed" | "Cancelled"
export interface DeliveryRecord {
  tracking: string
  order_id: string
  history: { status: DeliveryStatus; at: string }[]
}
export function nextStatuses(status: DeliveryStatus): DeliveryStatus[] {
  switch (status) {
    case "Placed":
      return ["Processing", "Cancelled"]
    case "Processing":
      return ["Dispatched", "Cancelled"]
    case "Dispatched":
      return ["Out for delivery", "Failed"]
    case "Out for delivery":
      return ["Delivered", "Failed"]
    case "Failed":
      return ["Processing", "Cancelled"]
    default:
      return []
  }
}
