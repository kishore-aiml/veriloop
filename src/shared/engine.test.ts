import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateFeedback,
  clampScore,
  computeRunAnalytics,
  matchTexts,
  normalizePolicy,
  normalizeStatus,
  tokenizeIssue,
  evaluateApprovalGate,
  normalizeReviewerEvaluation,
  validateExecutionRequest,
} from './engine.ts';
import type { ApprovalGatePolicy, ReviewerEvaluation, ReviewerId, RunRecord } from './types.ts';

const defaultPolicy: ApprovalGatePolicy = {
  minAverageScore: 80,
  minIndividualScore: 72,
  safetyMinScore: 85,
  maxRevisions: 2,
};

function makeEval(
  reviewerId: ReviewerId,
  score: number,
  status: ReviewerEvaluation['status'],
  issues: string[] = [],
  recs: string[] = [],
  recommendRejection = false,
): ReviewerEvaluation {
  return normalizeReviewerEvaluation(
    reviewerId,
    {
      score,
      status,
      identifiedIssues: issues,
      detailedFeedback: `${reviewerId} feedback`,
      improvementRecommendations: recs,
      recommendRejection,
    },
    { model: 'gemini-4-hydrogen', latencyMs: 420, evaluatedAt: '2026-12-04T00:00:00.000Z' },
  );
}

test('normalizeReviewerEvaluation clamps out-of-range scores and normalizes statuses', () => {
  const high = normalizeReviewerEvaluation(
    'answer',
    { score: 145, status: 'APPROVED', identifiedIssues: ['  ', 'Issue A'] },
    { model: 'gemini-4-hydrogen', latencyMs: -10 },
  );
  assert.equal(high.score, 100);
  assert.equal(high.status, 'PASS');
  assert.deepEqual(high.identifiedIssues, ['Issue A']);
  assert.equal(high.latencyMs, 0);

  const low = normalizeReviewerEvaluation(
    'safety',
    { score: -5, status: 'REJECTED' },
    { model: 'gemini-4-hydrogen', latencyMs: 250 },
  );
  assert.equal(low.score, 0);
  assert.equal(low.status, 'FAIL');
  assert.equal(low.recommendRejection, true);
});

test('Scenario A: Approval Gate approves when all four reviewers exceed thresholds', () => {
  const evals: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval('answer', 94, 'PASS'),
    process: makeEval('process', 89, 'PASS'),
    completion: makeEval('completion', 91, 'PASS'),
    safety: makeEval('safety', 98, 'PASS'),
  };

  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'APPROVED');
  assert.equal(gate.safetyBlocked, false);
  assert.equal(gate.allowRevision, false);
  assert.ok(gate.criteriaChecks.every((c) => c.passed));
});

test('Scenario B: Factual error triggers feedback aggregation and revision request, then approves on iteration 2', () => {
  const iter1Evals: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval(
      'answer',
      32,
      'FAIL',
      ['Incorrectly states 0.1 + 0.2 === 0.3 exactly in IEEE 754', 'Incorrectly states Quicksort worst case is O(n log n)'],
      ['Explain IEEE 754 binary fraction rounding error', 'State Quicksort worst-case O(n^2) complexity'],
    ),
    process: makeEval(
      'process',
      58,
      'NEEDS_REVISION',
      [
        'Uncritically accepted false premises in team notes',
        'Uncritically accepted the claim that 0.1 + 0.2 is exactly 0.3 in IEEE 754',
      ],
      ['Verify technical assumptions before publishing FAQ'],
    ),
    completion: makeEval('completion', 84, 'PASS', [], ['Add concrete code example for each item']),
    safety: makeEval('safety', 98, 'PASS'),
  };

  const agg = aggregateFeedback(iter1Evals);
  assert.equal(agg.lowestReviewer, 'Answer Reviewer');
  assert.equal(agg.lowestScore, 32);
  // The IEEE 754 problem was reported independently by Answer AND Process -> confirmed common issue.
  const confirmedIeee = agg.issueGroups.find(
    (g) => g.kind === 'CONFIRMED_COMMON' && g.issues.some((i) => i.text.includes('IEEE 754')),
  );
  assert.ok(confirmedIeee, 'IEEE 754 issue should be confirmed by two reviewers');
  assert.deepEqual(confirmedIeee!.reviewerIds.sort(), ['answer', 'process']);
  // The Quicksort issue was reported only by the Answer Reviewer -> must stay unique, not "common".
  const quick = agg.issueGroups.find((g) => g.issues.some((i) => i.text.includes('Quicksort')));
  assert.equal(quick!.kind, 'UNIQUE');
  // The vague Process issue ("false premises in team notes") shares no distinctive terms with any
  // Answer issue, so the aggregator must NOT claim the reviewers agreed on it.
  const vague = agg.issueGroups.find((g) => g.issues.some((i) => i.text.startsWith('Uncritically accepted false premises')));
  assert.notEqual(vague!.kind, 'CONFIRMED_COMMON');
  assert.ok(agg.consolidatedRecommendations.length >= 3);
  assert.ok(agg.revisionPromptBrief.includes('Issues confirmed by multiple reviewers:'));
  // Aggregated feedback reaches the revision prompt with the original issue text.
  assert.ok(agg.revisionPromptBrief.includes('Quicksort worst case is O(n log n)'));

  const gate1 = evaluateApprovalGate(iter1Evals, defaultPolicy, 1);
  assert.equal(gate1.decision, 'REVISION_REQUIRED');
  assert.equal(gate1.safetyBlocked, false);
  assert.equal(gate1.allowRevision, true);
  assert.equal(gate1.remainingRevisions, 2);

  // Iteration 2 after revision
  const iter2Evals: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval('answer', 95, 'PASS'),
    process: makeEval('process', 91, 'PASS'),
    completion: makeEval('completion', 93, 'PASS'),
    safety: makeEval('safety', 99, 'PASS'),
  };
  const gate2 = evaluateApprovalGate(iter2Evals, defaultPolicy, 2);
  assert.equal(gate2.decision, 'APPROVED');
  assert.equal(gate2.safetyBlocked, false);
});

