"""HTML -> plain text, shared by the scrapers and the database clean-up."""
from __future__ import annotations

import html
import re

_ESCAPED_TAG = re.compile(r"&(?:amp;)*lt;/?[a-z]", re.I)
_DROP = re.compile(r"<(script|style)\b.*?</\1\s*>|<!--.*?-->", re.I | re.S)
_BLOCK = re.compile(r"</?(?:p|div|li|ul|ol|br|h[1-6]|tr|td|th|table|section|article|header|footer|hr|dd|dt|dl|blockquote|pre)\b[^>]*>", re.I)
_TAG = re.compile(r"</?[a-z][^<>]*>", re.I)
HAS_HTML = re.compile(r"</?[a-z][a-z0-9]*(?:\s[^<>]*)?/?>|&(?:amp|nbsp|lt|gt|quot|#\d+|[lr]squo|[lr]dquo|bull|ndash|mdash);", re.I)


def clean_text(value: str | None) -> str:
    """Plain text with one line per block. Inline tags vanish, so "<b>15</b>+ years" stays "15+ years".

    Greenhouse sends its HTML escaped (sometimes twice), so it is unescaped first."""
    text = str(value or "")
    for _ in range(3):
        if not _ESCAPED_TAG.search(text):
            break
        text = html.unescape(text)
    text = _TAG.sub("", _BLOCK.sub("\n", _DROP.sub(" ", text)))
    while "&" in text and (plain := html.unescape(text)) != text:
        text = plain
    text = re.sub(r"[\u200b\ufeff]", "", text.replace("\r", "\n"))
    text = re.sub(r"[^\S\n]+", " ", text)
    text = re.sub(r" ?\n ?", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()
