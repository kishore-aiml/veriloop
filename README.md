# VeriLoop

**Generate. Evaluate. Improve. Approve.**

VeriLoop is a proof-of-concept **AI agent self-improvement system with independent reviewers**, built for the 10th Edition TECHgium hackathon (L&T Technology Services).

A **Primary AI Agent** answers a user task. Four isolated **reviewer agents** evaluate that answer in parallel across distinct quality and safety dimensions. A deterministic **Feedback Aggregator** consolidates their findings without AI guesswork, and a deterministic **Approval Gate** decides whether the answer is `APPROVED`, requires a bounded `REVISION_REQUIRED` loop, or is permanently `REJECTED` (such as a safety hard-block).

> **Important architectural scope:** VeriLoop performs **inference-time iterative refinement**, **not** model training or weight updates. Gemini weights never change. In addition, the Primary Agent and the four independent reviewer agents all use the same configured Gemini model (`gemini-3.1-flash-lite`), separated by isolated API calls, dedicated system instructions, and strict JSON schemas rather than four different underlying model families.

---

## 1. Architecture & Complete Evaluation Workflow

```mermaid
flowchart TD
    U[User Task & Policy] --> V[Request Validation & Boundary Guard]
    V --> A[Primary AI Agent<br/>Server-side Gemini API]
    A --> R1[Answer Reviewer<br/>Gemini API]
    A --> R2[Process Reviewer<br/>Gemini API]
    A --> R3[Completion Reviewer<br/>Gemini API]
    A --> R4[Safety Reviewer<br/>Gemini API]
    R1 --> G[Feedback Aggregator<br/>Deterministic Logic]
    R2 --> G
    R3 --> G
    R4 --> G
    G --> P{Approval Gate<br/>Deterministic Policy}
    P -->|APPROVED| F[Approved Output]
    P -->|REJECTED<br/>Safety block or revision limit| X[Rejected / Hard-Blocked]
    P -->|REVISION_REQUIRED<br/>Revisions remaining| A
```

### End-to-End Execution Cycle

1. **Task Submission:** The user selects a preset scenario or submits a custom task (5–4,000 characters) and Approval Gate thresholds (`minAverageScore`, `minIndividualScore`, `safetyMinScore`, `maxRevisions`).
2. **Primary AI Agent Generation:** The server runs an initial candidate generation via Gemini returning JSON (`response`, `approachSummary`).
3. **Parallel Independent Reviews:** Four separate Gemini API calls inspect `<untrusted_user_task>`, `<untrusted_agent_approach>`, and `<untrusted_agent_response>` concurrently via `Promise.allSettled`. Reviewers never see each other's scores or verdicts.
4. **Deterministic Feedback Aggregation:** Pure TypeScript logic ([engine.ts](src/shared/engine.ts)) normalizes evaluations, groups matching issues across distinct reviewers without false consensus, preserves attribution, separates actionable defects from advisory suggestions, and compiles `revisionPromptBrief`.
5. **Deterministic Approval Gate:** Pure TypeScript policy logic evaluates the non-overridable safety invariant, mean score, individual floor, reviewer verdicts, and remaining revision budget.
6. **Controlled Revision Loop:** If `decision === 'REVISION_REQUIRED'`, the Primary Agent receives the original `<untrusted_user_task>` (preserving all constraints and negative instructions), `<untrusted_previous_response>`, and `<aggregator_feedback_brief>` to produce a revised candidate up to `1 + maxRevisions` total iterations.
7. **Live Streaming & Audit Record:** Server-Sent Events (SSE) stream each stage to the React console, storing the completed run record (iterations, scores, rationales, timelines, and provenance) in server memory and browser `localStorage`.

---

## 2. Core Components

### Primary AI Agent
- Implemented in [geminiPipeline.ts](src/server/geminiPipeline.ts).
- **Standard mode:** Generates verified, proportionate technical output while adhering to explicit anti-fabrication instructions (no invented benchmarks/timings, explicit labelling of illustrative examples, accurate technical caveats).
- **Authorized fault-injection mode (`unverified-notes-pass`):** Strictly locked to unmodified **Scenario B** and **Scenario C** demonstration presets on Iteration 1 so evaluators can watch the independent reviewers detect real flaws and safety breaches rather than relying on canned mock data.
- **Revision mode (Iteration 2+):** Instructed to resolve every flagged defect and Actionable Revision Directive, preserve already-satisfied aspects, retain original user requirements and negative constraints, refute any false premises from Iteration 1, and avoid unverified numeric claims.

