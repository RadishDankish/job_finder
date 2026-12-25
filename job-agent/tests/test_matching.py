"""Location / role / scoring tests (offline)."""
from src.matching.location import location_matches, normalize_token
from src.matching.resume_parser import parse_resume_text
from src.matching.roles import hard_filter, is_non_job_title, role_decision
from src.matching.scoring import score_job


def test_location_aliases():
    assert normalize_token("Bengaluru, Karnataka") == "bangalore"
    assert normalize_token("Gurugram, Haryana") == "gurgaon"
    ok, _ = location_matches("Bengaluru, Karnataka, India", ["Bangalore", "India"])
    assert ok
    ok, _ = location_matches("London, United Kingdom", ["India", "Bangalore"])
    assert not ok
    ok, _ = location_matches("Remote - India", ["Remote"])
    assert ok
    ok, _ = location_matches("", ["India"], keep_ambiguous=True)
    assert ok
    ok, _ = location_matches("", ["India"], keep_ambiguous=False)
    assert not ok
    ok, _ = location_matches("Bangalore; Hyderabad; Remote", ["Hyderabad"])
    assert ok
    # country-scoped remote/hybrid must NOT ride on a bare "Remote" pref
    ok, reason = location_matches("Remote - USA", ["India", "Bangalore", "Remote"])
    assert not ok, reason
    ok, reason = location_matches("Hybrid - San Francisco, CA", ["India", "Remote"])
    assert not ok, reason
    ok, _ = location_matches("Remote - India", ["India", "Remote"])
    assert ok
    ok, _ = location_matches("Remote", ["India", "Remote"])
    assert ok
    for bad in ("US-Remote", "US - Remote", "Remote - US", "San Francisco, CA"):
        ok, reason = location_matches(bad, ["India", "Bangalore", "Remote"])
        assert not ok, (bad, reason)


def test_none_and_blank_prefs_never_crash():
    # regression: a stray empty "- " line in preferences.yaml must not kill matching
    ok, _ = location_matches("Bangalore, India", ["India", None, " ", "Bangalore"])
    assert ok
    ok, _ = location_matches("London, UK", [None, None])
    assert ok  # no usable prefs -> keep for review
    from src.matching.roles import role_decision
    d = role_decision("Machine Learning Intern", None, "python pytorch",
                      [None, "Machine Learning Engineer"])
    assert d["keep"]


def test_hard_filter():
    keep, _ = hard_filter("HR Intern")
    assert not keep
    keep, _ = hard_filter("Machine Learning Intern")
    assert keep
    keep, _ = hard_filter("Applied Scientist Intern")
    assert keep


def test_non_job_titles_rejected():
    # marketing / docs / nav / category pages reported in the email digest
    for junk in ("Learn More", "Teams", "Solutions", "Explore AI",
                 "Search Careers", "Engineering blog", "Research & Development",
                 "114 AI & Machine Learning Jobs", "242 Data Jobs",
                 "AI Fleet Management Guide",
                 "Community Join a community of developers"):
        assert is_non_job_title(junk), junk
        keep, reason = hard_filter(junk)
        assert not keep, (junk, reason)
    # real postings survive: strong role noun always wins over the blocklist
    for real in ("Software Quality Engineer", "Product Analyst Intern",
                 "C++ Software Engineer Intern", "Solutions Architect",
                 "Product Manager", "Platform Engineer",
                 "AI Solutions Program Manager, Finance"):
        assert not is_non_job_title(real), real
        keep, reason = hard_filter(real)
        assert keep or 'senior-level' in reason, real


def test_role_decision_semantic():
    roles = ["Machine Learning Engineer", "AI Engineer", "Software Engineer"]
    d = role_decision("AI Research Intern", None, "deep learning python research", roles)
    assert d["keep"]
    d2 = role_decision("Marketing Intern", "Marketing", "seo social media", roles)
    assert not d2["keep"]


