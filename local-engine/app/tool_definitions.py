"""Allowlisted business tools proposed to the model.

The local engine never executes these. The authenticated Next.js backend
validates the same names and arguments with Zod before touching Supabase.
"""

from __future__ import annotations

from typing import Any

PERIOD = {
    "type": "string",
    "enum": ["today", "yesterday", "week", "month", "all"],
    "description": "Reporting period. Default today.",
}

TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_today_sales",
            "description": "Finalized sales and bill count for a period.",
            "parameters": {
                "type": "object",
                "properties": {"period": PERIOD},
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_daily_profit",
            "description": "Gross profit from finalized bills using snapshotted cost prices. Flags missing costs.",
            "parameters": {
                "type": "object",
                "properties": {"period": PERIOD},
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_inventory",
            "description": "Current shelf stock, optionally filtered by a product name or alias.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Product name or alias, e.g. milk or chawal.",
                    }
                },
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_low_stock_items",
            "description": "Active products at or below a stock threshold.",
            "parameters": {
                "type": "object",
                "properties": {
                    "threshold": {"type": "number", "minimum": 0, "default": 10}
                },
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_pending_deliveries",
            "description": "Delivery records that are not delivered or cancelled.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_customer_details",
            "description": "Find customers from their bills, with contact details and order history.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Customer name or phone number.",
                    }
                },
                "required": ["query"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_customer_outstanding",
            "description": "Amount a customer still owes after recorded payments.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Customer name or phone number.",
                    }
                },
                "required": ["query"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_recent_transactions",
            "description": "Recent finalized bills with customer, amount and time.",
            "parameters": {
                "type": "object",
                "properties": {
                    "limit": {"type": "integer", "minimum": 1, "maximum": 20, "default": 5}
                },
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_priority_list",
            "description": "Open carts by priority plus undated priority tasks.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_business_summary",
            "description": "One concise summary: sales, profit, dues, low stock and pending work.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_priority_item",
            "description": "Add a task to the shop priority list. Requires confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "minLength": 1, "maxLength": 180},
                    "priority": {
                        "type": "string",
                        "enum": ["LOW", "NORMAL", "HIGH", "URGENT"],
                        "default": "NORMAL",
                    },
                    "due_label": {"type": "string", "maxLength": 60},
                },
                "required": ["title"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_inventory",
            "description": "Set or adjust a product's shelf stock. Requires confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "product": {"type": "string"},
                    "quantity": {"type": "number", "minimum": 0},
                    "mode": {
                        "type": "string",
                        "enum": ["set", "add", "remove"],
                        "default": "set",
                    },
                },
                "required": ["product", "quantity"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_bill",
            "description": "Create an immutable invoice for a READY order. Requires confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "order": {
                        "type": "string",
                        "description": "Order code, id or customer name.",
                    }
                },
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_delivery",
            "description": "Create a tracking record for a finalized order. Requires confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "order": {
                        "type": "string",
                        "description": "Finalized order code, id or customer name.",
                    }
                },
                "required": ["order"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_delivery_status",
            "description": "Advance one delivery to its next status. Requires confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "tracking": {"type": "string"},
                    "to": {
                        "type": "string",
                        "enum": [
                            "Processing",
                            "Dispatched",
                            "Out for delivery",
                            "Delivered",
                            "Cancelled",
                            "Failed",
                        ],
                    },
                },
                "required": ["tracking", "to"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "record_customer_payment",
            "description": "Record money received from a customer. Requires confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "customer": {"type": "string"},
                    "phone": {"type": "string"},
                    "amount_rupees": {
                        "type": "number",
                        "minimum": 0.01,
                        "description": "Amount received in rupees, e.g. 500 or 1250.50.",
                    },
                    "method": {
                        "type": "string",
                        "enum": ["cash", "upi", "card", "other"],
                        "default": "cash",
                    },
                    "note": {"type": "string", "maxLength": 200},
                },
                "required": ["customer", "amount_rupees"],
                "additionalProperties": False,
            },
        },
    },
]

WRITE_TOOLS = {
    "add_priority_item",
    "update_inventory",
    "generate_bill",
    "create_delivery",
    "update_delivery_status",
    "record_customer_payment",
}

READ_TOOLS = {tool["function"]["name"] for tool in TOOLS} - WRITE_TOOLS


def tool_names() -> set[str]:
    return {tool["function"]["name"] for tool in TOOLS}
