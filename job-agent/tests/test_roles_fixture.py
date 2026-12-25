"""Role tiers — shared fixture (also run by server/tests/jobFilter.test.js)."""
import json
from pathlib import Path

import pytest

from src.matching.roles import classify_title

FIX = json.loads((Path(__file__).parent / "fixtures" / "role_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["title"][:50])
def test_role_fixture(case):
    tier, reason = classify_title(case["title"])
    assert tier == case["tier"], reason
