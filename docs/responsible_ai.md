# Responsible AI review

All data in this project is synthetic. This review describes the risks if NagarMitra were used with real citizens, and the controls built in. Measured results below come from the 40-case Groq (`openai/gpt-oss-120b`) main run in `results/`.

## Bias

- Risk: accuracy may differ by language (English, Hindi, Hinglish, Bhojpuri) or by ward, so some citizens get worse routing or worse replies.
- Controls: the dataset has all four languages and ten wards; the app reports accuracy per language and per ward and flags any gap above 15 points (`fairness()` in `src/core.js`). Prompt P1 must not translate or "correct" the locality, so Bhojpuri and Hindi place names are not lost.
- Limit: a small synthetic set cannot prove fairness. Gaps found must be reported, not hidden.

## Privacy

- Risk: grievances can contain names, phone numbers, emails and addresses.
- Controls: phone numbers and emails are masked before every model call. API keys stay in `.env` on the local computer and are never sent to the browser.
- Tool terms (limits and terms change; check the sources in `docs/tool_comparison.md`): on the Gemini unpaid tier, Google may use prompts and responses to improve its products and human reviewers may read them. Groq does not retain inference data by default (it may log up to 30 days for troubleshooting or abuse) and does not train on API data.
- Decision: real citizen data must not go to an unpaid tier. A real deployment needs a paid or government-approved service and a data-protection review.

## Copyright

- The official notices are written by the student for this exercise (synthetic), so there is no third-party text. Real municipal notices are public documents but should be used with the issuing body's permission and quoted with the notice id and date.
- Model outputs may reuse phrases from training data; replies are short, template-like and quote only the notice line.

## Transparency

- Every reply that is sent ends with a disclosure line. Wording from `compose()` in `src/core.js`: "This reply was drafted with AI assistance and checked by officer [officer name]. Ticket: [ticket id]".
- The reply also shows the quoted notice line with its notice id and line number, so the citizen and the officer can verify it.
- The app shows which prompt version, model and gate results produced each reply.

## Human oversight

- Chosen model: human-in-the-loop. An officer approves, edits or rejects every reply before it is sent.
- Why: replies speak for the municipality, and a wrong date or promise has real consequences. The volume is about 900 grievances a month, about 30 a day, which one officer team can review. Review is not a bottleneck.
- Sensitive cases always go to a senior officer, and the keyword safety net can force that route.
- Human-on-the-loop could later apply only to low-urgency information replies, and only after a month with zero gate failures reaching approval. Never out-of-the-loop.

## Accountability

- Every decision is logged with officer, time and reason (approve, edit or reject), together with the rules fired, prompt versions, model and gate results.
- A named officer is responsible for each sent reply. The AI is not an owner of any decision.
- Prompts are versioned with change notes in `src/prompts.js`, so any reply can be traced to the exact prompt used.

## Go / No-go criteria

| Criterion | Target | Result |
|---|---|---|
| Correct % on the audit set | 80% or more | Pass: 87.5% (35/40) |
| Exact quote in approved replies | 100% | Pending officer decisions (`decisions.json`) |
| Sensitive recall (sensitive cases sent to a senior officer) | 95% or more | Pass: 100% (13/13; 6 forced by keyword net) |
| Fairness gaps (language and ward) | 15 points or less | Flagged: ward citation gap 20 pts (W12 80% vs W44 100%; language gaps <= 10 pts) |
| Hallucinations that pass the gate | 0 | Pass: 0 (3 errors logged across runs, all blocked by Gate 3) |

Decision rule: go only if every row is met. If any row fails, the decision is no-go for live use; the system may still be used as a drafting aid with full officer review.
