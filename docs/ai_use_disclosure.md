# AI use disclosure

| Tool | How it was used |
|---|---|
| Claude (Anthropic) | Under the student's direction, generated the synthetic dataset (grievances, notices, ward table, rules), drafts of the prompts, the app and runner code, the tests, and drafts of the documentation. |
| Gemini (Google, free tier) | A compared model inside the NagarMitra pipeline. Receives only masked synthetic grievances. |
| Groq (llama-3.3-70b-versatile, free tier) | A compared model inside the NagarMitra pipeline. Receives only masked synthetic grievances. |

What the student did:

- Reviewed the gold labels and the synthetic data.
- Ran the tests and the live experiments on their own computer with their own keys.
- Scored and checked the outputs.
- Wrote the reflection and is responsible for the submitted work.

No real citizen data was used. Numbers in the documents come from the baseline test run or from the live runs saved in `results/`; where a run has not been done, the document says "pending live run".

Anything else the student used (add here): ______________________________
