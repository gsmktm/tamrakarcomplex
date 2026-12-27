"""Privacy guard for Tamrakar's optional advisory model. No network or Airflow imports."""
from __future__ import annotations

import json

# Only server-owned, numeric aggregate metrics may pass to the model.
METRICS = {
    "orders": frozenset(["orders_24h","open_orders","stale_open_orders"]),
    "inventory": frozenset(["store_products","out_of_stock","needs_price_review"]),
    "marketplace": frozenset(["pending_listings","active_listings","sold_listings"]),
    "repair": frozenset(["new_requests","quote_pending","stale_jobs"]),
    "trade_in": frozenset(["new_leads","unassigned_new_leads","leads_24h"]),
    "stores": frozenset(["applications","awaiting_review","approved"]),
    "subscriptions": frozenset(["active_subscriptions","active_due_7d","expired"]),
    "finance": frozenset(["pending_payouts","failed_payouts","payable_payouts","disputed_payouts","needs_review"]),
    "support": frozenset(["unread","received_24h"]),
    "seo": frozenset(["in_stock_products","incomplete_live_products"]),
    "content": frozenset(["published","drafts","missing_metadata"]),
    "operations": frozenset(["open_tasks","overdue"]),
}


def advisory_input(candidate: dict) -> str:
    key = candidate.get("agent_key")
    metrics = candidate.get("metrics")
    count = candidate.get("alert_count")
    if key not in METRICS or not isinstance(metrics, dict):
        raise ValueError("Unknown agent or metrics")
    if set(metrics) != METRICS[key]:
        raise ValueError("Unexpected metric keys")
    if type(count) is not int or not 0 < count <= 10**12:
        raise ValueError("Invalid alert count")
    if any(type(value) is not int or not 0 <= value <= 10**12 for value in metrics.values()):
        raise ValueError("Invalid metric value")
    # Deliberately omit candidate id, timestamps, raw records and any unexpected fields.
    return json.dumps({"agent": key, "metrics": metrics, "alert_count": count}, sort_keys=True)


INSTRUCTIONS = (
    "You are Tamrakar Complex's internal operations advisory assistant. "
    "You receive only aggregate database counts, not customer data. "
    "In concise plain English, summarize the matching records and propose up to three "
    "next checks for an authorized staff member. Use only the supplied counts, distinguish "
    "observations from recommendations, and never invent prices, causes, identities, "
    "verified facts, or actions taken. Never recommend automated payment, listing, price, "
    "account, or customer-message changes. This is advice, not authorization. "
    "Keep the response under 120 words."
)


def extract_summary(response: dict) -> str:
    if response.get("status") != "completed":
        raise ValueError("Response incomplete")
    parts = []
    for item in response.get("output", []):
        if item.get("type") != "message" or item.get("role") != "assistant":
            continue
        for content in item.get("content", []):
            if content.get("type") == "output_text":
                parts.append(content.get("text", ""))
    summary = "\n".join(parts).strip()
    if not summary or len(summary) > 1600:
        raise ValueError("Invalid advisory length")
    return summary