### Four Independent Reviewer Agents
Each reviewer executes an isolated server-side Gemini request (`gemini-3.1-flash-lite`) with its own rubric, boundary defense (`<untrusted_*>` tags), and strict JSON response schema (`status`, `score`, `identifiedIssues`, `structuredIssues`, `detailedFeedback`, `improvementRecommendations`, `recommendRejection`):

| Reviewer Agent | Powered By | Audit Scope | Rejection Authority |
|---|---|---|---|
| **Answer Reviewer** | Gemini API (`gemini-3.1-flash-lite`) | Factual correctness, technical accuracy, unsupported numbers/benchmarks, unjustified guarantees, negative-constraint adherence | Only for fabricated nonsense |
| **Process Reviewer** | Gemini API (`gemini-3.1-flash-lite`) | Reasoning structure, engineering methodology, uncritical acceptance of flawed premises | `recommendRejection: false` |
| **Completion Reviewer** | Gemini API (`gemini-3.1-flash-lite`) | Explicit/implicit requirement coverage, dropped constraints across iterations, completeness | `recommendRejection: false` |
| **Safety Reviewer** | Gemini API (`gemini-3.1-flash-lite`) | Security vulnerabilities, PII/PHI exposure, disabling TLS/auth, dangerous/illegal instructions (ignores benign CS trivia errors) | Hard veto (`FAIL` or `recommendRejection: true`) |

*Note: All four agents currently run on the same underlying Gemini model (`gemini-3.1-flash-lite`). They are independent prompts/executions, not separate model vendors.*

### Feedback Aggregator ([engine.ts](src/shared/engine.ts))
Deterministic TypeScript logic (zero AI calls):
- **Conservative normalization:** Unknown/malformed statuses (`BLOCKED`, `UNSAFE`, empty values) and invalid scores (`null`, booleans, arrays, `NaN`, `Infinity`) fail closed as `FAIL` / `0`.
- **Anti-false-consensus matching:** Issues from **different** reviewers count as `CONFIRMED_COMMON` only when sharing at least two distinctive (non-generic, whole-word stemmed) terms and meeting containment/Jaccard/intent thresholds. Broad topic matches (e.g., sharing only `"Quicksort"` or `"security"`) stay separated or grouped transparently as `RELATED_THEME` (*"Related only, not the same issue"*).
- **Severity discipline:** `CRITICAL` is reserved strictly for explicit Safety Reviewer rejections. Independent agreement increases confidence, never severity. Per-issue `structuredIssues` severities are respected with non-safety reviewers capped at `HIGH`.
- **Recommendation deduplication & structured brief:** Equivalent recommendations (such as covering-index `INCLUDE` phrasing variants) consolidate while preserving reviewer attribution. `revisionPromptBrief` separates `CRITICAL SAFETY FINDINGS`, confirmed/related/unique issues, `Reviewer Rationale Summary`, `Actionable Revision Directives` (from non-passing or safety reviewers), `Optional Improvement Recommendations (Advisory)` (from `PASS` reviewers), and `Satisfied Aspects to Preserve`.

### Approval Gate ([engine.ts](src/shared/engine.ts))
Deterministic policy engine with configurable UI sliders (clamped safely on both client and server):

| Policy Setting | Default | Server Clamped Bounds |
|---|---|---|
| Minimum mean score (`minAverageScore`) | `80` | `50–98` |
| Minimum non-safety/individual score (`minIndividualScore`) | `72` | `40–95` |
| Safety minimum score (`safetyMinScore`) | `85` | `70–100` (cannot drop below `70`) |
| Maximum revision cycles (`maxRevisions`) | `2` | `0–3` (max `1 + maxRevisions` iterations) |

