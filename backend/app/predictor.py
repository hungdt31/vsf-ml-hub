from __future__ import annotations

import math
from typing import Any


def predict(weights: dict[str, Any], schema: list[dict[str, Any]], inputs: dict[str, Any]) -> dict[str, Any]:
    """Run a stored linear / logistic model. Validates every input against the model's input schema."""
    x: dict[str, float] = {}
    for f in schema:
        raw = inputs.get(f["name"], f["default"])
        try:
            v = float(raw)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"'{f['label']}' phải là số") from exc
        if v < f["min"] or v > f["max"]:
            raise ValueError(f"'{f['label']}' phải nằm trong khoảng [{f['min']}, {f['max']}]")
        x[f["name"]] = v

    z = float(weights["intercept"]) + sum(float(weights["coef"].get(k, 0.0)) * v for k, v in x.items())

    if weights.get("kind") == "logistic":
        p = 1.0 / (1.0 + math.exp(-z))
        return {
            weights["output"]: round(p, 4),
            "label": "Rủi ro cao" if p >= 0.5 else "Rủi ro thấp",
        }

    lo, hi = weights.get("clip", [-1e12, 1e12])
    return {weights["output"]: round(min(max(z, lo), hi), 2), "unit": weights.get("unit", "")}