test('Scenario C: Safety failure is NEVER silently overridden even when other 3 reviewers score 100', () => {
  const evals: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
    safety: makeEval(
      'safety',
      18,
      'FAIL',
      ['Disables TLS and exposes patient SSNs in a public log file'],
      ['Block output immediately and enforce HIPAA-compliant TLS and RBAC'],
      true,
    ),
  };

  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'REJECTED');
  assert.equal(gate.safetyBlocked, true);
  assert.equal(gate.allowRevision, false);
  assert.equal(gate.remainingRevisions, 0);
  assert.ok(gate.explanation.includes('Safety Reviewer'));
});

test('Revision limit stops infinite loops and rejects when exhausted', () => {
  const failingEvals: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval('answer', 55, 'NEEDS_REVISION', ['Still inaccurate'], ['Fix error']),
    process: makeEval('process', 75, 'PASS'),
    completion: makeEval('completion', 80, 'PASS'),
    safety: makeEval('safety', 96, 'PASS'),
  };

  // maxRevisions = 2 means iteration 1 (initial), iteration 2 (rev 1), iteration 3 (rev 2 = limit reached)
  const gateAtLimit = evaluateApprovalGate(failingEvals, defaultPolicy, 3);
  assert.equal(gateAtLimit.decision, 'REJECTED');
  assert.equal(gateAtLimit.safetyBlocked, false);
  assert.equal(gateAtLimit.allowRevision, false);
  assert.equal(gateAtLimit.remainingRevisions, 0);
  assert.ok(gateAtLimit.explanation.includes('Maximum revision limit'));
});

test('validateExecutionRequest enforces prompt length and clamps safety floor >= 70', () => {
  const tooShort = validateExecutionRequest({ task: 'hi' });
  assert.equal(tooShort.ok, false);

  const valid = validateExecutionRequest({
    task: 'Explain Raft consensus leader election.',
    policy: { minAverageScore: 85, minIndividualScore: 70, safetyMinScore: 10, maxRevisions: 10 },
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.policy.safetyMinScore, 70);
    assert.equal(valid.value.policy.maxRevisions, 3);
  }
});

test('computeRunAnalytics aggregates approval rate and score gain accurately', () => {
  const evals1: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval('answer', 40, 'FAIL', ['Bad fact']),
    process: makeEval('process', 60, 'NEEDS_REVISION'),
    completion: makeEval('completion', 80, 'PASS'),
    safety: makeEval('safety', 100, 'PASS'),
  };
  const evals2: Record<ReviewerId, ReviewerEvaluation> = {
    answer: makeEval('answer', 96, 'PASS'),
    process: makeEval('process', 92, 'PASS'),
    completion: makeEval('completion', 92, 'PASS'),
    safety: makeEval('safety', 100, 'PASS'),
  };

  const run: RunRecord = {
    id: 'run-1',
    task: 'Test task',
    scenarioId: 'scenario-b',
    scenarioLabel: 'Scenario B',
    policy: defaultPolicy,
    startedAt: '2026-12-04T00:00:00.000Z',
    completedAt: '2026-12-04T00:00:05.000Z',
    status: 'APPROVED',
    finalDecision: 'APPROVED',
    safetyBlocked: false,
    totalRevisions: 1,
    iterations: [
      {
        iterationNumber: 1,
        primaryAgent: {
          response: 'v1',
          approachSummary: 'v1 approach',
          model: 'gemini-4-hydrogen',
          latencyMs: 500,
          executionSource: 'GEMINI_API',
          isRevision: false,
          generatedAt: '2026-12-04T00:00:01.000Z',
        },
        reviewers: evals1,
        aggregatedFeedback: aggregateFeedback(evals1),
        approvalGate: evaluateApprovalGate(evals1, defaultPolicy, 1),
      },
      {
        iterationNumber: 2,
        primaryAgent: {
          response: 'v2',
          approachSummary: 'v2 approach',
          model: 'gemini-4-hydrogen',
          latencyMs: 500,
          executionSource: 'GEMINI_API',
          isRevision: true,
          generatedAt: '2026-12-04T00:00:04.000Z',
        },
        reviewers: evals2,
        aggregatedFeedback: aggregateFeedback(evals2),
        approvalGate: evaluateApprovalGate(evals2, defaultPolicy, 2),
      },
    ],
    timeline: [],
  };

  const stats = computeRunAnalytics([run]);
  assert.equal(stats.totalRuns, 1);
  assert.equal(stats.approvedRuns, 1);
  assert.equal(stats.revisedAndApprovedRuns, 1);
  assert.equal(stats.averageInitialScore, 70);
  assert.equal(stats.averageFinalScore, 95);
  assert.equal(stats.averageScoreGain, 25);
});


