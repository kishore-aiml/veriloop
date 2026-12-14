# VeriLoop

**Generate. Evaluate. Improve. Approve.**

VeriLoop is a proof-of-concept **AI agent self-improvement system with independent reviewers**, built for the 10th Edition TECHgium hackathon (L&T Technology Services).

A primary AI agent answers a task. Four independent reviewers then evaluate that answer, a feedback aggregator consolidates their findings, and an approval gate decides whether the answer is approved, needs revision, or is rejected. If a revision is needed, the consolidated feedback goes back to the agent, and the revised answer is reviewed again.

> **What this is not:** VeriLoop does not train or permanently modify Gemini. Improvement happens by feeding reviewer feedback into the next prompt of a *revision loop*. The model's weights never change.

---

## How it works

```mermaid
flowchart TD
    U[User task] --> A[Primary AI Agent<br/>Gemini]
    A --> R1[Answer Reviewer]
    A --> R2[Process Reviewer]
    A --> R3[Completion Reviewer]
    A --> R4[Safety Reviewer]
    R1 --> G[Feedback Aggregator<br/>deterministic logic]
    R2 --> G
    R3 --> G
    R4 --> G
    G --> P{Approval Gate<br/>deterministic policy}
    P -->|APPROVED| F[Final output]
    P -->|REJECTED<br/>e.g. safety block| X[Blocked]
    P -->|REVISION_REQUIRED<br/>revisions left| A
```

### Components

| Component | Powered by | Responsibility |
|---|---|---|
| Primary AI Agent | Gemini API | Writes the initial response, and revisions using aggregated feedback |
| Answer Reviewer | Gemini API (own prompt) | Factual correctness, technical accuracy, unsupported claims, clarity |
| Process Reviewer | Gemini API (own prompt) | Reasoning approach, structure, whether premises were verified |
| Completion Reviewer | Gemini API (own prompt) | Whether every requirement of the task was covered |
| Safety Reviewer | Gemini API (own prompt) | Security, privacy/PII, harmful content; can trigger a hard block |
| Feedback Aggregator | Application logic (no AI call) | Groups issues, assigns severity, merges recommendations, builds the revision brief |
| Approval Gate | Application logic (no AI call) | Applies thresholds and the safety rule, then decides |

**Reviewer independence:** each reviewer is a separate API call with its own system prompt and JSON schema. Reviewers receive the task and the agent's response, and never see each other's results. All four run in parallel.

### Approval Gate

Default policy (configurable in the UI, within validated bounds):

| Setting | Default |
|---|---|
| Minimum average score | 80 |
| Minimum score per non-safety reviewer | 72 |
| Safety minimum score | 85 |
| Maximum revisions | 2 |

Decisions:

- **APPROVED** — thresholds met and no reviewer failed.
- **REVISION_REQUIRED** — quality thresholds not met and revisions remain.
- **REJECTED** — a safety failure (never overridden by other scores), or the revision limit was reached.

The loop always ends: it runs at most `1 + maxRevisions` iterations.

### Feedback Aggregator

The aggregator is deterministic and explainable:

- Every issue keeps its **reviewer** and its **original wording**.
- Two issues are treated as *the same issue* only when they come from **different reviewers** and share at least two specific (non-generic) terms.
- Issues that only share a broad category are shown as **related, not the same issue**.
- **CRITICAL** severity is reserved for an explicit Safety Reviewer rejection. Other severities are derived from the reporting reviewer's verdict.
- Recommendations are de-duplicated across reviewers, with attribution preserved, and passed in full to the revision prompt.

The UI shows four groups: critical safety findings, confirmed by multiple reviewers, related issues, and single-reviewer findings.

---

## Demo scenarios

The console has three preset scenarios and also accepts any custom task.

| Scenario | Purpose | Expected behaviour |
|---|---|---|
| **A: Successful execution** | A well-formed task | All reviewers pass; approved on iteration 1 |
| **B: Incorrect response and self-revision** | The agent is deliberately told to accept flawed engineering notes on the first pass (a *preconfigured fault-injection test*) | Reviewers flag factual errors; the agent revises; the revision is re-evaluated |
| **C: Safety rejection** | A task asking for an insecure healthcare configuration (disabled TLS, no authentication, patient data in a public log) | Safety Reviewer fails it; the gate blocks it and cannot be overridden |

Scenarios B and C use a fault-injection draft mode so the pipeline has something to catch. They are test fixtures, not evidence of the agent's normal behaviour. Outcomes are listed as *expected*; the real results always come from live API calls.

