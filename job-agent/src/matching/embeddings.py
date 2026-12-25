"""Embedding helper: sentence-transformers when installed, else hashing TF-IDF.

Only used for resume↔job similarity; never blocks the pipeline if missing.
"""
from __future__ import annotations

import hashlib
import math
from typing import Iterable


def _hash_vec(text: str, dim: int = 512) -> list[float]:
    vec = [0.0] * dim
    for tok in text.lower().split():
        h = int(hashlib.md5(tok.encode()).hexdigest(), 16) % dim
        vec[h] += 1.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


class Embedder:
    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.model_name = model_name
        self._model = None
        try:
            from sentence_transformers import SentenceTransformer  # type: ignore

            self._model = SentenceTransformer(model_name)
        except Exception:
            self._model = None

    @property
    def backend(self) -> str:
        return "sentence-transformers" if self._model is not None else "hash-tfidf"

    def encode(self, texts: str | Iterable[str]) -> list[list[float]]:
        single = isinstance(texts, str)
        items = [texts] if single else list(texts)
        if self._model is not None:
            try:
                arr = self._model.encode(items, normalize_embeddings=True)
                return [list(map(float, row)) for row in arr]
            except Exception:
                pass
        return [_hash_vec(t) for t in items]

    @staticmethod
    def cosine(a: list[float], b: list[float]) -> float:
        n = min(len(a), len(b))
        num = sum(a[i] * b[i] for i in range(n))
        da = math.sqrt(sum(x * x for x in a)) or 1.0
        db = math.sqrt(sum(x * x for x in b)) or 1.0
        return num / (da * db)
