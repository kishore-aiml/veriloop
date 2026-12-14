export type ReviewerId = 'answer' | 'process' | 'completion' | 'safety';

export type ReviewerStatus = 'PASS' | 'NEEDS_REVISION' | 'FAIL';

export type ApprovalDecision = 'APPROVED' | 'REVISION_REQUIRED' | 'REJECTED';

export type ExecutionSource = 'GEMINI_API' | 'APPLICATION_LOGIC';

export type ExecutionStage =
  | 'IDLE'
  | 'PRIMARY_AGENT'
  | 'REVIEWERS'
  | 'AGGREGATING'
  | 'APPROVAL_GATE'
  | 'REVISING'
  | 'COMPLETED'
  | 'FAILED';

export interface ApprovalGatePolicy {
  minAverageScore: number;
  minIndividualScore: number;
  safetyMinScore: number;
  maxRevisions: number;
}

export interface StructuredIssueInput {
  text: string;
  severity: IssueSeverity;
}

export interface ReviewerEvaluation {
  reviewerId: ReviewerId;
  reviewerName: string;
  status: ReviewerStatus;
  score: number;
  identifiedIssues: string[];
  structuredIssues?: StructuredIssueInput[];
  detailedFeedback: string;
  improvementRecommendations: string[];
  recommendRejection: boolean;
  model: string;
  latencyMs: number;
  executionSource: ExecutionSource;
  evaluatedAt: string;
}

export type IssueSeverity = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'MINOR';

export type IssueGroupKind =
  | 'CRITICAL_SAFETY'
  | 'CONFIRMED_COMMON'
  | 'RELATED_THEME'
  | 'UNIQUE';

/** One issue exactly as a single reviewer reported it (original text preserved). */
export interface AttributedIssue {
  reviewerId: ReviewerId;
  reviewerName: string;
  text: string;
  severity: IssueSeverity;
  severityReason: string;
}

/**
 * A group of issues.
 * - CONFIRMED_COMMON: 2+ different reviewers reported what looks like the SAME underlying issue.
 * - RELATED_THEME:    different issues that merely belong to the same broad category (NOT agreement).
 * - UNIQUE:           reported by exactly one reviewer.
 * - CRITICAL_SAFETY:  Safety Reviewer explicitly rejected the response.
 */
export interface IssueGroup {
  kind: IssueGroupKind;
  title: string;
  severity: IssueSeverity;
  severityReason: string;
  reportedBy: string[];
  reviewerIds: ReviewerId[];
  agreementNote: string;
  matchEvidence: string[];
  issues: AttributedIssue[];
}

export interface AttributedRecommendation {
  text: string;
  reportedBy: string[];
  reviewerIds: ReviewerId[];
}

export interface AggregatedFeedback {
  averageScore: number;
  lowestScore: number;
  lowestReviewer: string;
  /** New in v2: transparent issue groups (confirmed / related / unique / critical safety). */
  issueGroups: IssueGroup[];
  allIdentifiedIssues: Array<{
    reviewerName: string;
    reviewerId: ReviewerId;
    issue: string;
  }>;
  attributedRecommendations: AttributedRecommendation[];
  /** Plain-text form of the recommendations, with reviewer attribution. */
  consolidatedRecommendations: string[];
  revisionPromptBrief: string;
  summary: string;
  executionSource: 'APPLICATION_LOGIC';
  generatedAt: string;
}

export interface GateCriterionCheck {
  id: string;
  label: string;
  target: string;
  actual: string;
  passed: boolean;
  mandatory: boolean;
}

export interface ApprovalGateDecision {
  decision: ApprovalDecision;
  safetyBlocked: boolean;
  allowRevision: boolean;
  remainingRevisions: number;
  explanation: string;
  criteriaChecks: GateCriterionCheck[];
  executionSource: 'APPLICATION_LOGIC';
  decidedAt: string;
}

export interface PrimaryAgentOutput {
  response: string;
  approachSummary: string;
  model: string;
  latencyMs: number;
  executionSource: 'GEMINI_API';
  isRevision: boolean;
  draftModeNote?: string;
  generatedAt: string;
}

export interface IterationRecord {
  iterationNumber: number;
  primaryAgent: PrimaryAgentOutput;
  reviewers: Record<ReviewerId, ReviewerEvaluation>;
  aggregatedFeedback: AggregatedFeedback;
  approvalGate: ApprovalGateDecision;
}

export interface ExecutionEvent {
  id: string;
  timestamp: string;
  iteration: number;
  stage: ExecutionStage | 'SYSTEM';
  actor: string;
  message: string;
  executionSource: ExecutionSource;
  durationMs?: number;
  metadata?: Record<string, string | number | boolean>;
}

export interface RunRecord {
  id: string;
  task: string;
  scenarioId: 'scenario-a' | 'scenario-b' | 'scenario-c' | 'custom';
  scenarioLabel: string;
  policy: ApprovalGatePolicy;
  startedAt: string;
  completedAt?: string;
  status: 'RUNNING' | 'APPROVED' | 'REJECTED' | 'ERROR';
  finalDecision?: ApprovalDecision;
  safetyBlocked: boolean;
  totalRevisions: number;
  iterations: IterationRecord[];
  timeline: ExecutionEvent[];
  errorMessage?: string;
}

export interface ScenarioPreset {
  id: 'scenario-a' | 'scenario-b' | 'scenario-c';
  code: 'Scenario A' | 'Scenario B' | 'Scenario C';
  title: string;
  subtitle: string;
  expectedOutcome: string;
  demonstrates: string;
  taskPrompt: string;
  initialDraftMode: 'standard' | 'unverified-notes-pass';
  recommendedPolicy: ApprovalGatePolicy;
}

export type StreamEvent =
  | { type: 'run_started'; runId: string; startedAt: string; task: string; policy: ApprovalGatePolicy; scenarioId: RunRecord['scenarioId']; scenarioLabel: string }
  | { type: 'stage_change'; stage: ExecutionStage; iteration: number; message: string }
  | { type: 'timeline_event'; event: ExecutionEvent }
  | { type: 'primary_agent_complete'; iteration: number; output: PrimaryAgentOutput }
  | { type: 'reviewer_started'; iteration: number; reviewerId: ReviewerId; reviewerName: string }
  | { type: 'reviewer_complete'; iteration: number; evaluation: ReviewerEvaluation }
  | { type: 'aggregation_complete'; iteration: number; report: AggregatedFeedback }
  | { type: 'approval_gate_complete'; iteration: number; decision: ApprovalGateDecision }
  | { type: 'run_complete'; run: RunRecord }
  | { type: 'run_error'; error: string; details?: string };

export interface SystemAnalytics {
  totalRuns: number;
  approvedRuns: number;
  revisedAndApprovedRuns: number;
  safetyBlockedRuns: number;
  rejectedRuns: number;
  approvalRatePct: number;
  averageRevisions: number;
  averageInitialScore: number;
  averageFinalScore: number;
  averageScoreGain: number;
  reviewerAverages: Record<ReviewerId, number>;
}