def test_resume_parse_and_score():
    prof = parse_resume_text("Skills: Python, PyTorch, Machine Learning\nProjects: stuff\nEducation: B.Tech\nExperience: ML Intern")
    assert "Python" in prof.skills or any("python" in s.lower() for s in prof.skills)
    job = {"title": "Machine Learning Intern", "description": "Python PyTorch deep learning internship",
           "requirements": "", "employment_type": "Internship", "experience_requirement": ""}
    prefs = {"employment_types": ["Internship", "Full Time"], "experience": {"max_years": 1}}
    s = score_job(job, prof, prefs, embedder=None)
    # core role + entry-level title + confirmed location -> HIGH
    assert s["match_level"] == "HIGH", s
    assert s["matched_skills"]
    # senior role -> concern
    job2 = dict(job, description="Requires 5 years experience, Python")
    s2 = score_job(job2, prof, prefs, embedder=None)
    assert s2["eligibility"] == "concern"
    # strict rule (default): senior jobs never reach email threshold
    assert s2["match_level"] == "LOW", s2
    job3 = dict(job, description="Requires 7+ years of experience in backend, Python, ML")
    s3 = score_job(job3, prof, {"employment_types": ["Internship", "Full Time"],
                                "experience": {"max_years": 0, "strict": True}})
    assert s3["match_level"] == "LOW" and "asks for 7+ years" in s3["match_explanation"]
    # non-strict mode keeps old advisory behaviour
    s4 = score_job(job3, prof, {"employment_types": ["Internship", "Full Time"],
                                "experience": {"max_years": 0, "strict": False}})
    assert s4["eligibility"] == "concern" and "Excluded" not in s4["match_explanation"]


def test_skill_overlap_does_not_gate_level():
    """Skills only add points: a core role with zero overlap is still MEDIUM, never dropped."""
    prof = parse_resume_text("Skills: Python, PyTorch, Machine Learning\nExperience: ML Intern")
    prefs = {"employment_types": ["Internship", "Full Time"], "experience": {"max_years": 1}}
    job = {"title": "Backend Engineer", "description": "Free coffee, nice office, friendly team",
           "requirements": "", "employment_type": "Internship", "experience_requirement": ""}
    s = score_job(job, prof, prefs, embedder=None)
    assert not s["matched_skills"]
    assert s["match_level"] == "MEDIUM", s
    # employment-type mismatch -> LOW regardless of skill overlap
    prefs2 = {"employment_types": ["Contract"], "experience": {"max_years": 1}}
    job2 = dict(job, description="Python backend role with PyTorch",
                employment_type="Full-time")
    s2 = score_job(job2, prof, prefs2, embedder=None)
    assert s2["eligibility"] == "mismatch" and s2["match_level"] == "LOW", s2


def test_fit_score_ranks_core_entry_above_adjacent():
    prof = parse_resume_text("Skills: Python, PyTorch, Machine Learning, SQL, React")
    prefs = {"employment_types": ["Internship", "Full Time"], "experience": {"max_years": 0}}
    core = score_job({"title": "Software Engineer Intern", "description": "Python React SQL"},
                     prof, prefs, role_tier="core", location_status="match")
    adj = score_job({"title": "Data Engineer", "description": "SQL pipelines"},
                    prof, prefs, role_tier="adjacent", location_status="ambiguous")
    assert core["fit_score"] > adj["fit_score"]
    assert core["match_level"] == "HIGH" and adj["match_level"] != "HIGH"


def test_experience_extraction():
    from src.matching.scoring import extract_min_experience
    assert extract_min_experience("3+ years of experience in Python; 5+ years preferred") == 3
    assert extract_min_experience("2-4 yrs of relevant experience") == 2
    assert extract_min_experience("Minimum 5 years in backend") == 5
    assert extract_min_experience("Open to 2027 graduates and freshers") == 0
    assert extract_min_experience("We have 20 offices and great people") is None


def test_go_skill_is_whole_word():
    from src.matching.scoring import skill_overlap
    matched, _, _ = skill_overlap("a good engineer who loves going outside", ["Go", "Python"])
    assert matched == []
