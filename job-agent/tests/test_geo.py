"""Location resolution — shared fixture (also run by the Node server's tests)."""
import json
from pathlib import Path

import pytest

from src.matching.geo import evaluate, resolve

FIX = json.loads((Path(__file__).parent / "fixtures" / "location_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: f"{c['loc'] or c.get('title', '')}->{c['expected']}")
def test_location_fixture(case):
    status, reason = evaluate(case["loc"], FIX["prefs"][case["prefs"]], title=case.get("title"))
    assert status == case["expected"], reason


def test_resolve_codes_and_cities():
    assert resolve("Shenzhen, cn").countries == {"CN"}
    assert resolve("Austin, TX").countries == {"US"}
    assert "IN" in resolve("Bengaluru, KA, IN").countries
    # "Distributed" / "Remote" words in a title never count as places
    assert not resolve("Distributed Systems Engineer", title_mode=True).has_place