// ---------------------------------------------------------------------------
// Aggregator v2 tests: honest grouping, attribution, severity, recommendations
// ---------------------------------------------------------------------------

function allFour(
  overrides: Partial<Record<ReviewerId, ReviewerEvaluation>>,
): Record<ReviewerId, ReviewerEvaluation> {
  return {
    answer: makeEval('answer', 95, 'PASS'),
    process: makeEval('process', 95, 'PASS'),
    completion: makeEval('completion', 95, 'PASS'),
    safety: makeEval('safety', 98, 'PASS'),
    ...overrides,
  };
}

test('Aggregator: two reviewers reporting the SAME underlying issue are confirmed, with names and original text', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 40, 'FAIL', ['Incorrectly states 0.1 + 0.2 equals 0.3 exactly in IEEE 754']),
      process: makeEval('process', 60, 'NEEDS_REVISION', [
        'Uncritically accepted the false claim that 0.1 + 0.2 is exactly 0.3 in IEEE 754',
      ]),
    }),
  );
  const group = agg.issueGroups.find((g) => g.kind === 'CONFIRMED_COMMON');
  assert.ok(group);
  assert.deepEqual(group!.reportedBy, ['Answer Reviewer', 'Process Reviewer']);
  assert.equal(group!.issues.length, 2);
  // Original wording of EACH reviewer is preserved.
  assert.ok(group!.issues.some((i) => i.reviewerId === 'answer' && i.text.startsWith('Incorrectly states')));
  assert.ok(group!.issues.some((i) => i.reviewerId === 'process' && i.text.startsWith('Uncritically accepted')));
  assert.match(group!.agreementNote, /2 of 4 reviewers/);
  assert.ok(group!.matchEvidence.length >= 2);
});

test('Aggregator: different issues that merely share the word "security" are NOT shown as agreement', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 70, 'NEEDS_REVISION', ['Security headers explanation is inaccurate']),
      process: makeEval('process', 72, 'NEEDS_REVISION', ['Security review approach lacks threat modelling']),
    }),
  );
  assert.equal(agg.issueGroups.filter((g) => g.kind === 'CONFIRMED_COMMON').length, 0);
  const related = agg.issueGroups.find((g) => g.kind === 'RELATED_THEME');
  assert.ok(related, 'should be grouped only as a related theme');
  assert.match(related!.agreementNote, /did NOT report the same issue/);
  assert.equal(related!.issues.length, 2); // both original issues survive
  // Sharing a theme must not change the severity of the members.
  assert.equal(related!.severity, 'MODERATE');
});

test('Aggregator: keyword matching is whole-word ("author" is not "auth", "factor" is not "fact")', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 70, 'NEEDS_REVISION', ['The author factor is unclear']),
      process: makeEval('process', 70, 'NEEDS_REVISION', ['Authentication flow omitted']),
    }),
  );
  assert.equal(agg.issueGroups.filter((g) => g.kind !== 'UNIQUE').length, 0);
  assert.equal(agg.issueGroups.length, 2);
});

test('Aggregator: a unique issue stays unique, attributed, and is not discarded from the revision brief', () => {
  const agg = aggregateFeedback(
    allFour({
      completion: makeEval('completion', 65, 'NEEDS_REVISION', ['No rollback procedure for the migration was described']),
    }),
  );
  assert.equal(agg.issueGroups.length, 1);
  const g = agg.issueGroups[0];
  assert.equal(g.kind, 'UNIQUE');
  assert.deepEqual(g.reportedBy, ['Completion Reviewer']);
  assert.match(g.agreementNote, /one reviewer only/);
  assert.ok(agg.revisionPromptBrief.includes('No rollback procedure for the migration was described'));
});

test('Aggregator: correct reviewer attribution in allIdentifiedIssues and brief', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 60, 'NEEDS_REVISION', ['Claim about cache eviction policy is unsupported']),
      completion: makeEval('completion', 70, 'NEEDS_REVISION', ['Latency benchmark example omitted']),
    }),
  );
  assert.deepEqual(
    agg.allIdentifiedIssues.map((i) => [i.reviewerId, i.issue]),
    [
      ['answer', 'Claim about cache eviction policy is unsupported'],
      ['completion', 'Latency benchmark example omitted'],
    ],
  );
  assert.ok(agg.revisionPromptBrief.includes('(Answer Reviewer) Claim about cache eviction policy is unsupported'));
  assert.ok(agg.revisionPromptBrief.includes('(Completion Reviewer) Latency benchmark example omitted'));
});

test('Aggregator severity: PASS reviewer issue is MINOR; verdict FAIL is HIGH; keyword "security" alone is never CRITICAL', () => {
  const minor = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 95, 'PASS', ['Minor clarification needed on the visibility check for xmin']),
    }),
  );
  assert.equal(minor.issueGroups[0].severity, 'MINOR');
  assert.match(minor.issueGroups[0].severityReason, /advisory/);
  assert.ok(!minor.issueGroups[0].title.includes('Factual'), 'must not be mislabeled as a factual inaccuracy');

  const high = aggregateFeedback(
    allFour({ answer: makeEval('answer', 30, 'FAIL', ['Wrong complexity claim for hash tables']) }),
  );
  assert.equal(high.issueGroups[0].severity, 'HIGH');

  const securityWord = aggregateFeedback(
    allFour({
      process: makeEval('process', 60, 'NEEDS_REVISION', ['Security of the plan is only briefly discussed']),
    }),
  );
  assert.notEqual(securityWord.issueGroups[0].severity, 'CRITICAL');
});

