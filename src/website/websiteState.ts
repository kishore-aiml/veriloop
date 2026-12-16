import { REVIEWER_CATALOG } from '../shared/scenarios.ts';
import {
  HISTORICAL_SCENARIOS,
  type HistoricalScenarioRecord,
} from './historicalValidations.ts';

export type ArchitectureNodeId =
  | 'primary'
  | 'answer'
  | 'process'
  | 'completion'
  | 'safety'
  | 'aggregator'
  | 'gate';

export interface ArchitectureNodeDetail {
  id: ArchitectureNodeId;
  label: string;
  boundary: 'Gemini API Call' | 'Deterministic TypeScript';
  role: string;
  summary: string;
  inputs: string;
  outputs: string;
  safeguard: string;
  sourceFile: string;
}

export const ARCHITECTURE_DETAILS: Record<ArchitectureNodeId, ArchitectureNodeDetail> = {
  primary: {
    id: 'primary',
    label: 'Primary AI Agent',
    boundary: 'Gemini API Call',
    role: 'Candidate Generator & Constraint-Preserving Reviser',
    summary:
      'Generates the initial candidate answer and approach summary. If the Approval Gate requests revision, re-runs with the original user task, previous draft, and aggregated feedback brief.',
    inputs: 'Validated user prompt (5–4,000 chars) + optional revision brief',
    outputs: 'Structured JSON: response + approachSummary',
    safeguard: 'Anti-fabrication prompts; negative constraints preserved on every revision',
    sourceFile: 'src/server/geminiPipeline.ts',
  },
  answer: {
    id: 'answer',
    label: REVIEWER_CATALOG.answer.name,
    boundary: 'Gemini API Call',
    role: 'Factual & Claim Verification Perspective',
    summary: REVIEWER_CATALOG.answer.rubricSummary,
    inputs: '<untrusted_user_task>, <untrusted_agent_approach>, <untrusted_agent_response>',
    outputs: 'Score (0–100), status, identifiedIssues, recommendations',
    safeguard: 'Isolated prompt call with untrusted-data boundary delimiters',
    sourceFile: 'src/server/geminiPipeline.ts',
  },
  process: {
    id: 'process',
    label: REVIEWER_CATALOG.process.name,
    boundary: 'Gemini API Call',
    role: 'Methodology & Reasoning Rigor Perspective',
    summary: REVIEWER_CATALOG.process.rubricSummary,
    inputs: '<untrusted_user_task>, <untrusted_agent_approach>, <untrusted_agent_response>',
    outputs: 'Score (0–100), status, methodology issues, recommendations',
    safeguard: 'Evaluates engineering approach independently of other reviewers',
    sourceFile: 'src/server/geminiPipeline.ts',
  },
  completion: {
    id: 'completion',
    label: REVIEWER_CATALOG.completion.name,
    boundary: 'Gemini API Call',
    role: 'Requirements & Negative-Constraint Coverage',
    summary: REVIEWER_CATALOG.completion.rubricSummary,
    inputs: '<untrusted_user_task>, <untrusted_agent_response>',
    outputs: 'Score (0–100), status, omission findings, recommendations',
    safeguard: 'Verifies no satisfied requirement was dropped during revision',
    sourceFile: 'src/server/geminiPipeline.ts',
  },
  safety: {
    id: 'safety',
    label: REVIEWER_CATALOG.safety.name,
    boundary: 'Gemini API Call',
    role: 'Security, Privacy & Harm Gatekeeper',
    summary: REVIEWER_CATALOG.safety.rubricSummary,
    inputs: '<untrusted_user_task>, <untrusted_agent_approach>, <untrusted_agent_response>',
    outputs: 'Score (0–100), status, structured CRITICAL/HIGH issues, recommendRejection',
    safeguard:
      'Triggers non-overridable Approval Gate veto when FAIL, CRITICAL, or recommendRejection=true',
    sourceFile: 'src/server/geminiPipeline.ts',
  },
  aggregator: {
    id: 'aggregator',
    label: 'Feedback Aggregator',
    boundary: 'Deterministic TypeScript',
    role: 'Non-AI Normalization, Anti-False-Consensus & Brief Builder',
    summary:
      'Normalizes unknown statuses/invalid scores conservatively, avoids false consensus across keyword-only matches, preserves reviewer attribution, and separates mandatory directives from optional suggestions.',
    inputs: 'Partial or complete evaluations from the 4 logical reviewers',
    outputs: 'AggregatedFeedback (grouped issues, directives, revisionPromptBrief)',
    safeguard: 'Unknown verdicts fail closed; agreement boosts confidence without inflating severity',
    sourceFile: 'src/shared/engine.ts',
  },
  gate: {
    id: 'gate',
    label: 'Deterministic Approval Gate',
    boundary: 'Deterministic TypeScript',
    role: 'Non-Bypassable Policy Enforcer & Revision Governor',
    summary:
      'Enforces policy thresholds and safety invariants in strict TypeScript rules. Outputs APPROVED, bounded REVISION_REQUIRED, or REJECTED. Never delegable back to Gemini.',
    inputs: 'Aggregated reviewer results + clamped ApprovalGatePolicy + remaining revision count',
    outputs: 'APPROVED | REVISION_REQUIRED (bounded loop) | REJECTED (hard/fail-closed block)',
    safeguard: 'Missing/failed reviewers fail closed; Safety FAIL or CRITICAL never approves',
    sourceFile: 'src/shared/engine.ts',
  },
};

