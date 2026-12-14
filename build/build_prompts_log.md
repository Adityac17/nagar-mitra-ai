# Build prompt log (source for the prompt documentation)
Prompts are quoted VERBATIM from the student's chat with Claude (typos kept, as in the Sherpa doc). Notes under each are context for writing "Thinking behind this prompt" and "What it produced".

## B1. Project kickoff  (Claude.ai chat, Claude Opus 5.5 — 12 December 2026, 11:17)
Type: Human-to-Claude conversational prompt, with 3 attached images of the case-study brief (Case Study 140, pages 1-3)
Full prompt text:
this is my ai tools project create it, also give me a temp link so i can view the final proejct 
also after reading the ps list what you need from me and after that complete the work and notify me
Notes: Attaching the problem statement as images instead of retyping it gave Claude the exact rubric (objectives, outcomes, deliverables, variant E parameters). Asking for "what you need from me" first made Claude ask before building, so stack/tools/keys were decided up front instead of guessed. Asking for a temp link = a hosted view of the finished app.
What it produced: Claude read the brief, checked which free AI APIs its workspace could reach, flagged that real accuracy numbers must come from real model runs (not invented), and asked 4 setup questions.

## B2. Setup decisions  (same chat, answers to Claude's 4 multiple-choice questions)
Type: Human answers to clarifying questions
Full prompt text:
Stack: Single-page web app (Recommended)
Tools: Gemini Flash + Groq Llama (Recommended)
Live runs: I paste keys in the app (Recommended)
Details: i'll add the format after youve created the app and also work in the folder names ai tools final in documnets<5. coursework< ai tools
Notes: Choosing a single-page app gave a shareable link and a viva demo with no install. Choosing two API-based free tools meant both could be tested automatically on the same inputs. Keeping API keys on his own computer (in .env, never in chat) follows the brief's rule "Never paste passwords, API keys or personal records into an AI tool". Folder path told Claude where the project lives.
What it produced: dataset (100 synthetic grievances, 4 languages, 10 wards, 12 invented notices), prompt library P1-P3 v1-v3, pipeline engine with validation gates, local server for Gemini/Groq, tests with mock models.

## B3. Time check  (same chat, 11:33)
Type: Human-to-Claude conversational prompt
Full prompt text:
how long would it take to complete ??
What it produced: an estimate split into Claude's remaining build time, the student's part (keys + ~1 hour of rate-limited runs) and report writing; plus a warning about a possible Groq free-limit cut on 14 Dec.

## B4. Model split instruction  (same chat, 11:34)
Type: Human-to-Claude workflow instruction
Full prompt text:
do the thinking work with opus 5.5 and give the grunt work to sonnet 
I need the tokens
Notes: Splits design/judgement (Opus) from large mechanical builds (Sonnet subagents) to save usage. Opus wrote detailed briefs (see B9) and reviewed every result with screenshots before publishing.
What it produced: two Sonnet agents in parallel — one built the app UI (11 tabs, tested in a headless browser), one wrote the docs (README, canvas, workflow, prompt library, responsible AI, tool comparison, AI-use disclosure). App published as a private hosted link; project zip delivered.

## B5. Simplify UI and change theme  (same chat, 12 December 2026, 21:17)
Type: Human-to-Claude design feedback prompt
Full prompt text:
lets the make ui more simple and change the colour theme also
What it produced: Opus decided the new structure (11 tabs -> 5: Overview, Prompts, Run & review, Results, Responsible AI; long tables folded into expandable sections; blue/neutral theme with dark mode) and a Sonnet agent implemented it; all features kept; republished.

## B6. Report, PPT, viva script and theme options  (same chat, 14 December 2026, 08:44)
Type: Human-to-Claude conversational prompt with 2 attachments (previous Case Study 75 report PDF and presentation PPTX as format references)
Full prompt text:
report nd ppt format attached for your refernce also create a viva script in layman for me to explain what this project actuallt does and also suggest me 5 more colour theme variations
Notes: Giving earlier submissions as format references makes the new deliverables consistent with what the college already accepted. "In layman" = plain words for the viva.
What it produced: report + PPT generators in the Case Study 75 format (fill automatically from results, "pending" where no data, never invented); a viva script doc (pitch, stages with analogies, demo order, results talk track, 13 likely questions, how to modify live); 5 theme previews (Civic teal, Saffron and charcoal, Indigo ink, Night desk, Monochrome print).

## B7. Theme choice  (same chat, 14 December 2026, 09:11 and 09:17)
Type: Human-to-Claude instruction (sent from the theme preview buttons)
Full prompt text:
Apply the Civic teal theme to the NagarMitra app
Apply the Saffron and charcoal theme to the NagarMitra app
What it produced: palette swapped in the app's CSS tokens (light + dark), nav bar and workflow diagram recoloured, checked in a browser in both modes, republished. Saffron and charcoal is the current theme.

## B8. Prompt documentation  (same chat, 14 December 2026, 09:17 and 09:22)
Type: Human-to-Claude conversational prompt with 1 attachment (Sherpa_Prompt_Engineering_Documentation.docx as format reference), then a correction
Full prompt text:
this is a prompt documentation from my old projects create a same one for this and keep the same format as it is from the original one i send you
uhm the prompt documenation contains what promp i used to build the project rather than the prompt builder in the nagar mitra
Notes: The first version documented only the app's internal prompts; the correction clarified that, like Sherpa, the document should log the prompts used to build the project, with the tested in-app prompts at the end.
What it produced: this document.

## B9. Claude-to-Sonnet build briefs  (written by Claude Opus for Claude Sonnet subagents, 12-14 December 2026)
Type: Agentic coding agent prompts (written by Claude, not by the student; analogous to the Sherpa "Antigravity Master Build Prompt")
Prompt summaries (full texts are long; summarise as a table or bullet list, do not invent wording):
- App UI build brief: build a single self-contained HTML app around the tested engine (core.js, prompts.js, data.json); hard constraints for hosted sandbox (no external fetch, no alerts/downloads, escape all data, localStorage try/catch, mobile 360px); 11 tabs with exact contents (overview + problem canvas, mermaid workflow with start/process/decision/human-review shapes, prompt library with versions, dataset, run experiments E1-E4 with throttling and resume, officer console with timers, evaluation incl. scored 40-case table + 10-run reliability + hallucination log + business-question answer + fairness, tool comparison with weighted score, responsible AI with computed go/no-go, improvement log, decision log); verify with Playwright and a mock model; leave no test data.
- Docs brief: README run guide, .env.example, problem canvas, workflow diagram, generated prompt library, responsible AI review, tool comparison template, AI-use disclosure; use only measured baseline numbers; everything else "pending live run".
- Restyle brief: 5 tabs, new neutral/blue theme with dark mode, fewer nested boxes, consistent status chips, keep every feature, old links still work, re-test.
- Report + PPT generator brief: copy the Case Study 75 report/PPT format exactly; report = cover + index + max 3 body pages; PPT built on the original deck as template with speaker notes; numbers computed from results files, null -> "pending"; test with clearly-labelled mock data and ship none of it.
- Prompt documentation brief: copy the Sherpa .docx format using the file itself as the base.
Notes: Each brief states the goal, the existing files to read, hard constraints, exact content, and a verification step with screenshots, so the agent can finish without asking questions and Opus can check the result.
