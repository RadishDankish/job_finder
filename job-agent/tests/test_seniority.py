import pytest

from src.matching.roles import hard_filter, is_senior_title


@pytest.mark.parametrize("title", [
    "Staff Machine Learning Engineer (L4)", "Principal, Machine Learning Engineer (L5)",
    "Tech Lead /Sr. Principal Engineer (L6)", "Senior Engineering Manager (L5)",
    "Software Engineer II", "SDE 3", "Senior Software Engineer", "Engineering Manager",
    "Director of Engineering", "Staff, Software Engineer (L4)",
])
def test_senior_titles_rejected(title):
    assert is_senior_title(title)
    keep, reason = hard_filter(title)
    assert not keep and "senior" in reason


@pytest.mark.parametrize("title", [
    "Machine Learning Engineer", "Software Engineer Intern", "AI Engineer",
    "Software Engineer, New Grad", "Product Manager", "Applied Scientist Intern",
    "Lead Generation Intern", "Machine Learning Engineer (L3)", "Data Scientist",
])
def test_entry_titles_kept(title):
    assert not is_senior_title(title)