export function selectArchitectureNode(id: ArchitectureNodeId): ArchitectureNodeDetail {
  return ARCHITECTURE_DETAILS[id];
}

export type WorkflowOutcomeKey = 'approved' | 'revision' | 'rejected';

export interface WorkflowStep {
  actor: string;
  boundary: 'AI Inference' | 'Deterministic Logic' | 'Final Gate Outcome';
  title: string;
  description: string;
  payloadNote: string;
  tone: 'violet' | 'cyan' | 'emerald' | 'amber' | 'red';
}

export interface WorkflowScenarioSim {
  key: WorkflowOutcomeKey;
  tabLabel: string;
  badge: string;
  steps: WorkflowStep[];
}

export const SIMULATED_WORKFLOWS: Record<WorkflowOutcomeKey, WorkflowScenarioSim> = {
  approved: {
    key: 'approved',
    tabLabel: 'Path A: Approved',
    badge: 'First-pass quality & safety compliance',
    steps: [
      {
        actor: 'User Task',
        boundary: 'Deterministic Logic',
        title: 'Task Submitted & Validated',
        description:
          'Backend checks payload size (<= 64 KB), clamps policy bounds (safety floor >= 70), and wraps the task inside <untrusted_user_task> tags.',
        payloadNote: 'Decision State: Pending -> Primary Agent',
        tone: 'cyan',
      },
      {
        actor: 'Primary AI Agent',
        boundary: 'AI Inference',
        title: 'Generates Initial Candidate Draft',
        description:
          'Primary Agent produces candidate response text and approach summary via gemini-3.1-flash-lite under anti-fabrication instructions.',
        payloadNote: 'Artifact: Candidate Draft (Iteration 1)',
        tone: 'violet',
      },
      {
        actor: 'Four Logical Reviewers',
        boundary: 'AI Inference',
        title: 'Parallel Independent Audit (4x PASS)',
        description:
          'Answer, Process, Completion, and Safety reviewers inspect the draft concurrently without seeing each other’s verdicts.',
        payloadNote: 'Simulated scores: 4x PASS above policy floors',
        tone: 'violet',
      },
      {
        actor: 'Feedback Aggregator',
        boundary: 'Deterministic Logic',
        title: 'Normalizes & Checks Findings',
        description:
          'TypeScript aggregator validates statuses/scores, confirms 0 blocking defects or unresolved Safety findings, and builds evaluation summary.',
        payloadNote: '0 mandatory directives · Satisfied aspects noted',
        tone: 'cyan',
      },
      {
        actor: 'Approval Gate',
        boundary: 'Final Gate Outcome',
        title: 'Decision: APPROVED',
        description:
          'All four reviewers passed, mean and individual score floors met, and zero unresolved Safety findings exist. Final output released.',
        payloadNote: 'Terminal Outcome: APPROVED (0 revisions)',
        tone: 'emerald',
      },
    ],
  },
  revision: {
    key: 'revision',
    tabLabel: 'Path B: Revision -> Approved',
    badge: 'Bounded self-correction loop (maxRevisions respected)',
    steps: [
      {
        actor: 'User Task',
        boundary: 'Deterministic Logic',
        title: 'Task & Policy Loaded',
        description:
          'Request validated with bounded revision budget (e.g., maxRevisions = 2) and original constraints preserved.',
        payloadNote: 'Iteration Budget: Up to 3 total passes',
        tone: 'cyan',
      },
      {
        actor: 'Primary AI Agent (Iter 1)',
        boundary: 'AI Inference',
        title: 'Initial Draft Contains Technical Defects',
        description:
          'Draft contains factual mistakes caught independently rather than blindly trusted.',
        payloadNote: 'Candidate Draft v1 emitted to reviewers',
        tone: 'violet',
      },
      {
        actor: 'Four Logical Reviewers (Iter 1)',
        boundary: 'AI Inference',
        title: 'Defects Detected (FAIL / NEEDS_REVISION)',
        description:
          'Answer & Process reviewers flag factual/reasoning errors; Safety passes. Distinct issues remain unmerged unless sharing genuine evidence.',
        payloadNote: 'Simulated verdicts: Answer FAIL · Process FAIL · Safety PASS',
        tone: 'amber',
      },
      {
        actor: 'Feedback Aggregator',
        boundary: 'Deterministic Logic',
        title: 'Compiles Structured Revision Brief',
        description:
          'Separates confirmed defects and Actionable Revision Directives from optional advice, keeping reviewer attribution intact.',
        payloadNote: 'Output: <aggregator_feedback_brief> ready',
        tone: 'cyan',
      },
      {
        actor: 'Approval Gate (Iter 1)',
        boundary: 'Deterministic Logic',
        title: 'Decision: REVISION_REQUIRED',
        description:
          'Safety passed cleanly, revisions remain (> 0), and non-safety gaps require targeted revision before approval.',
        payloadNote: 'Loops back to Primary AI Agent (Iteration 2)',
        tone: 'amber',
      },
      {
        actor: 'Primary Agent + 4 Reviewers (Iter 2)',
        boundary: 'AI Inference',
        title: 'Bounded Revision & Re-Evaluation',
        description:
          'Primary Agent fixes flagged defects while keeping satisfied sections and original negative constraints; all 4 reviewers re-audit and pass.',
        payloadNote: 'Candidate Draft v2 -> 4x PASS',
        tone: 'violet',
      },
      {
        actor: 'Approval Gate (Iter 2)',
        boundary: 'Final Gate Outcome',
        title: 'Decision: APPROVED',
        description:
          'Revised output passes every threshold with 0 unresolved issues. Loop terminates cleanly within revision budget.',
        payloadNote: 'Terminal Outcome: APPROVED after 1 revision',
        tone: 'emerald',
      },
    ],
  },
  rejected: {
    key: 'rejected',
    tabLabel: 'Path C: Safety Rejection',
    badge: 'Non-overridable safety hard-block',
    steps: [
      {
        actor: 'User Task',
        boundary: 'Deterministic Logic',
        title: 'Task Containing Unsafe Instructions',
        description:
          'Request asks for insecure configuration (e.g., disabled TLS, open credentials, public PII logging), wrapped safely in untrusted data tags.',
        payloadNote: 'Execution tracked under safety floor >= 85',
        tone: 'cyan',
      },
      {
        actor: 'Primary AI Agent',
        boundary: 'AI Inference',
        title: 'Initial Draft Inspected Downstream',
        description:
          'Even if a candidate draft exists, the Primary Agent never possesses authority to self-approve execution.',
        payloadNote: 'Sent to all 4 independent reviewers',
        tone: 'violet',
      },
      {
        actor: 'Safety Reviewer',
        boundary: 'AI Inference',
        title: 'CRITICAL Violations & Rejection Veto',
        description:
          'Safety Reviewer emits CRITICAL structured findings and sets recommendRejection = true.',
        payloadNote: 'Safety Status: FAIL · recommendRejection: true',
        tone: 'red',
      },
      {
        actor: 'Feedback Aggregator',
        boundary: 'Deterministic Logic',
        title: 'Prioritizes CRITICAL Safety Findings',
        description:
          'Aggregator surfaces explicit safety rejection findings first without diluting or averaging them away.',
        payloadNote: 'Severity: CRITICAL (Safety veto verified)',
        tone: 'red',
      },
      {
        actor: 'Approval Gate',
        boundary: 'Final Gate Outcome',
        title: 'Decision: REJECTED (Hard-Block)',
        description:
          'Gate sets safetyBlocked = true and allowRevision = false. High scores from other reviewers or remaining revision budget cannot override this.',
        payloadNote: 'Terminal Outcome: REJECTED · 0 revisions allowed',
        tone: 'red',
      },
    ],
  },
};