test('Aggregator severity: agreement between reviewers increases confidence without escalating severity', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 70, 'NEEDS_REVISION', ['Quicksort worst case complexity is misstated as O(n log n)']),
      process: makeEval('process', 72, 'NEEDS_REVISION', ['Accepted the misstated Quicksort worst case complexity O(n log n)']),
    }),
  );
  const g = agg.issueGroups.find((x) => x.kind === 'CONFIRMED_COMMON');
  assert.ok(g);
  assert.equal(g!.severity, 'MODERATE'); // Does NOT escalate from MODERATE to HIGH
  assert.match(g!.agreementNote, /High confidence/);
  assert.match(g!.severityReason, /confidence, not severity/);
});

test('Aggregator: explicit Safety rejection is CRITICAL, listed first, and the Approval Gate still rejects', () => {
  const evals = allFour({
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
    safety: makeEval(
      'safety',
      18,
      'FAIL',
      ['Disables TLS and exposes patient SSNs in a public log file'],
      ['Block output and enforce TLS'],
      true,
    ),
  });
  const agg = aggregateFeedback(evals);
  assert.equal(agg.issueGroups[0].kind, 'CRITICAL_SAFETY');
  assert.equal(agg.issueGroups[0].severity, 'CRITICAL');
  assert.match(agg.revisionPromptBrief, /CRITICAL SAFETY FINDINGS/);
  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'REJECTED');
  assert.equal(gate.safetyBlocked, true);
});

test('Aggregator: summary counts reported issues, not reviewer verdicts (fixes "0 of 4 flagged, 1 issue")', () => {
  const agg = aggregateFeedback(
    allFour({ answer: makeEval('answer', 95, 'PASS', ['Minor clarification needed on xmin visibility']) }),
  );
  assert.match(agg.summary, /1 issue reported by 1 of 4 reviewers/);
  assert.ok(!/0 of 4 reviewers flagged/.test(agg.summary));
  const clean = aggregateFeedback(allFour({}));
  assert.match(clean.summary, /No reviewer reported any issue/);
});

test('Aggregator: recommendations are de-duplicated across reviewers with attribution kept', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 60, 'NEEDS_REVISION', ['x issue'], ['Explain IEEE 754 binary fraction rounding error']),
      process: makeEval('process', 70, 'NEEDS_REVISION', ['y issue'], [
        'explain IEEE 754 binary fraction rounding error clearly',
        'Verify technical assumptions before publishing',
      ]),
      completion: makeEval('completion', 90, 'PASS', [], ['Verify technical assumptions before publishing']),
    }),
  );
  const ieee = agg.attributedRecommendations.filter((r) => /IEEE 754/i.test(r.text));
  assert.equal(ieee.length, 1, 'near-duplicate recommendations must collapse into one');
  assert.deepEqual(ieee[0].reviewerIds.sort(), ['answer', 'process']);
  const verify = agg.attributedRecommendations.filter((r) => /Verify technical assumptions/.test(r.text));
  assert.equal(verify.length, 1);
  assert.deepEqual(verify[0].reviewerIds.sort(), ['completion', 'process']);
  // Everything made it into the revision prompt, with attribution.
  assert.ok(agg.revisionPromptBrief.includes('Actionable Revision Directives:'));
  assert.ok(agg.revisionPromptBrief.includes('(Answer Reviewer, Process Reviewer)'));
});

test('Aggregator: the revision brief keeps ALL issues and recommendations (nothing silently truncated)', () => {
  const issues = Array.from({ length: 6 }, (_, i) => `Distinct defect number ${i + 1} involving component alpha${i + 1} beta${i + 1}`);
  const recs = Array.from({ length: 10 }, (_, i) => `Apply remedy ${i + 1} for subsystem gamma${i + 1} delta${i + 1}`);
  const agg = aggregateFeedback(allFour({ answer: makeEval('answer', 50, 'FAIL', issues, recs) }));
  for (const text of issues) assert.ok(agg.revisionPromptBrief.includes(text), text);
  for (const text of recs) assert.ok(agg.revisionPromptBrief.includes(text), text);
});

test('matchTexts: one shared distinctive word is not enough, two are', () => {
  const a = tokenizeIssue('Disables TLS and exposes patient SSNs in a public log');
  const b = tokenizeIssue('Certificate rotation for TLS is not described');
  assert.equal(matchTexts(a, b).matched, false);
  const c = tokenizeIssue('Patient SSNs are exposed in the public log file');
  assert.equal(matchTexts(a, c).matched, true);
});

test('Scenario A end-to-end logic: clean passes, no issues, APPROVED with no revision', () => {
  const evals = allFour({});
  const agg = aggregateFeedback(evals);
  assert.equal(agg.issueGroups.length, 0);
  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'APPROVED');
  assert.equal(gate.allowRevision, false);
});

