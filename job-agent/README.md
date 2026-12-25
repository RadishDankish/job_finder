# job-agent (Python collector)

The full guide — how to run it, and lessons on how every part works — is in the
[project README](../README.md).

Quick commands (run in this folder):

```powershell
python -m pip install -r requirements.txt   # once
python -m src.main                           # full run
python -m src.main --companies "CRED"        # a few companies
python -m src.main --rescore                 # re-judge stored jobs, no scraping
python -m pytest                             # tests
```
