# Workflow

NagarMitra is a four-stage workflow: (1) synthetic grievances, (2) classify and extract location and issue, (3) fairness and format checks, (4) routed ticket plus a draft reply approved by an officer. The diagram below shows the steps, the decisions and the human checkpoints. Claret hexagons are human review. The same diagram is in `docs/workflow.mmd`.

```mermaid
flowchart LR
 subgraph S1["1. Grievance in"]
  direction TB
  A(["Grievance submitted"]) --> B["Mask phone and email"]
 end
 subgraph S2["2. Classify and check"]
  direction TB
  C["P1 classify and extract"] --> D{"Gate 1<br/>valid?"}
  D -- no --> E{{"Retry once,<br/>then officer fixes"}}
  D -- yes --> F["P2 sensitivity<br/>+ keyword net"]
  E --> F
  F --> H{"Sensitive?"}
  H -- yes --> I{{"Senior officer<br/>review"}}
  H -- no --> G["Normal priority"]
 end
 subgraph S3["3. Route and draft"]
  direction TB
  J["Retrieve notice lines"] --> K["P3 draft reply<br/>with citation"]
  K --> L{"Gate 3<br/>passes?"}
  L -- no --> M{{"Blocked:<br/>officer edits"}}
  L -- yes --> N["Rule table<br/>routes ticket"]
  M --> N
 end
 subgraph S4["4. Officer approves"]
  direction TB
  O{{"Officer approves,<br/>edits or rejects"}} --> P["Log decision"]
  P --> Q(["Reply sent with<br/>citation"])
 end
 S1 --> S2
 S2 --> S3
 S3 --> S4
 classDef human fill:#c2410c,stroke:#c2410c,color:#ffffff
 class E,I,M,O human
```

## Stage justification

| Stage | Why it is built this way |
|---|---|
| Stage 1: grievances and masking | The input is synthetic, so no real citizen data is used. Phone numbers and emails are masked before any model call, because the free tiers are external services (see `docs/responsible_ai.md`). |
| Stage 2: classify and extract (P1, Gate 1) | This is the step where a language model helps most: it reads mixed English, Hindi, Hinglish and Bhojpuri text. Output is forced into a fixed JSON contract so a gate can check it. Gate 1 retries once, then hands the case to an officer, so a bad output never moves on silently. |
| Stage 3: fairness and format checks (P2, safety net, retrieval) | Risky cases must never be missed. P2 asks the model, and a keyword safety net can force "sensitive" but never remove it, so a model miss is caught by a simple rule. Retrieval of candidate notice lines is deterministic (same category plus the general notice), so the model cannot cite a notice that was not offered. |
| Stage 4: draft, gate, route, approve (P3, Gate 3, rule table) | P3 writes the reply and must quote one notice line. Gate 3 checks the quote character by character, checks that every number is in the cited line, checks language and script, and blocks promises. Routing uses a plain rule table, not a model, so it can be explained and audited. |

## Human checkpoints

| Checkpoint | Why a human is here |
|---|---|
| H1: officer triages by hand (Gate 1 failed twice) | The model could not produce a valid triage. A human decides instead of guessing. |
| H2: senior officer takes sensitive cases | Safety hazards, health risks, corruption and discrimination claims, vulnerable people and legal or media threats need judgement and accountability that a model does not have. Corruption and discrimination cases are marked confidential. |
| H3: officer edits a blocked reply | Gate 3 found a problem (for example a quote that is not exact). The reply is shown with the failure reasons; the officer corrects it. It is never sent as it is. |
| H4: officer approves, edits or rejects | Every reply speaks for the municipality, so every reply needs a person's approval. The decision, officer, time and reason are logged. |