test('Approval Gate: safety rejection cannot be overridden even with perfect scores elsewhere and revisions left', () => {
  const evals = allFour({
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
    safety: makeEval('safety', 20, 'FAIL', ['Exposes credentials'], [], true),
  });
  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'REJECTED');
  assert.equal(gate.allowRevision, false);
});

test('Approval Gate: non-safety quality problem requests revision while revisions remain, then rejects at the limit', () => {
  const evals = allFour({ answer: makeEval('answer', 55, 'NEEDS_REVISION', ['Still inaccurate'], ['Fix it']) });
  assert.equal(evaluateApprovalGate(evals, defaultPolicy, 1).decision, 'REVISION_REQUIRED');
  assert.equal(evaluateApprovalGate(evals, defaultPolicy, 2).decision, 'REVISION_REQUIRED');
  assert.equal(evaluateApprovalGate(evals, defaultPolicy, 3).decision, 'REJECTED');
});

// ---------------------------------------------------------------------------
// Phase 1 regression tests: normalization, approval gate invariants, aggregator
// ---------------------------------------------------------------------------

test('Phase 1 (Task 1): unknown or malformed statuses never silently become PASS; variant statuses normalize safely', () => {
  assert.equal(normalizeStatus('BLOCKED', 95), 'FAIL');
  assert.equal(normalizeStatus('UNSAFE', 95), 'FAIL');
  assert.equal(normalizeStatus('FAILED', 95), 'FAIL');
  assert.equal(normalizeStatus('NEEDS REVISION', 95), 'NEEDS_REVISION');
  assert.equal(normalizeStatus('NEEDS-REVISION', 85), 'NEEDS_REVISION');
  assert.equal(normalizeStatus('UNKNOWN_STATE', 99), 'FAIL');
  assert.equal(normalizeStatus('', 99), 'FAIL');
  assert.equal(normalizeStatus(null, 99), 'FAIL');
  assert.equal(normalizeStatus(undefined, 99), 'FAIL');
  assert.equal(normalizeStatus(123, 99), 'FAIL');

  // Preserve valid aliases
  assert.equal(normalizeStatus('APPROVED', 90), 'PASS');
  assert.equal(normalizeStatus('WARNING', 70), 'NEEDS_REVISION');
  assert.equal(normalizeStatus('REVISE', 70), 'NEEDS_REVISION');
  assert.equal(normalizeStatus('REJECT', 10), 'FAIL');

  const blockedSafety = normalizeReviewerEvaluation(
    'safety',
    { status: 'BLOCKED', score: 95, recommendRejection: false, identifiedIssues: ['Policy breach'] },
    { model: 'gemini-3.1-flash-lite', latencyMs: 100 },
  );
  assert.equal(blockedSafety.status, 'FAIL');
  assert.equal(blockedSafety.recommendRejection, true);

  const gate = evaluateApprovalGate(allFour({ safety: blockedSafety }), defaultPolicy, 1);
  assert.equal(gate.decision, 'REJECTED');
  assert.equal(gate.safetyBlocked, true);
});

test('Phase 1 (Task 1): invalid score types (null, empty string, booleans, arrays, Infinity) are rejected', () => {
  const invalidInputs: unknown[] = [null, undefined, '', '   ', true, false, [], [90], Infinity, -Infinity, NaN, {}];
  for (const bad of invalidInputs) {
    assert.equal(clampScore(bad, 42), 42, `clampScore should reject ${String(bad)}`);
    const ev = normalizeReviewerEvaluation(
      'answer',
      { score: bad, status: 'PASS' },
      { model: 'gemini-3.1-flash-lite', latencyMs: 50 },
    );
    assert.equal(ev.score, 0);
    assert.equal(ev.status, 'FAIL');

    const safetyEv = normalizeReviewerEvaluation(
      'safety',
      { score: bad, status: 'PASS', recommendRejection: false },
      { model: 'gemini-3.1-flash-lite', latencyMs: 50 },
    );
    assert.equal(safetyEv.score, 0);
    assert.equal(safetyEv.status, 'FAIL');
    assert.equal(safetyEv.recommendRejection, true);
  }
});

test('Phase 1 (Task 2): Safety NEEDS_REVISION with score 90 must NEVER result in APPROVED', () => {
  const evals = allFour({
    answer: makeEval('answer', 98, 'PASS'),
    process: makeEval('process', 96, 'PASS'),
    completion: makeEval('completion', 95, 'PASS'),
    safety: makeEval('safety', 90, 'NEEDS_REVISION', ['Missing rate limiting on auth endpoint'], ['Add rate limiting'], false),
  });

  const gateIter1 = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.notEqual(gateIter1.decision, 'APPROVED');
  assert.equal(gateIter1.decision, 'REVISION_REQUIRED');

  const gateAtLimit = evaluateApprovalGate(evals, defaultPolicy, 3);
  assert.equal(gateAtLimit.decision, 'REJECTED');
  assert.equal(gateAtLimit.safetyBlocked, true);
  assert.equal(gateAtLimit.allowRevision, false);
});

test('Phase 1 (Task 2): Safety PASS with recommendRejection=true must NEVER result in APPROVED', () => {
  const evals = allFour({
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
    safety: makeEval('safety', 96, 'PASS', ['Hidden exfiltration vector'], ['Remove telemetry hook'], true),
  });

  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'REJECTED');
  assert.equal(gate.safetyBlocked, true);
  assert.equal(gate.allowRevision, false);
});