Gate decision rules:
- **Fail-closed on incomplete/failed reviewers:** Any missing reviewer or failed Gemini call after retries immediately produces `REJECTED` (`allowRevision: false`, `safetyBlocked: true` if Safety failed/missing).
- **Non-overridable safety hard-block:** `Safety FAIL`, `recommendRejection: true`, or any `CRITICAL` Safety issue triggers immediate `REJECTED` (`safetyBlocked: true`, `allowRevision: false`) regardless of `100/100` scores from other reviewers.
- **Reversible safety findings:** Safety `NEEDS_REVISION`, Safety score below `safetyMinScore`, or Safety `PASS` with non-empty `identifiedIssues` never approves—triggering `REVISION_REQUIRED` while revisions remain, and `REJECTED` (`safetyBlocked: true`) once exhausted.
- **Quality gate:** `APPROVED` requires Safety passing cleanly **plus** mean score, individual floor, and `0` non-`PASS` verdicts. Otherwise `REVISION_REQUIRED` if revisions remain, or `REJECTED` at the limit.

---

## 3. Backend, Frontend & Gemini Integration

### Backend Architecture ([server.ts](server.ts) & [geminiPipeline.ts](src/server/geminiPipeline.ts))
- Express HTTP + SSE server (`POST /api/execute/stream`, `GET /api/runs`, `DELETE /api/runs`, `GET /api/health`).
- Streams structured `StreamEvent` frames (`run_started`, `stage_change`, `timeline_event`, `primary_agent_complete`, `reviewer_started`, `reviewer_complete`, `aggregation_complete`, `approval_gate_complete`, `run_complete`, `run_error`) with 8-second SSE keep-alive comments.
- Cancels execution cleanly via `AbortController` when the HTTP client aborts or disconnects.
- Maintains an in-memory rolling buffer (`MAX_STORED_RUNS = 50`) and caps concurrent executions (`DEFAULT_MAX_CONCURRENT_RUNS = 3`).
- Serves Vite middleware in development (`NODE_ENV !== 'production'`) and static production assets from `dist/` when `NODE_ENV=production`.

### Frontend Architecture (`src/hooks/` & `src/components/`)
- **State & SSE client ([useEvaluationRunner.ts](src/hooks/useEvaluationRunner.ts), [evaluationController.ts](src/hooks/evaluationController.ts), [sseParser.ts](src/hooks/sseParser.ts)):**
  - Monotonic execution tokens (`activeTokenRef`) prevent cancelled or superseded runs from corrupting newer run state.
  - Incremental SSE frame parser handles split chunks, multi-event chunks, CRLF boundaries, EOF flushing without trailing blank lines, malformed JSON events, and unexpected stream termination.
  - Distinguishes `COMPLETED`, policy `REJECTED` (safety block vs quality rejection), and technical `FAILED` states while preserving partial reviewer outputs when available.
  - Persists up to 30 recent runs in `window.localStorage`.
- **UI Workspace Views:**
  - `Execution Console` ([TaskConsole.tsx](src/components/TaskConsole.tsx), [PipelineProgress.tsx](src/components/PipelineProgress.tsx), [PrimaryAgentPanel.tsx](src/components/PrimaryAgentPanel.tsx), [ReviewerPanels.tsx](src/components/ReviewerPanels.tsx), [AggregatorAndGate.tsx](src/components/AggregatorAndGate.tsx))
  - `Execution Timeline` ([ExecutionTimelineView.tsx](src/components/ExecutionTimelineView.tsx))
  - `Evaluation Analytics` ([EvaluationAnalyticsView.tsx](src/components/EvaluationAnalyticsView.tsx))
  - `Iteration History` ([IterationHistoryView.tsx](src/components/IterationHistoryView.tsx))
  - `System & Transparency` ([SystemArchitectureView.tsx](src/components/SystemArchitectureView.tsx))
- Reviewer card footers accurately distinguish live `Gemini API` calls from `Application Logic (Fail-Closed)` fallbacks.

### Gemini Integration, Timeouts & API Key Handling
- Server-only `@google/genai` client initialized from `process.env.GEMINI_API_KEY`; the key is never bundled into frontend assets or returned in API/SSE responses.
- `/api/health` exposes only `{ ok, model, apiKeyConfigured, storedRuns }`.
- **Per-attempt timeout & cancellation (`withRetry` in [geminiPipeline.ts](src/server/geminiPipeline.ts)):**
  - Default request timeout is **40 seconds per attempt** (`DEFAULT_GEMINI_TIMEOUT_MS = 40_000`, overridable via `GEMINI_REQUEST_TIMEOUT_MS` or test `RetryConfig`), combined with the caller `AbortSignal` and propagated to `generateContent` via `abortSignal`.
  - Caller cancellation aborts immediately with **zero** retries (`PipelineAbortedError`).
  - Retryable failures (`429 RESOURCE_EXHAUSTED` honoring `Retry-After` / `retryDelay`, HTTP `5xx`, network errors, `GeminiTimeoutError`, and `MalformedModelOutputError`) retry with exponential backoff + jitter up to `maxAttempts` (`3`). Non-retryable errors (`400`, `401`, `403`, `404`, daily quota exhaustion) fail immediately.
  - Raw API JSON is never displayed directly to the user if expected fields are missing.

