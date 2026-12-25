"""OpenRouter LLM tests — all HTTP mocked, no network, no key needed."""
import json

from src.matching.llm import OpenRouterLLM
from src.matching.roles import role_decision
from src.matching.scoring import score_job


class FakeResp:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def json(self):
        return self._payload


def _ok(text):
    return FakeResp({"choices": [{"message": {"content": text}}]})


def _llm(**kw):
    args = {"api_key": "test-key", "model": "openrouter/free"}
    args.update(kw)
    return OpenRouterLLM(**args)


def test_unavailable_without_key():
    llm = OpenRouterLLM(api_key="")
    assert not llm.available
    assert llm.chat("s", "u") is None
    assert llm.classify_role("X", None, ["Y"]) is None
    assert llm.explain_match("T", "C", "L", [], [], "eligible", "HIGH") is None


def test_disabled_flag():
    llm = _llm(enabled=False)
    assert not llm.available
    assert llm.chat("s", "u") is None


def test_chat_success_and_cache(monkeypatch):
    calls = []
    seen = {}

    def fake_post(url, headers=None, json=None, timeout=None):
        calls.append(url)
        seen.update({"body": json, "headers": headers})
        return _ok("hello")

    monkeypatch.setattr("requests.post", fake_post)
    llm = _llm()
    assert llm.chat("sys", "hi") == "hello"
    assert llm.calls_made == 1
    assert seen["body"]["model"] == "openrouter/free"
    assert seen["headers"]["Authorization"] == "Bearer test-key"
    # cached: no second HTTP call
    assert llm.chat("sys", "hi") == "hello"
    assert llm.calls_made == 1


def test_call_budget_cap(monkeypatch):
    monkeypatch.setattr("requests.post", lambda *a, **k: _ok("hi"))
    llm = _llm(max_calls_per_run=2)
    assert llm.chat("s", "u1") == "hi"
    assert llm.chat("s", "u2") == "hi"
    assert llm.calls_made == 2
    assert llm.chat("s", "u3") is None  # budget spent -> silent fallback
    assert llm.calls_made == 2


def test_chat_http_error_returns_none(monkeypatch):
    monkeypatch.setattr("requests.post", lambda *a, **k: FakeResp({}, status=429))
    assert _llm().chat("s", "u") is None


def test_chat_exception_returns_none(monkeypatch):
    def boom(*a, **k):
        raise ConnectionError("down")

    monkeypatch.setattr("requests.post", boom)
    assert _llm().chat("s", "u") is None


def test_classify_role_parses_json(monkeypatch):
    monkeypatch.setattr("requests.post",
                        lambda *a, **k: _ok('{"relevant": true, "reason": "ML-adjacent title"}'))
    out = _llm().classify_role("Applied Scientist Intern", "Science", ["Machine Learning Engineer"])
    assert out == {"relevant": True, "reason": "ML-adjacent title"}


def test_classify_role_garbage_returns_none(monkeypatch):
    monkeypatch.setattr("requests.post", lambda *a, **k: _ok("not json at all"))
    assert _llm().classify_role("X", None, ["Y"]) is None


def test_role_decision_llm_rescues_uncertain(monkeypatch):
    # Vague title the TF-IDF path rejects...
    roles = ["Machine Learning Engineer"]
    before = role_decision("AI Resident, Cohort 2026", None, "12-month program", roles)
    assert not before["keep"]

    class FakeLLM:
        model = "test-model"

        def classify_role(self, *a, **k):
            return {"relevant": True, "reason": "research residency in AI"}

    after = role_decision("AI Resident, Cohort 2026", None, "12-month program", roles,
                          llm=FakeLLM(), llm_min_score=0.0)
    assert after["keep"] and after["stage"] == "llm"


def test_role_decision_band_gate_skips_llm():
    calls = []

    class FakeLLM:
        model = "test-model"

        def classify_role(self, *a, **k):
            calls.append(1)
            return {"relevant": True, "reason": "would approve"}

    # score ~0.0 is below the review band -> rejected without spending a call
    out = role_decision("Mystery Role XYZ", None, "do things well", ["Machine Learning Engineer"],
                        llm=FakeLLM())
    assert not out["keep"] and out["stage"] == "semantic-low" and calls == []


def test_role_decision_llm_confirms_reject():
    class FakeLLM:
        model = "test-model"

        def classify_role(self, *a, **k):
            return {"relevant": False, "reason": "unrelated field"}

    out = role_decision("Mystery Role XYZ", None, "do things well",
                        ["Machine Learning Engineer"], llm=FakeLLM(), llm_min_score=0.0)
    assert not out["keep"] and out["stage"] == "llm"


