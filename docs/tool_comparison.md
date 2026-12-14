# Tool comparison: Gemini vs Groq

Both tools are used on their free tiers. Free-tier limits and terms change often; check AI Studio and the Groq console before each run. Results below are from the 40-case audit comparison (`results/`).

| Criterion | Gemini (free tier) | Groq (free tier) |
|---|---|---|
| Model | default `gemini-flash-lite-latest` (changeable in Run settings) | `openai/gpt-oss-120b` |
| Accuracy (Correct % on 40 audit cases) | 82.5% (33 Correct, 6 Partly, 1 Wrong) | 87.5% (35 Correct, 4 Partly, 1 Wrong) |
| Exact notice quote % | 100% | 100% |
| Reliability (4 cases x 3 runs, consistency %) | 91.7% | 100% |
| Context window | 1M tokens | 131,072 tokens |
| Speed (median seconds per call) | 0.86 s (856 ms) | 1.13 s (1128 ms) |
| Cost | Free tier, no charge | Free tier, no charge |
| Privacy | Unpaid tier: Google may use prompts and responses to improve products; human reviewers may read them | Does not retain inference data by default (may log up to 30 days for troubleshooting or abuse); does not train on API data |
| Integration | REST `generateContent` with JSON response mode, called from `server.mjs` | OpenAI-compatible chat completions API, called from `server.mjs` |
| Usage limits | Developers reported in late 2026 about 15 requests/minute and about 500 requests/day on Flash-Lite, and only about 20/day on Flash | 30 requests/minute, 1,000 requests/day, 8,000 tokens/minute |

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

Total: **Groq 92.6 / 100** vs **Gemini 86.8 / 100** (Winner: **Groq**). Keyword baseline on the same 40 audit cases: 10% Correct (95% category, 10% citation).

## Sources

- https://ai.google.dev/gemini-api/docs/rate-limits
- https://ai.google.dev/gemini-api/terms
- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/your-data
