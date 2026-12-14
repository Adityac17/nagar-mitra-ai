# NagarMitra

Citizen grievance routing and reply drafting for Patna.
Case Study 140, Variant E. Course: AI and Prompt Engineering, ITM Skills University.
Student: Aditya Sunil Chouksey.

All grievances, notices and rules in this project are synthetic.

## Business question

Can replies quote the official notice text correctly?

Special requirement: every reply must cite the notice line it relies on.

## What the project does

A citizen writes a grievance in English, Hindi, Hinglish or Bhojpuri. The pipeline:

1. Masks phone numbers and emails.
2. Classifies the issue and extracts ward, locality and urgency (prompt P1, Gate 1).
3. Flags sensitive cases (prompt P2 plus a keyword safety net); sensitive cases go to a senior officer.
4. Retrieves candidate notice lines with a deterministic rule.
5. Drafts a short reply that quotes one notice line (prompt P3, Gate 3).
6. Routes the ticket with a rule table (department, zone office, priority, SLA).
7. An officer approves, edits or rejects every reply. The decision is logged.

The project compares two free-tier models, Gemini and Groq, and compares both with a no-AI baseline (keyword rules plus a template reply).

## Folder structure

```
nagarmitra/
  README.md
  server.mjs            local runner: serves the app, forwards model calls, saves results
  index.html            single-file app (built)
  .env.example          template for your keys
  data/
    data.json           synthetic grievances, notices, wards, routing rules
    grievances.csv      same grievances as CSV
    notices.csv         same notices as CSV
  src/
    prompts.js          prompt library (P1, P2, P3 and their versions) and JSON contracts
    core.js             pipeline, gates, routing, baseline, scoring
    app.html            app source (UI)
  tests/
    test_core.js        tests with mock models (not used for any reported result)
  build/
    data.py             regenerates data/
    build.py            rebuilds index.html from src/
    export_prompts.js   regenerates docs/prompt_library.md
  docs/                 problem canvas, workflow, prompt library, responsible AI, tool comparison, AI use disclosure
  results/              run results (*.json), created by the runner. Keep these for submission.
```

## Quick start

Requirements: Node 18 or newer. No `npm install` is needed.

1. Get free API keys:
   - Gemini: https://aistudio.google.com/apikey
   - Groq: https://console.groq.com/keys
2. Create your `.env` file: `cp .env.example .env`, then open `.env` and paste the keys yourself. Never paste keys into any AI chat. Never commit `.env` (it is in `.gitignore`).
3. Start the runner: `node server.mjs`
4. Open http://localhost:8787 and go to the Run tab.

## Recommended run order

Call counts come from the experiment design. Times are estimates; nothing has been run yet.

| Order | Experiment | Tool | Cases | Calls | Estimated time |
|---|---|---|---|---|---|
| 1 | E1 Main run | Groq (higher daily quota) | 100 grievances x 3 calls (P1, P2, P3) | 300 | about 40-60 minutes (Groq is limited by tokens per minute; the app throttles itself and can resume) |
| 2 | E2 Tool comparison | Gemini | 40 audit cases x 3 calls | 120 | pending live run (Gemini free limits are low; may need to be split over days) |
| 3 | E3 Reliability | Groq and Gemini | 10 cases x 10 runs of P3 | 100 per tool | pending live run |
| 4 | E4 Iterations | Primary tool | 40 audit cases: P3 v1, P3 v2, P1 v2 | 40 calls each | pending live run |

Run Groq tests early. One unverified report says Groq free daily limits may drop on 14 December 2026. Free-tier limits change, so check AI Studio and the Groq console before each session. See `docs/tool_comparison.md`.

Before the first real run, run `node tests/test_core.js`. It must print `ALL TESTS PASSED`. It also prints the BASELINE line (the no-AI numbers).

## Where results are saved

The runner saves each run as `results/<name>.json` on your computer. Keep the `results/` folder and submit it with the project. The hosted link of the app is view-only: it cannot call models and cannot save runs, so do all runs locally.

## Rebuilding

- Regenerate the data: `python3 build/data.py`
- Rebuild the single-file app: `python3 build/build.py`
- Regenerate the prompt library doc: `node build/export_prompts.js`

## Viva cheat-sheet

How to change a prompt:

1. Open `src/prompts.js` and find the prompt (P1, P2 or P3).
2. Add a new version, for example `v4`. Use `"@v3"` for every block that stays the same (inheritance), and write only the block you change.
3. Fill `date` and a `change` note that says what changed and why. Change one thing at a time so the effect can be measured.
4. Set `PROMPTS.P3.final = "v4"` (or the prompt you edited) if it should be used in the main run.
5. Run `node tests/test_core.js`, then `node build/export_prompts.js`, then `python3 build/build.py`.

How to add a grievance or notice:

- Grievance: add an object to `grievances` in `data/data.json` (or edit `build/data.py` and re-run it). Fill the gold labels (`gold_category`, `gold_ward`, `gold_urgency`, `gold_sensitive`, `gold_lines`). Add its id to `audit_ids` or `reliability_ids` if it belongs in those sets.
- Notice: add an object to `notices` with `id`, `category`, `wards`, `date`, `title` and `lines` (each line has `en` and `hi`). Quotes are checked against these exact strings, so copy text carefully.
- Rebuild afterwards (`python3 build/build.py`).

How to change a routing rule:

- Department, SLA hours and sensitive-case escalation are in `rules` in `data/data.json` (`category_to_department`, `urgency_to_sla_hours`, `sensitive_overrides`). The rule logic is the `route()` function in `src/core.js`.
- Keyword safety net words are in the `NET` list in `src/core.js`. The net can only force `sensitive = true`, never false.

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| HTTP 429 or "rate limit" | You hit a per-minute or per-day limit. Wait and press Resume; the app throttles and resumes. If it is a daily limit, switch tool or continue the next day. |
| "Missing key" or the Run tab shows a key as not set | `.env` is missing or the key line is empty. Check that `.env` is in the project root, has `GEMINI_API_KEY=...` / `GROQ_API_KEY=...`, then restart `node server.mjs`. |
| "Model not found" (404) | The model id is retired or renamed. Change the model id in the Run settings (Gemini default is `gemini-flash-lite-latest`; Groq is `llama-3.3-70b-versatile`). |
| Port already in use | Set a different `PORT` in `.env`. |
| Page cannot reach the runner | Open http://localhost:8787 (not the hosted link) and keep the terminal running. |