def test_role_decision_no_llm_unchanged():
    out = role_decision("Marketing Intern", "Marketing", "seo", ["Machine Learning Engineer"], llm=None)
    assert not out["keep"] and out["stage"] == "hard"


def test_score_job_llm_summary_appended():
    class FakeLLM:
        def explain_match(self, *a, **k):
            return "Strong Python overlap; missing cloud skills."

    from src.matching.resume_parser import parse_resume_text

    prof = parse_resume_text("Skills: Python, PyTorch, Machine Learning")
    job = {"title": "Machine Learning Intern", "company_name": "Acme",
           "description": "Python PyTorch machine learning internship", "location": "Bangalore, India"}
    prefs = {"employment_types": ["Internship"], "experience": {"max_years": 1}}
    s = score_job(job, prof, prefs, embedder=None, llm=FakeLLM())
    assert s["llm_explained"] is True
    assert "Strong Python overlap" in s["match_explanation"]


def test_score_job_without_llm_unchanged():
    from src.matching.resume_parser import parse_resume_text

    prof = parse_resume_text("Skills: Python")
    job = {"title": "ML Intern", "description": "Python stuff", "location": "Remote"}
    s = score_job(job, prof, {"employment_types": [], "experience": {"max_years": 1}}, llm=None)
    assert s["llm_explained"] is False
    assert "LLM summary" not in s["match_explanation"]


def _mem_conn():
    import sqlite3

    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    from src.database.schema import SCHEMA_SQL

    conn.executescript(SCHEMA_SQL)
    return conn


def test_verdict_cache_exact_hit():
    from src.matching.llm import VerdictCache, verdict_key

    cache = VerdictCache(_mem_conn(), embedder=None)
    key = verdict_key("m", "AI Resident", "Research", ["Machine Learning Engineer"])
    assert cache.get_exact(key) is None
    cache.put(key, "AI Resident", {"relevant": True, "reason": "r"}, None)
    assert cache.get_exact(key) == {"relevant": True, "reason": "r"}


def test_role_decision_reuses_cached_and_rag_verdicts():
    from src.matching.embeddings import Embedder
    from src.matching.llm import VerdictCache

    calls = []

    class FakeLLM:
        model = "test-model"

        def classify_role(self, title, dept, roles):
            calls.append(title)
            return {"relevant": True, "reason": "ai residency"}

    desc = ("twelve month residency program cohort based learning stipend "
            "mentorship workshops bangalore campus accommodation meals")
    emb = Embedder()
    cache = VerdictCache(_mem_conn(), emb, threshold=0.93)
    roles = ["Machine Learning Engineer"]
    # 1st: uncertain band -> real LLM call, stored
    d1 = role_decision("AI Resident Cohort", None, desc, roles, llm=FakeLLM(),
                       llm_min_score=0.0, verdict_cache=cache, embedder=emb)
    assert d1["keep"] and d1["stage"] == "llm" and len(calls) == 1
    # 2nd identical: exact cache, no new call
    d2 = role_decision("AI Resident Cohort", None, desc, roles, llm=FakeLLM(),
                       llm_min_score=0.0, verdict_cache=cache, embedder=emb)
    assert d2["keep"] and d2["stage"] == "cache" and len(calls) == 1
    # 3rd near-identical posting (different title suffix): RAG-similar reuse, still no new call
    desc3 = desc + " extra batch cohort"
    d3 = role_decision("AI Resident Cohort 2026", None, desc3, roles, llm=FakeLLM(),
                       llm_min_score=0.0, verdict_cache=cache, embedder=emb)
    assert d3["keep"] and d3["stage"].startswith("rag-similar") and len(calls) == 1


def test_digest_minimal_has_link_no_summary():
    from src.notifications.email import build_digest

    jobs = [{"title": "ML Intern", "company_name": "Acme", "location": "Bangalore",
             "canonical_url": "https://x/1", "match_level": "HIGH",
             "match_explanation": "MATCH: HIGH\nMatched: Python",
             "matched_skills": ["Python"], "missing_skills": ["CUDA"]}]
    subject, text, html = build_digest(jobs, {"date": "2026-01-01"})
    assert "https://x/1" in text and "https://x/1" in html
    assert "MATCH: HIGH" not in text and "Matched: Python" not in text
    assert "match_explanation" not in html and "CUDA" not in html
    # verbose opt-in still works
    _, text2, _ = build_digest(jobs, {}, include_explanations=True)
    assert "Matched: Python" in text2


def test_zero_call_budget_means_unlimited(monkeypatch):
    monkeypatch.setattr("requests.post", lambda *a, **k: _ok("ok"))
    llm = _llm(max_calls_per_run=0)
    for i in range(60):
        assert llm.chat("s", f"u{i}") == "ok"
    assert llm.calls_made == 60
