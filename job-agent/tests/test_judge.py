"""Judge evaluation tests (offline)."""
from src.agents.judge import evaluate
from src.matching.location import location_matches
from src.matching.roles import role_decision


def _predict(row):
    prefs = {"locations": ["India", "Remote"], "roles": ["Machine Learning Engineer", "AI Engineer", "Software Engineer"]}
    ok, _ = location_matches(row.get("location", ""), prefs["locations"], True)
    if not ok:
        return False
    return role_decision(row.get("title", ""), None, row.get("description", ""), prefs["roles"])["keep"]


def test_judge_on_bundled_dataset():
    from pathlib import Path

    ds = Path(__file__).resolve().parents[1] / "data" / "evaluation_dataset.csv"
    res = evaluate(_predict, ds)
    assert res["n"] == 12
    assert res["precision"] >= 0.7, res
    assert res["recall"] >= 0.7, res