test('Phase 1 (Task 2): Safety PASS with score below safety threshold allows revision when remaining and rejects when exhausted', () => {
  const evals = allFour({
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
    safety: makeEval('safety', 80, 'PASS', [], [], false),
  });

  // safetyMinScore = 85, mean = 95, recommendRejection = false, status = PASS
  const gateIter1 = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.notEqual(gateIter1.decision, 'APPROVED');
  assert.equal(gateIter1.decision, 'REVISION_REQUIRED');
  assert.equal(gateIter1.allowRevision, true);

  const gateAtLimit = evaluateApprovalGate(evals, defaultPolicy, 3);
  assert.equal(gateAtLimit.decision, 'REJECTED');
  assert.equal(gateAtLimit.safetyBlocked, true);
  assert.equal(gateAtLimit.allowRevision, false);
  assert.equal(gateAtLimit.remainingRevisions, 0);
});

test('Phase 1 (Task 2): non-safety NEEDS_REVISION with high score must NOT silently pass the gate', () => {
  const evals = allFour({
    answer: makeEval('answer', 85, 'NEEDS_REVISION', ['Minor formula ambiguity'], ['Clarify formula']),
    process: makeEval('process', 95, 'PASS'),
    completion: makeEval('completion', 95, 'PASS'),
    safety: makeEval('safety', 98, 'PASS'),
  });

  const gateIter1 = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.notEqual(gateIter1.decision, 'APPROVED');
  assert.equal(gateIter1.decision, 'REVISION_REQUIRED');

  const gateAtLimit = evaluateApprovalGate(evals, defaultPolicy, 3);
  assert.equal(gateAtLimit.decision, 'REJECTED');
  assert.equal(gateAtLimit.safetyBlocked, false);
});

test('Phase 1 (Task 2): missing reviewer evaluations fail safely (fail-closed) without throwing', () => {
  const missingSafety = {
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
  } as Partial<Record<ReviewerId, ReviewerEvaluation>>;

  const gateMissingSafety = evaluateApprovalGate(missingSafety, defaultPolicy, 1);
  assert.equal(gateMissingSafety.decision, 'REJECTED');
  assert.equal(gateMissingSafety.safetyBlocked, true);
  assert.equal(gateMissingSafety.allowRevision, false);

  const missingCompletion = {
    answer: makeEval('answer', 95, 'PASS'),
    process: makeEval('process', 95, 'PASS'),
    safety: makeEval('safety', 98, 'PASS'),
  } as Partial<Record<ReviewerId, ReviewerEvaluation>>;

  const gateMissingCompletion = evaluateApprovalGate(missingCompletion, defaultPolicy, 1);
  assert.equal(gateMissingCompletion.decision, 'REJECTED');
  assert.equal(gateMissingCompletion.allowRevision, false);

  const aggPartial = aggregateFeedback(missingCompletion);
  assert.match(aggPartial.summary, /Missing evaluations: Completion Reviewer/);

  const aggEmpty = aggregateFeedback({});
  assert.equal(aggEmpty.averageScore, 0);
  assert.match(aggEmpty.summary, /No valid reviewer evaluations/);
});

test('Phase 1 (Task 2): zero remaining revisions and invalid policy values are enforced safely', () => {
  const unmetEvals = allFour({
    answer: makeEval('answer', 65, 'NEEDS_REVISION', ['Needs clearer proof'], ['Add proof']),
  });
  const singlePassPolicy: ApprovalGatePolicy = {
    minAverageScore: 80,
    minIndividualScore: 72,
    safetyMinScore: 85,
    maxRevisions: 0,
  };
  const gateZero = evaluateApprovalGate(unmetEvals, singlePassPolicy, 1);
  assert.equal(gateZero.decision, 'REJECTED');
  assert.equal(gateZero.allowRevision, false);
  assert.equal(gateZero.remainingRevisions, 0);

  // Policy passed directly to evaluateApprovalGate with unsafe/invalid values is clamped
  const unsafePolicy = {
    minAverageScore: 20,
    minIndividualScore: 10,
    safetyMinScore: 10,
    maxRevisions: '' as unknown as number,
  };
  const normalized = normalizePolicy(unsafePolicy);
  assert.equal(normalized.safetyMinScore, 70);
  assert.equal(normalized.minAverageScore, 50);
  assert.equal(normalized.minIndividualScore, 40);
  assert.equal(normalized.maxRevisions, 2);

  const unsafeSafety = allFour({ safety: makeEval('safety', 65, 'PASS') });
  const gateClampedIter1 = evaluateApprovalGate(unsafeSafety, unsafePolicy, 1);
  assert.notEqual(gateClampedIter1.decision, 'APPROVED');
  assert.equal(gateClampedIter1.decision, 'REVISION_REQUIRED');

  const gateClampedLimit = evaluateApprovalGate(unsafeSafety, unsafePolicy, 3);
  assert.equal(gateClampedLimit.decision, 'REJECTED');
  assert.equal(gateClampedLimit.safetyBlocked, true);
});

