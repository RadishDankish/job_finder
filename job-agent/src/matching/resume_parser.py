"""Resume parsing: PDF -> structured profile (skills/projects/education/experience).

Free implementation: pypdf text extraction + keyword skill gazetteer.
No paid APIs. Works even when no resume is provided (returns empty profile).
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

# canonical name -> other spellings, shared with the website (config/skills.json). One entry per
# skill, so "LLM"/"LLMs" count once, and everyday words ("rest of the team") never count at all.
SKILLS: dict[str, list[str]] = json.loads(
    (Path(__file__).resolve().parents[2] / "config" / "skills.json").read_text(encoding="utf-8"))["skills"]
SKILL_GAZETTEER = list(SKILLS)
_ALIASES = {k.lower(): [k.lower(), *v] for k, v in SKILLS.items()}


def skill_pattern(skill: str) -> re.Pattern:
    """Whole-word matcher for a skill and its other spellings ("Go" never matches "good")."""
    k = re.sub(r"\s+", " ", skill.lower().strip())
    alts = "|".join(re.escape(a) for a in sorted(_ALIASES.get(k, [k]), key=len, reverse=True))
    return re.compile(rf"(?<![a-z0-9+#.])(?:{alts})(?![a-z0-9+#])")


@dataclass
class ResumeProfile:
    resume_version: str = "v1"
    raw_text: str = ""
    skills: list[str] = field(default_factory=list)
    projects: list[str] = field(default_factory=list)
    education: str = ""
    experience: str = ""
    certifications: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "resume_version": self.resume_version,
            "skills": self.skills,
            "projects": self.projects,
            "education": self.education,
            "experience": self.experience,
            "certifications": self.certifications,
            "embedding": None,
        }


def extract_pdf_text(path: str | Path) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""
    try:
        reader = PdfReader(str(path))
        return "\n".join((page.extract_text() or "") for page in reader.pages)
    except Exception:
        return ""


def _find_skills(text: str) -> list[str]:
    low = re.sub(r"\s+", " ", text.lower())
    return [skill for skill in SKILLS if skill_pattern(skill).search(low)]


def _section(text: str, names: list[str], length: int = 1500) -> str:
    low = text.lower()
    for name in names:
        idx = low.find(name.lower())
        if idx != -1:
            return text[idx: idx + length].strip()
    return ""


def parse_resume_text(text: str, version: str = "v1") -> ResumeProfile:
    text = text or ""
    skills = _find_skills(text)
    projects = _section(text, ["projects", "personal projects", "selected work"], 1200)
    education = _section(text, ["education", "academic", "university", "degree"], 800)
    experience = _section(text, ["experience", "work experience", "employment", "internship"], 1500)
    certs = _section(text, ["certification", "certificates", "courses"], 600)
    proj_list = [line.strip("-•* \t") for line in projects.splitlines() if line.strip()][1:6]
    cert_list = [line.strip("-•* \t") for line in certs.splitlines() if line.strip()][1:5]
    return ResumeProfile(
        resume_version=version,
        raw_text=text[:20000],
        skills=skills,
        projects=proj_list,
        education=education[:1500],
        experience=experience[:2500],
        certifications=cert_list,
    )


def load_resume(path: str | Path | None, version: str = "v1") -> ResumeProfile:
    if not path:
        return ResumeProfile(resume_version=version or "v1")
    p = Path(path)
    if not p.exists():
        return ResumeProfile(resume_version=version)
    text = ""
    if p.suffix.lower() == ".pdf":
        text = extract_pdf_text(p)
    else:
        try:
            text = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            text = ""
    if not text.strip():
        return ResumeProfile(resume_version=version)
    return parse_resume_text(text, version=version)
