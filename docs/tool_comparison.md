# Tool comparison: Gemini vs Groq

Both tools are used on their free tiers. Free-tier limits and terms change often; check AI Studio and the Groq console before each run. Rows marked "pending live run" are filled from `results/` after the experiments.

| Criterion | Gemini (free tier) | Groq (free tier) |
|---|---|---|
| Model | default `gemini-flash-lite-latest` (changeable in Run settings) | `llama-3.3-70b-versatile` |
| Accuracy (Correct % on 40 audit cases) | pending live run | pending live run |
| Exact notice quote % | pending live run | pending live run |
| Reliability (E3: 10 cases x 10 runs, consistency %) | pending live run | pending live run |
| Context window | 1M tokens | 131,072 tokens |
| Speed (median seconds per call) | pending live run | pending live run |
| Cost | Free tier, no charge | Free tier, no charge |
| Privacy | Unpaid tier: Google may use prompts and responses to improve products; human reviewers may read them | Does not retain inference data by default (may log up to 30 days for troubleshooting or abuse); does not train on API data |
| Integration | REST `generateContent` with JSON response mode, called from `server.mjs` | OpenAI-compatible chat completions API, called from `server.mjs` |
| Usage limits | Developers reported in late 2026 about 15 requests/minute and about 500 requests/day on Flash-Lite, and only about 20/day on Flash | 30 requests/minute, 1,000 requests/day, 12,000 tokens/minute |

Notes on limits:

- Gemini numbers are developer reports, not an official promise. Check https://ai.google.dev/gemini-api/docs/rate-limits and your own AI Studio page.
- Groq is limited by tokens per minute, so the main run takes about 40-60 minutes. The app throttles automatically and can resume.
- One unverified report says Groq free daily limits may drop on 14 December 2026. Run Groq tests early.

## Scoring method

Each tool gets a score out of 100.

| Component | Points | How it is measured |
|---|---|---|
| Correct % | 40 | Share of the 40 audit cases with verdict "Correct" (category, ward, urgency, sensitivity, citation and exact quote all right). Score = 40 x Correct%. |
| Exact quote | 25 | Share of replies whose quoted text is an exact copy of the cited notice line. Score = 25 x exact%. |
| Reliability | 15 | E3 consistency: how often repeated runs of P3 on the same case give the same cited line and valid JSON. Score = 15 x consistency%. |
| Speed | 10 | Median latency per call. Fastest tool gets 10; the other gets 10 x (fastest / its median). |
| Limits | 10 | How much of the full call budget can be run per day within the free limits (computed from the limits above on the day of the run). Score = 10 x min(1, calls per day / calls needed). |

Total: pending live run. The no-AI baseline is shown beside both tools for context.

## Sources

- https://ai.google.dev/gemini-api/docs/rate-limits
- https://ai.google.dev/gemini-api/terms
- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/your-data