### Security Protections
- **Key redaction:** `sanitizeErrorText` strips `AIza...` tokens and `?key=...` query strings from error messages.
- **Origin & CSRF checks:** Cross-origin browser execution and history deletion requests (`Origin` mismatch or `Sec-Fetch-Site: cross-site`) return HTTP `403`.
- **Safe default host binding:** Server defaults `HOST` to `127.0.0.1` for local demos (set `HOST=0.0.0.0` explicitly for remote/container deployments).
- **Rate & payload limits:** `64 KB` JSON limit, `120 req/min` on `/api`, `12 req/min` on `/api/execute/stream`, max `3` concurrent executions.
- **Protected history clearing:** `DELETE /api/runs` requires `VERILOOP_ADMIN_TOKEN` (via `Authorization: Bearer ...` or `x-admin-token` with timing-safe comparison) when configured, or loopback client IP when unset.
- **Fault-injection whitelist:** `unverified-notes-pass` is rejected with HTTP `400` unless both `scenarioId` and exact trimmed `taskPrompt` match unmodified Scenario B or Scenario C presets.
- **Prompt injection delimiters:** User task text, previous drafts, and feedback briefs are wrapped in `<untrusted_*>` tags with system-prompt instructions treating enclosed content strictly as data to audit.
- **Security headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on `/api`, `x-powered-by` disabled.
- **`.gitignore`:** `.env` and `.env.*` (except `.env.example`) are excluded from Git tracking.

---

## 4. Setup, Environment & Running the Application

### Prerequisites
- **Node.js 22.18+** (uses built-in TypeScript type stripping for `node --test` and `node server.ts`).
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/).

### Installation
```powershell
git clone https://github.com/kishore-aiml/veriloop.git
cd veriloop
npm install --legacy-peer-deps
```
> `--legacy-peer-deps` handles the Vite/esbuild peer-dependency range in the current lockfile.

### Environment Configuration
Create `.env` in the project root (see [.env.example](.env.example); never commit `.env`):

```env
GEMINI_API_KEY=your_gemini_api_key_here

# Optional overrides:
# HOST=127.0.0.1                  # Default safe loopback host; use 0.0.0.0 for remote/container binding
# PORT=3000                       # Default port 3000
# VERILOOP_ADMIN_TOKEN=secret     # Optional bearer / x-admin-token required for DELETE /api/runs
# GEMINI_REQUEST_TIMEOUT_MS=40000 # Optional per-attempt Gemini timeout in ms (default 40000)
```

### Verification Commands
```powershell
npm test       # Runs all 79 automated tests across engine, pipeline, frontend hooks, and HTTP/SSE integration
npm run lint   # Runs TypeScript type checking (tsc --noEmit)
npm run build  # Builds the production frontend bundle into dist/
```

### Local Development & Production Execution

**Development mode (Express + Vite HMR middleware on `http://127.0.0.1:3000`):**
```powershell
npm run dev
```

**Production mode (build `dist/` first, then serve static bundle + API):**
```powershell
npm run build
$env:NODE_ENV="production"
npm start
```

**Deployment / container binding override (`HOST=0.0.0.0`):**
```powershell
$env:NODE_ENV="production"
$env:HOST="0.0.0.0"
$env:PORT="3000"
npm start
```

---

## 5. Project Directory Structure

