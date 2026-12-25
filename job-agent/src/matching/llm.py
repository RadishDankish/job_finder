"""LLM layer — OpenRouter (OpenAI-compatible Chat Completions API).

Free by default: `model: openrouter/free` routes to a free model, or use any
specific model id such as `meta-llama/llama-3.1-8b-instruct:free`.
Any paid model id also works (billed to your OpenRouter account).

Used for:
1. Role adjudication — LLM verdict on semantically-uncertain titles
   (e.g. "Applied Scientist Intern" vs "Machine Learning Engineer").
2. Match explanations — short human-readable why-match/why-not text.

Design rules:
- The pipeline NEVER depends on the LLM. No API key / no network / bad
  response -> return None and callers fall back to deterministic logic.
- `chat()` never raises.
- Key comes from env (`OPENROUTER_API_KEY`) only — never from the repo.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from dataclasses import dataclass, field

BASE_URL = "https://openrouter.ai/api/v1"


def verdict_key(model: str, title: str, department: str | None, roles: list[str]) -> str:
    base = "|".join([model, title.strip().lower(), (department or "").strip().lower(),
                     ",".join(sorted(r.strip().lower() for r in roles))])
    return "verdict:" + hashlib.sha256(base.encode()).hexdigest()[:32]


class VerdictCache:
    """Persistent LLM verdict store (SQLite) with RAG-style similarity reuse.

    - Exact hits: same title/dept/roles/model -> return stored verdict, $0.
    - Similar hits: cosine(new job text, stored embedding) >= threshold ->
      reuse that verdict, $0. Embeddings are local (hash TF-IDF unless
      sentence-transformers is installed) — the RAG lookup itself is free.
    """

    MAX_ROWS = 2000

    def __init__(self, conn, embedder=None, threshold: float = 0.93, enabled: bool = True):
        self.conn = conn
        self.embedder = embedder
        self.threshold = threshold
        self.enabled = enabled
        self.hits_exact = 0
        self.hits_similar = 0

    @staticmethod
    def _now():
        from datetime import datetime, timezone

        return datetime.now(timezone.utc).isoformat()

    def get_exact(self, key: str) -> dict | None:
        if not self.enabled:
            return None
        try:
            r = self.conn.execute("SELECT response FROM llm_cache WHERE key=?", (key,)).fetchone()
            if not r:
                return None
            self.hits_exact += 1
            return json.loads(r["response"] if isinstance(r, dict) else r[0])
        except Exception:
            return None

    def put(self, key: str, title: str, verdict: dict, embedding: list[float] | None) -> None:
        if not self.enabled:
            return
        try:
            self.conn.execute(
                "INSERT INTO llm_cache (key, kind, title, response, embedding, created_at)"
                " VALUES (?,?,?,?,?,?)"
                " ON CONFLICT(key) DO UPDATE SET response=excluded.response,"
                " embedding=excluded.embedding, created_at=excluded.created_at",
                (key, "verdict", title[:200], json.dumps(verdict),
                 json.dumps(embedding) if embedding else None, self._now()))
            self.conn.commit()
            self.conn.execute(
                "DELETE FROM llm_cache WHERE key NOT IN "
                "(SELECT key FROM llm_cache ORDER BY created_at DESC LIMIT ?)", (self.MAX_ROWS,))
            self.conn.commit()
        except Exception:
            pass

    def find_similar(self, text: str) -> tuple[dict | None, float]:
        """(verdict, score) of the closest stored job, or (None, 0.0)."""
        if not self.enabled or self.embedder is None or not (text or "").strip():
            return None, 0.0
        try:
            vec = self.embedder.encode(text)[0]
        except Exception:
            return None, 0.0
        best, best_score = None, 0.0
        try:
            rows = self.conn.execute(
                "SELECT response, embedding FROM llm_cache WHERE kind='verdict' AND embedding IS NOT NULL").fetchall()
        except Exception:
            return None, 0.0
        for r in rows:
            resp = r["response"] if isinstance(r, dict) else r[0]
            emb = r["embedding"] if isinstance(r, dict) else r[1]
            try:
                v = json.loads(emb)
                s = self.embedder.cosine(vec, v)
            except Exception:
                continue
            if s > best_score:
                best_score = s
                try:
                    best = json.loads(resp)
                except Exception:
                    best = None
        if best is not None and best_score >= self.threshold:
            self.hits_similar += 1
            return best, best_score
        return None, 0.0


def _parse_verdict(text: str) -> dict | None:
    """Extract {"relevant": bool, "reason": str} from free-form LLM output."""
    clean = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL | re.IGNORECASE).strip()
    # try every balanced {...} candidate; accept the first with a "relevant" key
    for m in re.finditer(r"\{", clean):
        depth, start = 0, m.start()
        for i in range(start, len(clean)):
            if clean[i] == "{":
                depth += 1
            elif clean[i] == "}":
                depth -= 1
                if depth == 0:
                    try:
                        obj = json.loads(clean[start:i + 1])
                    except (json.JSONDecodeError, ValueError):
                        break
                    if isinstance(obj, dict) and "relevant" in obj:
                        reason = str(obj.get("reason", "")).strip()[:300]
                        return {"relevant": bool(obj["relevant"]),
                                "reason": reason or "llm verdict"}
                    break
    return None


@dataclass
class OpenRouterLLM:
    api_key: str = ""
    model: str = "openrouter/free"
    timeout_seconds: int = 30
    max_tokens: int = 300
    temperature: float = 0.2
    site_url: str = ""
    app_name: str = "job-discovery-agent"
    enabled: bool = True
    # Hard cap on HTTP calls per run — free tier allows 50/day; overflow falls back silently.
    max_calls_per_run: int = 25
    calls_made: int = 0
    _cache: dict = field(default_factory=dict, repr=False)

    @property
    def available(self) -> bool:
        return bool(self.enabled and self.api_key)

    @classmethod
    def from_prefs(cls, prefs: dict) -> "OpenRouterLLM":
        llm_cfg = (prefs.get("llm") or {}) if isinstance(prefs, dict) else {}
        key_env = llm_cfg.get("api_key_env", "OPENROUTER_API_KEY")
        return cls(
            api_key=os.getenv(key_env, ""),
            model=llm_cfg.get("model", "openrouter/free"),
            timeout_seconds=int(llm_cfg.get("timeout_seconds", 30)),
            max_tokens=int(llm_cfg.get("max_tokens", 300)),
            temperature=float(llm_cfg.get("temperature", 0.2)),
            site_url=os.getenv("OPENROUTER_SITE_URL", llm_cfg.get("site_url", "")),
            app_name=llm_cfg.get("app_name", "job-discovery-agent"),
            enabled=bool(llm_cfg.get("enabled", True)),
            max_calls_per_run=int(llm_cfg.get("max_calls_per_run", 25)),
        )

    # ---- low-level ----
    def chat(self, system: str, user: str, *, max_tokens: int | None = None) -> str | None:
        """Single chat completion. Returns text or None. Never raises."""
        if not self.available:
            return None
        if self.max_calls_per_run and self.calls_made >= self.max_calls_per_run:
            return None  # budget spent (0 = unlimited) — caller falls back to deterministic logic
        cache_key = (self.model, system, user)
        if cache_key in self._cache:
            return self._cache[cache_key]
        try:
            import requests

            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "X-Title": self.app_name,
            }
            if self.site_url:
                headers["HTTP-Referer"] = self.site_url
            resp = requests.post(
                f"{BASE_URL}/chat/completions",
                headers=headers,
                json={
                    "model": self.model,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                    "temperature": self.temperature,
                    "max_tokens": max_tokens or self.max_tokens,
                    # strip chain-of-thought from reasoning models (keeps JSON parseable)
                    "reasoning": {"exclude": True},
                },
                timeout=self.timeout_seconds,
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            self.calls_made += 1
            text = (((data.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
            result = text or None
            if result:
                self._cache[cache_key] = result
            return result
        except Exception:
            return None

    # ---- role adjudication ----
    def classify_role(self, title: str, department: str | None,
                      user_roles: list[str]) -> dict | None:
        """Ask the LLM whether a job title fits the user's target roles.

        Returns {"relevant": bool, "reason": str} or None (LLM unavailable/unclear).
        """
        if not self.available:
            return None
        roles = [str(r).strip() for r in (user_roles or []) if r and str(r).strip()]
        if not roles:
            return None
        system = (
            "You classify job titles for a job seeker. "
            "Output ONLY a JSON object, no reasoning, no other text: "
            '{"relevant": true/false, "reason": "one short sentence"}'
        )
        user = (
            f"Target roles: {', '.join(roles)}\n"
            f"Job title: {title}\n"
            f"Department: {department or 'unknown'}\n"
            "Is this job plausibly in one of the target domains "
            "(ML/AI/software/data/research/engineering internships or entry-level roles)?"
        )
        text = self.chat(system, user, max_tokens=500)
        if not text:
            return None
        return _parse_verdict(text)

    # ---- match explanation ----
    def explain_match(self, job_title: str, company: str, location: str,
                      matched: list[str], missing: list[str],
                      eligibility: str, level: str) -> str | None:
        """Short LLM-written why-this-matches paragraph. Returns text or None."""
        if not self.available:
            return None
        system = (
            "You write concise job-match summaries for a job seeker. "
            "Reply with 2-4 short sentences, no headers, no markdown. Be honest about gaps."
        )
        user = (
            f"Job: {job_title} at {company} ({location}).\n"
            f"Assessed level: {level}. Eligibility: {eligibility}.\n"
            f"Seeker skills matched: {', '.join(matched) if matched else 'none'}.\n"
            f"Likely missing: {', '.join(missing) if missing else 'none'}.\n"
            "Explain why this job does or does not fit."
        )
        return self.chat(system, user, max_tokens=250)
