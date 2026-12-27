"""Unit tests for the model's aggregate-only boundary. Run with Python unittest."""
import importlib.util
import json
import re
from pathlib import Path
import unittest

path = Path(__file__).resolve().parents[1] / "dags" / "tamrakar_ai_operations_utils.py"
spec = importlib.util.spec_from_file_location("tamrakar_ai_operations_utils", path)
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PrivacyBoundaryTests(unittest.TestCase):
    def candidate(self):
        return {"id": "internal-run-id", "agent_key": "orders",
                "alert_count": 2, "metrics": {"orders_24h": 3, "open_orders": 4, "stale_open_orders": 2}}

    def test_aggregate_payload_excludes_identifiers(self):
        candidate = self.candidate()
        candidate["customer_phone"] = "PRIVATE"
        data = json.loads(module.advisory_input(candidate))
        self.assertEqual(set(data), {"agent", "alert_count", "metrics"})
        self.assertNotIn("PRIVATE", json.dumps(data))
        self.assertNotIn("internal-run-id", json.dumps(data))

    def test_all_registered_metrics_are_accepted(self):
        for key, names in module.METRICS.items():
            payload = json.loads(module.advisory_input({
                "agent_key": key, "alert_count": 1, "metrics": {name: 1 for name in names}
            }))
            self.assertEqual(payload["agent"], key)

    def test_sql_capture_matches_the_model_allowlist(self):
        repo = Path(__file__).resolve().parents[2]
        sql = (repo / "supabase/migrations/20261227090000_ai_operations_center.sql").read_text()
        cases = dict(re.findall(r"WHEN '([a-z_]+)' THEN\s+SELECT jsonb_build_object\((.*?)\) INTO v_metrics", sql, re.S))
        self.assertEqual(set(cases), set(module.METRICS))
        for key, body in cases.items():
            self.assertEqual(set(re.findall(r"'([a-z0-9_]+)'\s*,\s*count\(", body)), module.METRICS[key], key)

    def test_unexpected_metric_rejected(self):
        candidate = self.candidate()
        candidate["metrics"]["customer_name"] = 1
        with self.assertRaises(ValueError):
            module.advisory_input(candidate)

    def test_non_numeric_metric_rejected(self):
        for value in ["private phone", True, -1, {"nested": "private"}]:
            candidate = self.candidate()
            candidate["metrics"]["orders_24h"] = value
            with self.assertRaises(ValueError):
                module.advisory_input(candidate)

    def test_unknown_agent_rejected(self):
        candidate = self.candidate()
        candidate["agent_key"] = "unknown"
        with self.assertRaises(ValueError):
            module.advisory_input(candidate)

    def test_no_alert_does_not_send(self):
        candidate = self.candidate()
        candidate["alert_count"] = 0
        with self.assertRaises(ValueError):
            module.advisory_input(candidate)

    def test_response_parsing_ignores_reasoning_and_tools(self):
        response = {"status": "completed", "output": [
            {"type": "reasoning", "content": [{"type": "output_text", "text": "hidden"}]},
            {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "Review 2 orders."}]},
        ]}
        self.assertEqual(module.extract_summary(response), "Review 2 orders.")

    def test_incomplete_and_empty_output_rejected(self):
        for response in [{"status": "incomplete"}, {"status": "completed", "output": []}]:
            with self.assertRaises(ValueError):
                module.extract_summary(response)


if __name__ == "__main__":
    unittest.main()
