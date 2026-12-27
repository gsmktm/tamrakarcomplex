"""AI Operations Center — bounded, read-only scheduled scans and optional AI advisories."""
from __future__ import annotations

import logging
import os
from datetime import datetime, timedelta, timezone

import requests
from airflow.decorators import dag, task

from tamrakar_ai_operations_utils import advisory_input, extract_summary, INSTRUCTIONS

log = logging.getLogger(__name__)


def _rpc(name: str, args: dict):
    url = os.environ.get("TAMRAKAR_SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("TAMRAKAR_SUPABASE_SERVICE_KEY", "")
    if not url.startswith("https://") or not key:
        raise RuntimeError("Tamrakar scheduler credentials not configured")
    try:
        response = requests.post(
            f"{url}/rest/v1/rpc/{name}",
            headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json=args,
            timeout=(5, 90),
        )
        response.raise_for_status()
        if response.content:
            return response.json()
        return None
    except (requests.RequestException, ValueError) as exc:
        # Do not print credentials, response bodies or operational records.
        raise RuntimeError(f"Operations RPC {name} failed ({type(exc).__name__})") from None


def _generate_summary(candidate: dict, api_key: str, model: str) -> str:
    payload = advisory_input(candidate)
    response = requests.post(
        "https://api.openai.com/v1/responses",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={
            "model": model,
            "instructions": INSTRUCTIONS,
            "input": payload,
            "max_output_tokens": 700,
            "store": False,
        },
        timeout=(5, 45),
    )
    response.raise_for_status()
    return extract_summary(response.json())


@dag(
    dag_id="tamrakar_ai_operations",
    schedule=timedelta(minutes=15),
    start_date=datetime(2026, 12, 27, tzinfo=timezone.utc),
    catchup=False,
    max_active_runs=1,
    tags=["tamrakar", "ai", "operations"],
    default_args={"retries": 1, "retry_delay": timedelta(minutes=3)},
)
def ai_operations():
    @task(execution_timeout=timedelta(minutes=5))
    def run_due_agents() -> dict:
        ids = _rpc("ai_ops_run_due", {"p_limit": 4})
        if not isinstance(ids, list):
            raise RuntimeError("Unexpected scheduler response")
        log.info("Completed scheduled scan attempts: %d", len(ids))
        return {"scans_attempted": len(ids)}

    @task(execution_timeout=timedelta(minutes=5), retries=0)
    def summarize_latest_alerts() -> dict:
        # AI calls are opt-in. Without credentials, database scans work normally.
        enabled = os.environ.get("TAMRAKAR_AI_ENABLED", "").lower() == "true"
        api_key = os.environ.get("OPENAI_API_KEY", "")
        model = os.environ.get("TAMRAKAR_AI_MODEL", "")
        if not enabled or not api_key or not model:
            return {"configured": False, "summaries": 0}
        if len(model) > 100:
            raise RuntimeError("Invalid configured AI model")
        try:
            limit = max(1, min(4, int(os.environ.get("TAMRAKAR_AI_SUMMARIES_PER_CYCLE", "1"))))
        except ValueError:
            raise RuntimeError("Invalid AI summary limit") from None

        candidates = _rpc("ai_ops_claim_summaries", {"p_limit": limit})
        if not isinstance(candidates, list):
            raise RuntimeError("Unexpected AI summary queue response")
        done = 0
        for candidate in candidates:
            try:
                summary = _generate_summary(candidate, api_key, model)
            except (requests.RequestException, ValueError, TypeError, KeyError) as exc:
                code = "provider_error" if isinstance(exc, requests.RequestException) else "invalid_response"
                _rpc("ai_ops_complete_summary", {
                    "p_run_id": candidate["id"], "p_summary": None, "p_model": None, "p_error": code,
                })
                continue
            _rpc("ai_ops_complete_summary", {
                "p_run_id": candidate["id"], "p_summary": summary, "p_model": model, "p_error": None,
            })
            done += 1
        log.info("Stored %d AI advisories (aggregate-only)", done)
        return {"configured": True, "summaries": done}

    run_due_agents() >> summarize_latest_alerts()


ai_operations()