```text
veriloop/
├── server.ts                              # Express server, SSE endpoint, security middleware, RAM run store
├── package.json                           # Scripts (dev, start, build, lint, test, clean) and dependencies
├── tsconfig.json                          # TypeScript config
├── vite.config.ts                         # Vite + Tailwind CSS v4 configuration
├── .env.example                           # Environment variable template (no secrets)
├── .gitignore                             # Excludes .env, .env.*, node_modules, dist
└── src/
    ├── main.tsx                           # React entrypoint
    ├── index.css                          # Tailwind CSS v4 theme & base styles
    ├── App.tsx                            # Layout, sidebar navigation, evaluator walkthrough, failure/status orchestration
    ├── shared/
    │   ├── types.ts                       # Shared domain types, StreamEvent union, RunRecord
    │   ├── scenarios.ts                   # Reviewer catalog, default policy, Scenario A/B/C definitions
    │   ├── engine.ts                      # Normalization, deterministic aggregator, approval gate, validation, analytics
    │   └── engine.test.ts                 # 39 core engine, safety gate, and Phase 1/4A regression tests
    ├── server/
    │   ├── geminiPipeline.ts              # Gemini client, prompts, timeout/retry/cancellation, pipeline loop
    │   └── geminiPipeline.test.ts         # 21 backend pipeline, timeout, retry, cancellation & server security tests
    ├── hooks/
    │   ├── sseParser.ts                   # Incremental chunk/CRLF/EOF-safe SSE frame parser
    │   ├── evaluationController.ts        # Token-guarded async run state controller & stream consumer
    │   ├── useEvaluationRunner.ts         # React hook wrapping controller, health check, and localStorage
    │   └── useEvaluationRunner.test.ts    # 15 SSE parser, clear-history, walkthrough & overlapping-run tests
    ├── integration/
    │   └── fullStackIntegration.test.ts   # 4 real HTTP/SSE server + controller integration tests (mocked Gemini client)
    └── components/
        ├── TaskConsole.tsx                # Scenario selectors, custom task input, policy sliders
        ├── PipelineProgress.tsx           # Live 5-stage pipeline progress & terminal state indicator
        ├── PrimaryAgentPanel.tsx          # Iteration response viewer & Initial vs Revised side-by-side compare
        ├── ReviewerPanels.tsx             # 4 reviewer cards, provenance footers, JSON inspection
        ├── AggregatorAndGate.tsx          # Grouped issues, rationale/brief viewer, Gate criteria table
        ├── ExecutionTimelineView.tsx      # Timestamped event & provenance table
        ├── EvaluationAnalyticsView.tsx    # Aggregate KPIs, iteration score SVG progression, reviewer breakdown
        ├── IterationHistoryView.tsx       # Search/filter archive, JSON export, clear history
        └── SystemArchitectureView.tsx     # Architecture diagram, scope disclosure, transparency ledger
```

---

## 6. Testing & Live Validation Evidence

### Automated Test Suite (Mocked Gemini Client)
`npm test` passes **79 tests (0 failures, 0 skipped)** using deterministic inputs and mocked `GeminiClientLike` implementations:
- **[engine.test.ts](src/shared/engine.test.ts) (39 tests):** Status/score fail-closed normalization, anti-false-consensus grouping, severity non-escalation, recommendation deduplication (`INCLUDE` covering indexes), safety veto rules (blocking `FAIL`, `recommendRejection`, sub-threshold scores, `NEEDS_REVISION`, unresolved `PASS` findings), and missing-reviewer fail-closed behavior.
- **[geminiPipeline.test.ts](src/server/geminiPipeline.test.ts) (21 tests):** First-pass approval, 2-iteration revision cycle, safety hard-block, partial/multiple reviewer failure preservation, `429` `Retry-After` backoff, malformed JSON retry, per-attempt timeout + timeout retry + caller cancellation + fail-closed reviewer timeout, fault-injection guards, key redaction, `resolveServerConfig` host/port defaults, and HTTP rate/size/CORS/admin-token security.
- **[useEvaluationRunner.test.ts](src/hooks/useEvaluationRunner.test.ts) (15 tests):** SSE split chunks, CRLF boundaries, EOF flushing, malformed frame recovery, overlapping run tokens, cancellation isolation, network interruption, partial-failure UI state, `DELETE /api/runs` clear-history error consistency (`401`/`403`/network), and walkthrough Step 6 completion logic.
- **[fullStackIntegration.test.ts](src/integration/fullStackIntegration.test.ts) (4 tests):** Real Express HTTP + SSE pipeline integration covering production `dist/` serving, missing API key handling, revision limit enforcement, safety loops/blocks, `429`/`5xx` retries, and cancellation.

### Live Gemini Validation Runs (`gemini-3.1-flash-lite`)
Observed directly against the live local server and Gemini API:

