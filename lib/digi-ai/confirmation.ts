import { formatINR, formatQty, UNIT_META } from "@/lib/digivoice/billing"
import type { AppState } from "@/lib/digivoice/types"
import {
  orderLabel,
  resolveCustomer,
  resolveOrder,
  resolveProduct,
} from "@/lib/digi-ai/resolve"
import { isToolName, isWriteTool } from "@/lib/digi-ai/tool-schemas"
import type { ToolProposal } from "@/lib/digi-ai/types"

export interface ProposalCopy {
  title: string
  description: string
  details: { label: string; value: string }[]
  confirmLabel: string
  destructive: boolean
  problem?: string
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function numberValue(value: unknown) {
  const result =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN
  return Number.isFinite(result) ? result : undefined
}

function priorityLabel(value: unknown) {
  const result = text(value).toUpperCase()
  return ["LOW", "NORMAL", "HIGH", "URGENT"].includes(result) ? result : "NORMAL"
}

function methodLabel(value: unknown) {
  const result = text(value).toLowerCase()
  return ["cash", "upi", "card", "other"].includes(result)
    ? result.toUpperCase()
    : "CASH"
}

export function isSensitiveTool(name: string) {
  return isToolName(name) && isWriteTool(name)
}

/**
 * A human-readable preview for the confirmation card. This never executes the
 * tool; the authenticated backend validates the same arguments again.
 */
export function describeProposal(
  proposal: ToolProposal,
  state: AppState
): ProposalCopy {
  const args = proposal.arguments ?? {}

  if (proposal.name === "add_priority_item") {
    const title = text(args.title)
    return {
      title: "Add to priority list?",
      description: "This adds a task to the shop priority list.",
      details: [
        { label: "Task", value: title || "Missing title" },
        { label: "Priority", value: priorityLabel(args.priority) },
        ...(text(args.due_label)
          ? [{ label: "When", value: text(args.due_label) }]
          : []),
      ],
      confirmLabel: "Add task",
      destructive: false,
      problem: title ? undefined : "The task needs a title.",
    }
  }

  if (proposal.name === "update_inventory") {
    const product = resolveProduct(state, text(args.product))
    const quantity = numberValue(args.quantity)
    const mode = ["set", "add", "remove"].includes(text(args.mode))
      ? text(args.mode)
      : "set"
    if (!product.ok) {
      return {
        title: "Update stock?",
        description: product.message,
        details: [],
        confirmLabel: "Update stock",
        destructive: false,
        problem: product.message,
      }
    }
    const current = product.value.stock
    const next =
      quantity === undefined
        ? undefined
        : mode === "add"
          ? current + quantity
          : mode === "remove"
            ? current - quantity
            : quantity
    return {
      title: `Update ${product.value.name} stock?`,
      description:
        mode === "add"
          ? "This adds stock to the product."
          : mode === "remove"
            ? "This reduces stock for the product."
            : "This sets the product's shelf stock.",
      details: [
        {
          label: "Current",
          value: `${formatQty(current)} ${UNIT_META[product.value.stockUnit].short}`,
        },
        {
          label: "New",
          value:
            next === undefined
              ? "Missing quantity"
              : `${formatQty(Math.max(0, next))} ${UNIT_META[product.value.stockUnit].short}`,
        },
      ],
      confirmLabel: "Update stock",
      destructive: mode === "remove",
      problem:
        quantity === undefined
          ? "Enter a stock quantity."
          : next !== undefined && next < 0
            ? "That would make stock negative."
            : undefined,
    }
  }

  if (proposal.name === "generate_bill") {
    const order = resolveOrder(state, text(args.order) || undefined)
    if (!order.ok) {
      return {
        title: "Generate bill?",
        description: order.message,
        details: [],
        confirmLabel: "Generate bill",
        destructive: false,
        problem: order.message,
      }
    }
    const existing = state.invoices.find(
      (invoice) => invoice.orderId === order.value.id
    )
    return {
      title: existing ? `Invoice ${existing.number} already exists` : "Generate bill?",
      description: existing
        ? "This order is already billed. No new invoice will be created."
        : "This locks the order and creates an immutable invoice.",
      details: [
        { label: "Order", value: orderLabel(order.value) },
        { label: "Items", value: String(order.value.items.length) },
        { label: "Total", value: formatINR(order.value.totalPaise) },
      ],
      confirmLabel: existing ? "View status" : "Generate invoice",
      destructive: false,
      problem:
        existing || order.value.status === "READY"
          ? undefined
          : "Mark the order ready before generating an invoice.",
    }
  }

  if (proposal.name === "create_delivery") {
    const order = resolveOrder(state, text(args.order) || undefined)
    if (!order.ok) {
      return {
        title: "Create delivery?",
        description: order.message,
        details: [],
        confirmLabel: "Create delivery",
        destructive: false,
        problem: order.message,
      }
    }
    return {
      title: "Create delivery tracking?",
      description: "This opens a tracked delivery for a finalized order.",
      details: [
        { label: "Order", value: orderLabel(order.value) },
        {
          label: "Status",
          value: order.value.status === "FINALIZED" ? "Ready to dispatch" : "Not finalized",
        },
      ],
      confirmLabel: "Create tracking",
      destructive: false,
      problem:
        order.value.status === "FINALIZED"
          ? undefined
          : "Finalize the bill before creating a delivery.",
    }
  }

  if (proposal.name === "update_delivery_status") {
    const tracking = text(args.tracking)
    const to = text(args.to)
    return {
      title: `Move delivery to ${to || "next status"}?`,
      description: "This appends a status event to the delivery history.",
      details: [
        { label: "Tracking", value: tracking || "Missing tracking number" },
        { label: "New status", value: to || "Missing status" },
      ],
      confirmLabel: "Update delivery",
      destructive: to === "Cancelled" || to === "Failed",
      problem: tracking && to ? undefined : "The tracking number and status are required.",
    }
  }

  if (proposal.name === "record_customer_payment") {
    const amountRupees = numberValue(args.amount_rupees)
    const customer = resolveCustomer(
      state,
      text(args.customer),
      text(args.phone) || undefined
    )
    if (!customer.ok) {
      return {
        title: "Record payment?",
        description: customer.message,
        details: [],
        confirmLabel: "Record payment",
        destructive: false,
        problem: customer.message,
      }
    }
    const amountPaise =
      amountRupees === undefined ? undefined : Math.round(amountRupees * 100)
    return {
      title: `Record ${amountPaise === undefined ? "payment" : formatINR(amountPaise)}?`,
      description: "This records money received from the customer.",
      details: [
        { label: "Customer", value: customer.value.name },
        {
          label: "Outstanding",
          value: formatINR(Math.max(0, customer.value.outstandingPaise)),
        },
        {
          label: "After",
          value:
            amountPaise === undefined
              ? "Missing amount"
              : formatINR(
                  Math.max(0, customer.value.outstandingPaise - amountPaise)
                ),
        },
        { label: "Method", value: methodLabel(args.method) },
      ],
      confirmLabel: "Record payment",
      destructive: false,
      problem:
        amountPaise === undefined
          ? "Enter the amount received."
          : amountPaise > customer.value.outstandingPaise
            ? "The amount is more than this customer owes."
            : customer.value.outstandingPaise <= 0
              ? "This customer has nothing outstanding."
              : undefined,
    }
  }

  return {
    title: isSensitiveTool(proposal.name)
      ? `Run ${proposal.name}?`
      : `Check ${proposal.name}?`,
    description: "This action will run against your saved shop records.",
    details: [],
    confirmLabel: "Continue",
    destructive: false,
    problem: isSensitiveTool(proposal.name)
      ? undefined
      : "This action is not part of the approved tools.",
  }
}