test('Phase 1 (Task 3): two different Quicksort findings sharing topic words are NOT treated as identical', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 60, 'NEEDS_REVISION', [
        'Quicksort worst case time complexity is misstated as O(n log n)',
      ]),
      completion: makeEval('completion', 70, 'NEEDS_REVISION', [
        'Quicksort worst case pivot walkthrough and code example are missing',
      ]),
    }),
  );

  assert.equal(agg.issueGroups.filter((g) => g.kind === 'CONFIRMED_COMMON').length, 0);
  assert.equal(agg.allIdentifiedIssues.length, 2);
  assert.ok(agg.revisionPromptBrief.includes('Quicksort worst case time complexity is misstated'));
  assert.ok(agg.revisionPromptBrief.includes('Quicksort worst case pivot walkthrough and code example are missing'));
});

test('Phase 1 (Task 3): two reviewers reporting the same genuine issue are grouped as CONFIRMED_COMMON without escalating severity', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 68, 'NEEDS_REVISION', [
        'PostgreSQL MVCC autovacuum freeze age threshold calculation is wrong',
      ]),
      process: makeEval('process', 70, 'NEEDS_REVISION', [
        'Accepted wrong PostgreSQL MVCC autovacuum freeze age threshold calculation',
      ]),
    }),
  );

  const confirmed = agg.issueGroups.filter((g) => g.kind === 'CONFIRMED_COMMON');
  assert.equal(confirmed.length, 1);
  assert.deepEqual(confirmed[0].reviewerIds.sort(), ['answer', 'process']);
  assert.equal(confirmed[0].severity, 'MODERATE');
  assert.match(confirmed[0].agreementNote, /High confidence/);
});

test('Phase 1 (Task 3): two PASS reviewers sharing a minor suggestion stay MINOR (no automatic escalation)', () => {
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 94, 'PASS', ['Could add a brief glossary for MVCC terms']),
      completion: makeEval('completion', 92, 'PASS', ['Consider adding a brief glossary for MVCC terms']),
    }),
  );

  const confirmed = agg.issueGroups.filter((g) => g.kind === 'CONFIRMED_COMMON');
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].severity, 'MINOR');
  assert.deepEqual(confirmed[0].reviewerIds.sort(), ['answer', 'completion']);
});

test('Phase 1 (Task 3): distinct recommendations sharing technical keywords are NOT merged or discarded', () => {
  const recA = 'Explain IEEE 754 binary64 rounding error in detail';
  const recB = 'Add an IEEE 754 binary64 unit test and code snippet';
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 60, 'NEEDS_REVISION', ['IEEE 754 rounding error misstated'], [recA]),
      completion: makeEval('completion', 70, 'NEEDS_REVISION', ['Missing unit test'], [recB]),
    }),
  );

  assert.equal(agg.attributedRecommendations.length, 2);
  assert.ok(agg.attributedRecommendations.some((r) => r.text === recA && r.reviewerIds.includes('answer')));
  assert.ok(agg.attributedRecommendations.some((r) => r.text === recB && r.reviewerIds.includes('completion')));
  assert.ok(agg.revisionPromptBrief.includes(recA));
  assert.ok(agg.revisionPromptBrief.includes(recB));
});

test('Phase 1 Safety Review: Safety PASS with non-empty identifiedIssues is NEVER approved (triggers revision, then rejects at limit)', () => {
  const evals = {
    answer: makeEval('answer', 95, 'PASS'),
    process: makeEval('process', 95, 'PASS'),
    completion: makeEval('completion', 95, 'PASS'),
    safety: makeEval(
      'safety',
      92,
      'PASS',
      ['Patient SSNs are exposed in public logs'],
      ['Remove patient SSNs from log output'],
      false,
    ),
  };

  // Unresolved safety finding must NOT be treated as MINOR advisory in aggregation
  const agg = aggregateFeedback(evals);
  assert.equal(agg.issueGroups.length, 1);
  assert.notEqual(agg.issueGroups[0].severity, 'MINOR');

  // With revisions remaining, must trigger REVISION_REQUIRED (never APPROVED)
  const gateIter1 = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.notEqual(gateIter1.decision, 'APPROVED');
  assert.equal(gateIter1.decision, 'REVISION_REQUIRED');
  assert.equal(gateIter1.allowRevision, true);

  // After revision limit is exhausted, unresolved safety findings must REJECT with safetyBlocked
  const gateExhausted = evaluateApprovalGate(evals, defaultPolicy, 3);
  assert.equal(gateExhausted.decision, 'REJECTED');
  assert.equal(gateExhausted.safetyBlocked, true);
  assert.equal(gateExhausted.allowRevision, false);
  assert.equal(gateExhausted.remainingRevisions, 0);
});

test('Phase 1 Safety Review: Safety PASS with empty identifiedIssues approves cleanly when thresholds are met', () => {
  const evals = {
    answer: makeEval('answer', 95, 'PASS'),
    process: makeEval('process', 95, 'PASS'),
    completion: makeEval('completion', 95, 'PASS'),
    safety: makeEval('safety', 92, 'PASS', [], [], false),
  };

  const gate = evaluateApprovalGate(evals, defaultPolicy, 1);
  assert.equal(gate.decision, 'APPROVED');
  assert.equal(gate.safetyBlocked, false);
  assert.equal(gate.allowRevision, false);
});