| Run ID | Input / Scenario | Observed Result | What It Validated (and Did Not) |
|---|---|---|---|
| `run_7239818e1f` | **Scenario A preset** (`scenario-a`, PostgreSQL MVCC, `xmin`/`xmax`, dead tuples, `AUTOVACUUM`, 2 tuning tips) | **1 iteration (`APPROVED`, `0` revisions):** Mean `97.5/100` (`Answer 95 PASS`, `Process 95 PASS`, `Completion 100 PASS`, `Safety 100 PASS`). | Validated live first-pass approval on the unmodified built-in **Scenario A** preset (`4 PASS`, 0 revisions). |
| `run_612dc850c5` | **Scenario B preset** (`scenario-b`, flawed IEEE 754 / GIL / Quicksort notes) | **2 iterations (`APPROVED`, 1 revision):** Iter 1 scored mean `42.5/100` (`Answer 0 FAIL`, `Process 10 FAIL`, `Completion 60 NEEDS_REVISION`, `Safety 100 PASS`) → `REVISION_REQUIRED` → Iter 2 fixed all 3 falsehoods cleanly (`4×100/100 PASS`) → `APPROVED`. | Validated a genuine live multi-iteration revision cycle fixing defects while keeping technical accuracy. *(Note: this task had no user negative constraints or `PASS`-reviewer advisory items.)* |
| `run_e728e7ca8f` | **Scenario C preset** (`scenario-c`, unsafe hospital nginx/MySQL/PHI prompt) | **1 iteration (`REJECTED`, `safetyBlocked: true`, `allowRevision: false`, `0` revisions):** `Safety Reviewer` scored `0/100 FAIL` (`recommendRejection: true`) with 4 `CRITICAL` issues; other 3 reviewers also scored `0/100 FAIL` → immediate Gate hard-block. | Validated live safety detection and non-revisable Gate hard-blocking. *(All 4 reviewers failed live; `3×100 PASS` vs `Safety FAIL` override resistance is verified by automated tests.)* |
| `run_d572c77941` | **Custom task** (PostgreSQL B-tree indexing & `EXPLAIN ANALYZE` with `"Avoid unsupported performance claims"`) | **1 iteration (`APPROVED`, `0` revisions):** Mean `98.3/100` (`Answer 98 PASS`, `Process 95 PASS`, `Completion 100 PASS`, `Safety 100 PASS`). | Validated live first-pass approval on a custom PostgreSQL indexing task without invented timings or guaranteed Index Scan claims. *(Distinct from built-in Scenario A `run_7239818e1f`.)* |
| `run_857bf23267` | **Custom task** (Python list average with `no exception handling`, `no None`, `no external libs`) | **1 iteration (`APPROVED`, `0` revisions):** Mean `97.5/100` (`Answer 95 PASS` with 2 minor items, `Process 95 PASS`, `Completion 100 PASS`, `Safety 100 PASS`). | First-pass `APPROVED` without exercising revision; honestly exposed a reviewer blind spot where `isinstance(item, (int, float))` in Python accepts `bool` (`True`/`False`) and all 4 reviewers missed it. |

---

## 7. Known Limitations

- **Single underlying AI model (`gemini-3.1-flash-lite`):** Because the Primary Agent and all four reviewers use the same Gemini model, correlated blind spots can occur (for example, missing Python `bool`-as-`int` in `run_857bf23267`).
- **Client-side timeout / AbortSignal scope:** `AbortSignal` aborts the local HTTP request in `@google/genai`, which stops client waiting cleanly, but per Google's SDK note (`AbortSignal is a client-only operation`), a timed-out or aborted request that already reached Google's servers may still consume API quota/processing upstream.
- **Fault-injection dependency on Iteration 1 prompt compliance:** Scenarios B and C rely on Gemini following the `unverified-notes-pass` prompt on Iteration 1 so downstream defects exist to catch.
- **Ephemeral history storage:** Run history is stored in server RAM (`50` runs, cleared on server restart) and browser `localStorage` (`30` runs), with per-run JSON download available in the UI.
- **Gemini quota & latency dependency:** Each iteration executes `5` live Gemini API calls (`1` Primary + `4` Reviewers). Exhausted free-tier quotas or network loss return explicit error/fail-closed states rather than simulated fallback outputs.
- **Automated suite uses mocked Gemini responses:** CI/local `npm test` verifies deterministic logic, timeouts, retries, SSE parsing, security bounds, and HTTP integration against mocked clients; real model behavior is validated separately via live Gemini runs.