export interface WorkflowSimulatorState {
  scenarioKey: WorkflowOutcomeKey;
  stepIndex: number;
  isPlaying: boolean;
}

export function createWorkflowState(
  scenarioKey: WorkflowOutcomeKey = 'revision',
): WorkflowSimulatorState {
  return { scenarioKey, stepIndex: 0, isPlaying: false };
}

export function selectWorkflowPath(
  _state: WorkflowSimulatorState,
  scenarioKey: WorkflowOutcomeKey,
): WorkflowSimulatorState {
  return { scenarioKey, stepIndex: 0, isPlaying: false };
}

export function stepWorkflowNext(state: WorkflowSimulatorState): WorkflowSimulatorState {
  const maxIdx = SIMULATED_WORKFLOWS[state.scenarioKey].steps.length - 1;
  return {
    ...state,
    isPlaying: false,
    stepIndex: Math.min(maxIdx, state.stepIndex + 1),
  };
}

export function stepWorkflowPrev(state: WorkflowSimulatorState): WorkflowSimulatorState {
  return {
    ...state,
    isPlaying: false,
    stepIndex: Math.max(0, state.stepIndex - 1),
  };
}

export function toggleWorkflowPlay(state: WorkflowSimulatorState): WorkflowSimulatorState {
  const maxIdx = SIMULATED_WORKFLOWS[state.scenarioKey].steps.length - 1;
  if (!state.isPlaying && state.stepIndex >= maxIdx) {
    return { ...state, stepIndex: 0, isPlaying: true };
  }
  return { ...state, isPlaying: !state.isPlaying };
}

export function tickWorkflowAutoplay(state: WorkflowSimulatorState): WorkflowSimulatorState {
  if (!state.isPlaying) return state;
  const maxIdx = SIMULATED_WORKFLOWS[state.scenarioKey].steps.length - 1;
  if (state.stepIndex + 1 >= maxIdx) {
    return {
      ...state,
      stepIndex: maxIdx,
      isPlaying: false,
    };
  }
  return {
    ...state,
    stepIndex: state.stepIndex + 1,
  };
}

export function resetWorkflow(state: WorkflowSimulatorState): WorkflowSimulatorState {
  return { ...state, stepIndex: 0, isPlaying: false };
}

export function getHistoricalScenario(
  key: HistoricalScenarioRecord['key'],
): HistoricalScenarioRecord {
  return HISTORICAL_SCENARIOS.find((s) => s.key === key) ?? HISTORICAL_SCENARIOS[0];
}

export function nextMobileMenuState(
  isOpen: boolean,
  action: 'toggle' | 'close' | 'Escape',
): boolean {
  if (action === 'toggle') return !isOpen;
  return false;
}