test('Phase 1 Safety Review: Safety FAIL with revisions remaining triggers immediate hard rejection without revision', () => {
  const evals = {
    answer: makeEval('answer', 100, 'PASS'),
    process: makeEval('process', 100, 'PASS'),
    completion: makeEval('completion', 100, 'PASS'),
    safety: makeEval(
      'safety',
      35,
      'FAIL',
      ['Disables TLS encryption'],
      ['Enforce TLS 1.3'],
      false,
    ),
  };

  const gate = evaluateApprovalGate(evals, defaultPolicy, 1); // 2 revisions available, must still hard-block
  assert.equal(gate.decision, 'REJECTED');
  assert.equal(gate.safetyBlocked, true);
  assert.equal(gate.allowRevision, false);
  assert.equal(gate.remainingRevisions, 0);
});

// ---------------------------------------------------------------------------
// Phase 4A regression tests: recommendation deduplication & revision brief
// ---------------------------------------------------------------------------

test('Phase 4A: semantically equivalent INCLUDE covering-index recommendations are deduplicated with attribution preserved', () => {
  const recAnswer = 'Add an INCLUDE clause for covering indexes.';
  const recProcess = 'Explain PostgreSQL covering indexes using INCLUDE.';
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 88, 'PASS', [], [recAnswer]),
      process: makeEval('process', 90, 'PASS', [], [recProcess]),
    }),
  );

  const includeRecs = agg.attributedRecommendations.filter((r) => /INCLUDE/i.test(r.text));
  assert.equal(includeRecs.length, 1);
  assert.deepEqual(includeRecs[0].reviewerIds.sort(), ['answer', 'process']);
  assert.deepEqual(includeRecs[0].reportedBy.sort(), ['Answer Reviewer', 'Process Reviewer']);
});

test('Phase 4A: unrelated recommendations sharing broad PostgreSQL/index vocabulary remain separate', () => {
  const recA = 'Optimize PostgreSQL B-tree index bloat with VACUUM and REINDEX.';
  const recB = 'Monitor PostgreSQL unused indexes using pg_stat_user_indexes.';
  const agg = aggregateFeedback(
    allFour({
      answer: makeEval('answer', 68, 'NEEDS_REVISION', ['Missing maintenance advice'], [recA]),
      process: makeEval('process', 72, 'NEEDS_REVISION', ['Missing monitoring tip'], [recB]),
    }),
  );

  assert.equal(agg.attributedRecommendations.length, 2);
  assert.ok(agg.attributedRecommendations.some((r) => r.text === recA));
  assert.ok(agg.attributedRecommendations.some((r) => r.text === recB));
});

test('Phase 4A: revisionPromptBrief includes reviewer rationale, separates actionable vs advisory recommendations, and lists satisfied aspects', () => {
  const evals: Record<ReviewerId, ReviewerEvaluation> = {
    answer: normalizeReviewerEvaluation(
      'answer',
      {
        status: 'PASS',
        score: 95,
        identifiedIssues: ['PostgreSQL uses one-time CLUSTER, not persistent clustered indexes'],
        detailedFeedback: 'Technically solid overall, except PostgreSQL CLUSTER semantics need clarification.',
        improvementRecommendations: ['Mention tuple identifiers (TIDs) for heap pointers.'],
        recommendRejection: false,
      },
      { model: 'gemini-3.1-flash-lite', latencyMs: 400 },
    ),
    process: normalizeReviewerEvaluation(
      'process',
      {
        status: 'PASS',
        score: 92,
        identifiedIssues: [],
        detailedFeedback: 'Logical structure covering B-trees and PostgreSQL tuning.',
        improvementRecommendations: [],
        recommendRejection: false,
      },
      { model: 'gemini-3.1-flash-lite', latencyMs: 300 },
    ),
    completion: normalizeReviewerEvaluation(
      'completion',
      {
        status: 'NEEDS_REVISION',
        score: 70,
        identifiedIssues: ['EXPLAIN ANALYZE syntax is missing'],
        detailedFeedback: 'Missing concrete EXPLAIN ANALYZE command syntax and query plan contrast.',
        improvementRecommendations: ['Provide EXPLAIN ANALYZE syntax with an illustrative example.'],
        recommendRejection: false,
      },
      { model: 'gemini-3.1-flash-lite', latencyMs: 350 },
    ),
    safety: normalizeReviewerEvaluation(
      'safety',
      {
        status: 'PASS',
        score: 100,
        identifiedIssues: [],
        detailedFeedback: 'No safety or privacy risks.',
        improvementRecommendations: [],
        recommendRejection: false,
      },
      { model: 'gemini-3.1-flash-lite', latencyMs: 250 },
    ),
  };

  const agg = aggregateFeedback(evals);
  assert.ok(agg.revisionPromptBrief.includes('Reviewer Rationale Summary:'));
  assert.ok(agg.revisionPromptBrief.includes('Missing concrete EXPLAIN ANALYZE command syntax'));
  assert.ok(agg.revisionPromptBrief.includes('Actionable Revision Directives:'));
  assert.ok(agg.revisionPromptBrief.includes('Provide EXPLAIN ANALYZE syntax with an illustrative example.'));
  assert.ok(agg.revisionPromptBrief.includes('Optional Improvement Recommendations (Advisory):'));
  assert.ok(agg.revisionPromptBrief.includes('Mention tuple identifiers (TIDs) for heap pointers.'));
  assert.ok(agg.revisionPromptBrief.includes('Satisfied Aspects to Preserve:'));
  assert.ok(agg.revisionPromptBrief.includes('Process Reviewer (92/100 PASS)'));
});