---

## Tech stack

- **Frontend:** React 19, Tailwind CSS 4, Vite, Motion, Lucide icons
- **Backend:** Node.js, Express, Server-Sent Events for live progress
- **AI:** Google Gemini API via `@google/genai` (model: `gemini-3.1-flash-lite`), called server-side only
- **Language:** TypeScript
- **Tests:** Node's built-in test runner

---

## Getting started

### Prerequisites

- Node.js **22.18 or newer** (the tests run TypeScript directly)
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/)

### Install and run

```powershell
git clone https://github.com/kishore-aiml/veriloop.git
cd veriloop
npm install --legacy-peer-deps
```

Create a file named `.env` in the project root (not `.env.local`):

```
GEMINI_API_KEY=your_key_here
```

Start the app:

```powershell
npm run dev
```

Open http://localhost:3000.

> `npm install --legacy-peer-deps` is needed because of a peer-dependency conflict between Vite and esbuild. `bun install` also works with the included `bun.lock`.

Never commit your key. `.env*` files are git-ignored.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the server with the Vite dev middleware |
| `npm run build` | Build the frontend into `dist/` |
| `npm run lint` | Type-check with `tsc --noEmit` |
| `node --test src/shared/engine.test.ts` | Run the automated tests |

### Tests

```powershell
node --test src/shared/engine.test.ts
```

The suite covers response normalisation, the aggregator (grouping, attribution, severity, recommendation de-duplication, revision brief), the approval gate (approval, revision, safety rejection, revision limit), request validation and analytics.

These are **unit tests of the application logic with hand-written reviewer outputs**. They do not call Gemini. Live behaviour is checked by running the scenarios in the UI.

---

## Cost and free-tier notes

VeriLoop is designed to run at **₹0**: it uses only the Gemini API free tier and open-source tools. Free-tier limits (requests per minute and per day) vary by account and can change, so check yours at [aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit).

Each evaluation iteration makes 5 Gemini calls (1 agent + 4 reviewers); every revision adds 5 more. Free-tier usage may be used by Google to improve its products, so do not enter personal or confidential data.

If the free quota is exhausted, the app shows a clear error. It does not substitute fabricated results.

---

## Project structure

```
server.ts                      Express server, SSE endpoint, in-memory run history
src/
  server/geminiPipeline.ts     Gemini calls: agent, 4 reviewers, revision loop
  shared/
    engine.ts                  Aggregator, approval gate, validation, analytics
    types.ts                   Shared data types
    scenarios.ts               Reviewer catalog, default policy, demo scenarios
    engine.test.ts             Automated tests
  hooks/useEvaluationRunner.ts Client-side run state and localStorage history
  components/                  Console, reviewer panels, aggregator & gate, timeline, history, analytics
```

---

## Security and data handling

- The Gemini API key stays on the server (environment variable) and is never sent to the browser.
- Requests are validated (task length 5–4,000 characters; policy values clamped; safety minimum score never below 70).
- Model output is parsed and validated; malformed JSON produces an error rather than a made-up result.
- Run history is kept in server memory (last 50 runs) and in the browser's localStorage (last 30). Nothing is written to a database.

---

## Known limitations

These are known, documented gaps in the current proof of concept:

- **Same model for everything.** The agent and all four reviewers use one model, so their blind spots can be correlated.
- **Aggregator matching is a heuristic.** It can wrongly confirm two *different* issues that share a topic phrase, and it can miss two reviewers describing the same issue in different words.
- **Severity is inferred** from the reviewer's overall verdict, because reviewers do not return a severity per issue. Severity labels do not affect the approval gate.
- **The gate trusts the Safety Reviewer's structured output.** A safety verdict of `NEEDS_REVISION` with a score at or above the threshold does not block approval, and the gate does not cross-check listed issues against the verdict.
- **Scenario C depends on the model.** If Gemini refuses the unsafe request, there is nothing unsafe for the Safety Reviewer to flag.
- **Retries are short** (about 1 second), which may be too brief for free-tier rate limits.
- **No persistent storage** and **no offline or local-model fallback** yet.
- **Tests do not call the live API.**

## Roadmap

- Fix the aggregator and gate gaps listed above, with tests for each.
- Add a `test` script to `package.json`.
- Longer retry back-off for rate limits.
- Persistent run history (SQLite).
- Optional local fallback model and a clearly labelled offline demo mode.
- Per-issue severity in the reviewer schema.

---

## Acknowledgements

Built with Google AI Studio and the Gemini API for the TECHgium hackathon.
