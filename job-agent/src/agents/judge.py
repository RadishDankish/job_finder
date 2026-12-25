"""Judge / evaluation pipeline: precision / recall / F1 vs a labeled CSV.

CSV format: title,company,location,description,expected
expected in {relevant, not_relevant} (also accepts 1/0, yes/no).
"""
from __future__ import annotations

import csv
from pathlib import Path


def _label(v: str) -> int:
    v = (v or "").strip().lower()
    return 1 if v in ("relevant", "1", "yes", "y", "true", "pos", "positive") else 0


def evaluate(predict_fn, dataset_path: str | Path) -> dict:
    rows = list(csv.DictReader(open(dataset_path, encoding="utf-8-sig")))
    tp = fp = tn = fn = 0
    details = []
    for r in rows:
        expected = _label(r.get("expected", ""))
        try:
            predicted = 1 if predict_fn(r) else 0
        except Exception:
            predicted = 0
        if predicted == 1 and expected == 1:
            tp += 1
        elif predicted == 1 and expected == 0:
            fp += 1
        elif predicted == 0 and expected == 0:
            tn += 1
        else:
            fn += 1
        details.append({"job": f"{r.get('title')} @ {r.get('company')}", "expected": expected,
                        "predicted": predicted})
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    return {"n": len(rows), "tp": tp, "fp": fp, "tn": tn, "fn": fn,
            "precision": round(precision, 3), "recall": round(recall, 3), "f1": round(f1, 3),
            "details": details}
