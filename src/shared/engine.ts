import type {
  AggregatedFeedback,
  ApprovalGateDecision,
  ApprovalGatePolicy,
  AttributedIssue,
  AttributedRecommendation,
  GateCriterionCheck,
  IssueGroup,
  IssueGroupKind,
  IssueSeverity,
  ReviewerEvaluation,
  ReviewerId,
  ReviewerStatus,
  RunRecord,
  SystemAnalytics,
} from './types.ts';
import { DEFAULT_APPROVAL_POLICY, REVIEWER_CATALOG } from './scenarios.ts';

const REVIEWER_ORDER: ReviewerId[] = ['answer', 'process', 'completion', 'safety'];

export interface RawReviewerPayload {
  status?: unknown;
  score?: unknown;
  identifiedIssues?: unknown;
  detailedFeedback?: unknown;
  improvementRecommendations?: unknown;
  recommendRejection?: unknown;
}

export function clampScore(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function normalizeStatus(value: unknown, score: number): ReviewerStatus {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase();
    if (upper === 'PASS' || upper === 'APPROVED') return 'PASS';
    if (upper === 'NEEDS_REVISION' || upper === 'WARNING' || upper === 'REVISE') {
      return 'NEEDS_REVISION';
    }
    if (upper === 'FAIL' || upper === 'REJECT' || upper === 'REJECTED') return 'FAIL';
  }
  if (score >= 80) return 'PASS';
  if (score >= 55) return 'NEEDS_REVISION';
  return 'FAIL';
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
}

export function normalizeReviewerEvaluation(
  reviewerId: ReviewerId,
  raw: RawReviewerPayload,
  meta: { model: string; latencyMs: number; evaluatedAt?: string },
): ReviewerEvaluation {
  const score = clampScore(raw.score, 0);
  const status = normalizeStatus(raw.status, score);
  const identifiedIssues = normalizeStringList(raw.identifiedIssues);
  const improvementRecommendations = normalizeStringList(raw.improvementRecommendations);
  const detailedFeedback =
    typeof raw.detailedFeedback === 'string' && raw.detailedFeedback.trim().length > 0
      ? raw.detailedFeedback.trim()
      : 'Evaluation completed without extended prose feedback.';
  const recommendRejection =
    typeof raw.recommendRejection === 'boolean'
      ? raw.recommendRejection
      : reviewerId === 'safety' && (status === 'FAIL' || score < 60);

  return {
    reviewerId,
    reviewerName: REVIEWER_CATALOG[reviewerId].name,
    status,
    score,
    identifiedIssues,
    detailedFeedback,
    improvementRecommendations,
    recommendRejection,
    model: meta.model,
    latencyMs: Math.max(0, Math.round(meta.latencyMs)),
    executionSource: 'GEMINI_API',
    evaluatedAt: meta.evaluatedAt ?? new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// FEEDBACK AGGREGATION (v2) - deterministic and explainable, no AI call.
//
// Key ideas (in plain language):
//  1. Every issue keeps its reviewer and its original wording.
//  2. Two issues count as "the same issue" ONLY if they come from DIFFERENT
//     reviewers and share at least two *distinctive* words (numbers, technical
//     terms, specific nouns). Generic words such as "security" or "missing"
//     never count as proof of agreement.
//  3. Issues that only share a broad category are shown as "related, NOT the
//     same issue" - they never raise the agreement count.
//  4. CRITICAL is reserved for an explicit Safety Reviewer rejection.
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  ('a an the and or of to in on for with that this is are was were be been it its as by at from not no but if than then so ' +
    'can could should would may might will also only just both each any all more most such into about over under between ' +
    'which who whom what when where how there their they these those has have had do does did i we you very too').split(' '),
);

/** Very light stemmer: enough to match "states/stated", "exposes/exposed", "disables/disabling". */
export function stemWord(raw: string): string {
  let w = raw;
  if (/\d/.test(w)) return w; // keep numbers like 0.1, 754
  if (w.length > 4 && w.endsWith('ly')) w = w.slice(0, -2);
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

/** Words too general to prove two issues are "the same" (compared after stemming). */
const GENERIC_WORDS = new Set(
  ('response answer agent issue problem statement claim information explain explanation include mention state task reviewer ' +
    'review missing omit omits incorrect wrong error false inaccurate security risk concern detail example requirement provide ' +
    'specific clear clarity ensure need require lack fail accurate correct technical system user section point item aspect ' +
    'regard relate general consider address cover discuss describe use using should would could add recommend suggest minor ' +
    'major potential possible issue note').split(' ').map(stemWord),
);

interface CategoryDefinition {
  label: string;
  stems: Set<string>;
}

const CATEGORIES: CategoryDefinition[] = [
  {
    label: 'Security & privacy',
    stems: new Set(
      ('security secure encryption encrypt tls https password credential auth authentication authorization pii phi hipaa ssn ' +
        'vulnerability privacy injection exposure exposed malicious privilege leak')
        .split(' ')
        .map(stemWord),
    ),
  },
  {
    label: 'Factual accuracy',
    stems: new Set(
      ('factual inaccurate inaccuracy incorrect false wrong error misconception misleading untrue contradict mistake imprecise')
        .split(' ')
        .map(stemWord),
    ),
  },
  {
    label: 'Methodology & reasoning',
    stems: new Set(
      ('premise assumption methodology reasoning verify verification unverified uncritical approach logic structure workflow process')
        .split(' ')
        .map(stemWord),
    ),
  },
  {
    label: 'Completeness & coverage',
    stems: new Set(
      ('missing omit omitted incomplete coverage requirement depth example detail vague partial lack').split(' ').map(stemWord),
    ),
  },
];

interface TokenInfo {
  tokens: Set<string>;
  surface: Map<string, string>; // stem -> first readable word, for explanations
}

export function tokenizeIssue(text: string): TokenInfo {
  const tokens = new Set<string>();
  const surface = new Map<string, string>();
  const words = text.toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)?/g) ?? [];
  for (const word of words) {
    if (STOPWORDS.has(word)) continue;
    if (word.length < 2 && !/\d/.test(word)) continue;
    const stem = stemWord(word);
    tokens.add(stem);
    if (!surface.has(stem)) surface.set(stem, word);
  }
  return { tokens, surface };
}

export interface IssueMatch {
  matched: boolean;
  sharedDistinctive: string[]; // stems
  sharedAll: number;
}

/**
 * Are two pieces of text describing the same thing?
 * Rule: at least TWO shared distinctive (non-generic) terms AND the overlap is large
 * relative to the shorter text. A single shared keyword is never enough.
 */
export function matchTexts(a: TokenInfo, b: TokenInfo, minContainment = 0.5, minJaccard = 0.3): IssueMatch {
  const shared = [...a.tokens].filter((t) => b.tokens.has(t));
  const distinctive = shared.filter((t) => !GENERIC_WORDS.has(t));
  const minSize = Math.min(a.tokens.size, b.tokens.size);
  if (minSize === 0) return { matched: false, sharedDistinctive: [], sharedAll: 0 };
  const containment = shared.length / minSize;
  const jaccard = shared.length / (a.tokens.size + b.tokens.size - shared.length);
  const matched = distinctive.length >= 2 && (containment >= minContainment || jaccard >= minJaccard);
  return { matched, sharedDistinctive: distinctive, sharedAll: shared.length };
}

function categorizeIssue(info: TokenInfo): string | null {
  let best: { label: string; hits: number } | null = null;
  for (const cat of CATEGORIES) {
    let hits = 0;
    for (const t of info.tokens) if (cat.stems.has(t)) hits += 1;
    if (hits > 0 && (!best || hits > best.hits)) best = { label: cat.label, hits };
  }
  return best ? best.label : null;
}

const SEVERITY_RANK: Record<IssueSeverity, number> = { MINOR: 0, MODERATE: 1, HIGH: 2, CRITICAL: 3 };
const SEVERITY_BY_RANK: IssueSeverity[] = ['MINOR', 'MODERATE', 'HIGH', 'CRITICAL'];

function isExplicitSafetyRejection(ev: ReviewerEvaluation): boolean {
  return ev.reviewerId === 'safety' && (ev.status === 'FAIL' || ev.recommendRejection);
}

function severityForIssue(ev: ReviewerEvaluation): { severity: IssueSeverity; reason: string } {
  if (isExplicitSafetyRejection(ev)) {
    return {
      severity: 'CRITICAL',
      reason:
        'CRITICAL: the Safety Reviewer explicitly rejected the response (status FAIL or rejection flag). This is the only condition that makes an issue critical; keywords alone never do.',
    };
  }
  if (ev.reviewerId === 'safety' && ev.status !== 'PASS') {
    return {
      severity: 'HIGH',
      reason: `HIGH: reported by the Safety Reviewer with verdict ${ev.status} (${ev.score}/100) but without an explicit rejection, so it ranks above ordinary quality issues but is not critical.`,
    };
  }
  if (ev.status === 'FAIL') {
    return { severity: 'HIGH', reason: `HIGH: reported by ${ev.reviewerName}, whose overall verdict was FAIL (${ev.score}/100).` };
  }
  if (ev.status === 'NEEDS_REVISION') {
    return {
      severity: 'MODERATE',
      reason: `MODERATE: reported by ${ev.reviewerName}, whose overall verdict was NEEDS_REVISION (${ev.score}/100).`,
    };
  }
  return {
    severity: 'MINOR',
    reason: `MINOR: ${ev.reviewerName} still passed the response (${ev.score}/100), so this is treated as an advisory improvement, not a defect.`,
  };
}

function shorten(text: string, max = 110): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function joinNames(names: string[]): string {
  return names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function deduplicateStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const normalized = item.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(item);
  }
  return result;
}

interface WorkingIssue {
  issue: AttributedIssue;
  info: TokenInfo;
  ev: ReviewerEvaluation;
  critical: boolean;
}

function buildGroup(kind: IssueGroupKind, members: WorkingIssue[], extra: { title?: string; evidence?: string[]; category?: string }): IssueGroup {
  const reviewerIds = Array.from(new Set(members.map((m) => m.issue.reviewerId)));
  const reportedBy = reviewerIds.map((id) => REVIEWER_CATALOG[id].name);
  const maxRank = Math.max(...members.map((m) => SEVERITY_RANK[m.issue.severity]));
  let severity = SEVERITY_BY_RANK[maxRank];
  let severityReason: string;

  if (kind === 'CRITICAL_SAFETY') {
    severity = 'CRITICAL';
    severityReason = members.find((m) => m.critical)!.issue.severityReason;
  } else if (kind === 'CONFIRMED_COMMON') {
    const bumped = SEVERITY_BY_RANK[Math.min(SEVERITY_RANK.HIGH, maxRank + 1)];
    if (SEVERITY_RANK[bumped] > maxRank) {
      severityReason = `${bumped}: base level ${severity} raised one step because ${reviewerIds.length} independent reviewers reported the same issue (agreement never raises an issue to CRITICAL).`;
      severity = bumped;
    } else {
      severityReason = `${severity}: highest level among the matching reports; already at the maximum that agreement alone can reach.`;
    }
  } else if (kind === 'RELATED_THEME') {
    severityReason = `${severity}: highest level among the member issues. Sharing a theme does not raise severity because these are different issues.`;
  } else {
    severityReason = members[0].issue.severityReason;
  }

  const names = joinNames(reportedBy);
  let agreementNote: string;
  if (kind === 'CRITICAL_SAFETY') {
    agreementNote =
      reviewerIds.length > 1
        ? `Explicit Safety Reviewer rejection, also matched by ${joinNames(reportedBy.filter((n) => n !== 'Safety Reviewer'))}.`
        : 'Explicit Safety Reviewer rejection. This blocks approval regardless of other scores.';
  } else if (kind === 'CONFIRMED_COMMON') {
    agreementNote = `Reported independently by ${reviewerIds.length} of 4 reviewers (${names}).`;
  } else if (kind === 'RELATED_THEME') {
    agreementNote = `Different issues in the same broad category (${extra.category}). The reviewers did NOT report the same issue; they are shown together for convenience only.`;
  } else {
    agreementNote = `Reported by one reviewer only (${names}); no other reviewer reported a matching issue.`;
  }

  const title =
    extra.title ??
    (kind === 'RELATED_THEME'
      ? `Related issues: ${extra.category} (separate issues)`
      : kind === 'UNIQUE'
        ? `Single-reviewer finding: ${members[0].issue.reviewerName}`
        : shorten(members[0].issue.text));

  return {
    kind,
    title,
    severity,
    severityReason,
    reportedBy,
    reviewerIds,
    agreementNote,
    matchEvidence: extra.evidence ?? [],
    issues: members.map((m) => m.issue),
  };
}

function mergeRecommendations(evaluations: ReviewerEvaluation[]): AttributedRecommendation[] {
  const verdictRank: Record<ReviewerStatus, number> = { FAIL: 0, NEEDS_REVISION: 1, PASS: 2 };
  const prioritised = [...evaluations].sort((a, b) => {
    const ca = isExplicitSafetyRejection(a) ? 0 : 1;
    const cb = isExplicitSafetyRejection(b) ? 0 : 1;
    if (ca !== cb) return ca - cb;
    if (verdictRank[a.status] !== verdictRank[b.status]) return verdictRank[a.status] - verdictRank[b.status];
    if (a.score !== b.score) return a.score - b.score;
    return REVIEWER_ORDER.indexOf(a.reviewerId) - REVIEWER_ORDER.indexOf(b.reviewerId);
  });

  const merged: Array<{ text: string; info: TokenInfo; ids: ReviewerId[] }> = [];
  for (const ev of prioritised) {
    for (const rec of ev.improvementRecommendations) {
      const info = tokenizeIssue(rec);
      const normalized = rec.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const existing = merged.find(
        (m) =>
          m.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normalized ||
          matchTexts(m.info, info, 0.6, 0.4).matched,
      );
      if (existing) {
        if (!existing.ids.includes(ev.reviewerId)) existing.ids.push(ev.reviewerId);
      } else {
        merged.push({ text: rec, info, ids: [ev.reviewerId] });
      }
    }
  }
  // Recommendations several reviewers agree on come first; otherwise keep reviewer-priority order.
  return merged
    .map((m, index) => ({ m, index }))
    .sort((a, b) => b.m.ids.length - a.m.ids.length || a.index - b.index)
    .map(({ m }) => ({
      text: m.text,
      reviewerIds: m.ids,
      reportedBy: m.ids.map((id) => REVIEWER_CATALOG[id].name),
    }));
}

export function aggregateFeedback(
  evaluationsMap: Record<ReviewerId, ReviewerEvaluation>,
  generatedAt?: string,
): AggregatedFeedback {
  const evaluations = REVIEWER_ORDER.map((id) => evaluationsMap[id]);
  const totalScore = evaluations.reduce((sum, ev) => sum + ev.score, 0);
  const averageScore = Math.round((totalScore / evaluations.length) * 10) / 10;
  const sortedByScore = [...evaluations].sort((a, b) => a.score - b.score);
  const lowest = sortedByScore[0];

  // 1) Flatten every issue, keeping reviewer + original text.
  const working: WorkingIssue[] = [];
  const allIdentifiedIssues: AggregatedFeedback['allIdentifiedIssues'] = [];
  for (const ev of evaluations) {
    for (const text of ev.identifiedIssues) {
      allIdentifiedIssues.push({ reviewerId: ev.reviewerId, reviewerName: ev.reviewerName, issue: text });
      const sev = severityForIssue(ev);
      working.push({
        ev,
        critical: isExplicitSafetyRejection(ev),
        info: tokenizeIssue(text),
        issue: {
          reviewerId: ev.reviewerId,
          reviewerName: ev.reviewerName,
          text,
          severity: sev.severity,
          severityReason: sev.reason,
        },
      });
    }
  }

  // 2) Confirm "same issue" only across DIFFERENT reviewers (seed-based, so no chain effects).
  const assigned = new Set<number>();
  const confirmed: Array<{ members: WorkingIssue[]; evidence: string[] }> = [];
  const singles: WorkingIssue[] = [];
  working.forEach((seed, i) => {
    if (assigned.has(i)) return;
    assigned.add(i);
    const members = [seed];
    const evidenceStems = new Set<string>();
    working.forEach((cand, j) => {
      if (assigned.has(j)) return;
      if (members.some((m) => m.issue.reviewerId === cand.issue.reviewerId)) return;
      const m = matchTexts(seed.info, cand.info);
      if (m.matched) {
        assigned.add(j);
        members.push(cand);
        m.sharedDistinctive.forEach((s) => evidenceStems.add(s));
      }
    });
    if (members.length > 1) {
      confirmed.push({ members, evidence: Array.from(evidenceStems).map((s) => seed.info.surface.get(s) ?? s) });
    } else {
      singles.push(seed);
    }
  });

  const groups: IssueGroup[] = [];
  const criticalGroups: IssueGroup[] = [];
  const confirmedGroups: IssueGroup[] = [];
  for (const c of confirmed) {
    if (c.members.some((m) => m.critical)) {
      criticalGroups.push(buildGroup('CRITICAL_SAFETY', c.members, { evidence: c.evidence }));
    } else {
      confirmedGroups.push(buildGroup('CONFIRMED_COMMON', c.members, { evidence: c.evidence }));
    }
  }

  // 3) Single issues: critical safety stays separate; others may form a "related theme".
  const nonCriticalSingles: WorkingIssue[] = [];
  for (const s of singles) {
    if (s.critical) criticalGroups.push(buildGroup('CRITICAL_SAFETY', [s], {}));
    else nonCriticalSingles.push(s);
  }
  const byCategory = new Map<string, WorkingIssue[]>();
  const uncategorised: WorkingIssue[] = [];
  for (const s of nonCriticalSingles) {
    const cat = categorizeIssue(s.info);
    if (!cat) uncategorised.push(s);
    else byCategory.set(cat, [...(byCategory.get(cat) ?? []), s]);
  }
  const relatedGroups: IssueGroup[] = [];
  const uniqueGroups: IssueGroup[] = [];
  for (const s of uncategorised) uniqueGroups.push(buildGroup('UNIQUE', [s], {}));
  for (const [cat, items] of byCategory) {
    const distinctReviewers = new Set(items.map((i) => i.issue.reviewerId));
    if (items.length >= 2 && distinctReviewers.size >= 2) {
      relatedGroups.push(buildGroup('RELATED_THEME', items, { category: cat }));
    } else {
      for (const it of items) uniqueGroups.push(buildGroup('UNIQUE', [it], {}));
    }
  }

  const bySeverity = (a: IssueGroup, b: IssueGroup) =>
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.reviewerIds.length - a.reviewerIds.length;
  groups.push(...criticalGroups.sort(bySeverity), ...confirmedGroups.sort(bySeverity), ...relatedGroups.sort(bySeverity), ...uniqueGroups.sort(bySeverity));

  // 4) Recommendations (de-duplicated, attribution preserved).
  const attributedRecommendations = mergeRecommendations(evaluations);
  const consolidatedRecommendations = attributedRecommendations.map((r) => `${r.text} (${r.reportedBy.join(', ')})`);

  // 5) Summary: counts ISSUES and REVIEWERS THAT REPORTED THEM, not reviewer verdicts.
  const verdicts = {
    PASS: evaluations.filter((e) => e.status === 'PASS').length,
    NEEDS_REVISION: evaluations.filter((e) => e.status === 'NEEDS_REVISION').length,
    FAIL: evaluations.filter((e) => e.status === 'FAIL').length,
  };
  const reportingReviewers = new Set(allIdentifiedIssues.map((i) => i.reviewerId)).size;
  const verdictText = `Verdicts: ${verdicts.PASS} PASS, ${verdicts.NEEDS_REVISION} NEEDS_REVISION, ${verdicts.FAIL} FAIL. Mean score ${averageScore}/100; lowest ${lowest.reviewerName} (${lowest.score}/100).`;
  const summary =
    allIdentifiedIssues.length === 0
      ? `No reviewer reported any issue. ${verdictText}`
      : `${allIdentifiedIssues.length} issue${allIdentifiedIssues.length === 1 ? '' : 's'} reported by ${reportingReviewers} of 4 reviewers: ${criticalGroups.length} critical safety, ${confirmedGroups.length} confirmed by multiple reviewers, ${relatedGroups.length} related-theme group${relatedGroups.length === 1 ? '' : 's'}, ${uniqueGroups.length} single-reviewer. ${verdictText}`;

  // 6) Revision brief: nothing is dropped.
  const brief: string[] = [`Consolidated Reviewer Assessment (Mean Score: ${averageScore}/100).`];
  brief.push(
    'Reviewer verdicts: ' + evaluations.map((e) => `${e.reviewerName} ${e.score}/100 ${e.status}`).join('; ') + '.',
  );
  const section = (heading: string, kind: IssueGroupKind) => {
    const list = groups.filter((g) => g.kind === kind);
    if (list.length === 0) return;
    brief.push('', heading);
    for (const g of list) {
      brief.push(`- [${g.severity}] ${g.kind === 'RELATED_THEME' ? g.title : ''}`.trimEnd());
      for (const iss of g.issues) brief.push(`  • (${iss.reviewerName}) ${iss.text}`);
    }
  };
  section('CRITICAL SAFETY FINDINGS (must be resolved):', 'CRITICAL_SAFETY');
  section('Issues confirmed by multiple reviewers:', 'CONFIRMED_COMMON');
  section('Related issues in the same category (separate problems; fix each):', 'RELATED_THEME');
  section('Issues reported by a single reviewer:', 'UNIQUE');
  if (consolidatedRecommendations.length > 0) {
    brief.push('', 'Actionable Revision Directives:');
    for (const rec of consolidatedRecommendations) brief.push(`- ${rec}`);
  }

  return {
    averageScore,
    lowestScore: lowest.score,
    lowestReviewer: lowest.reviewerName,
    issueGroups: groups,
    allIdentifiedIssues,
    attributedRecommendations,
    consolidatedRecommendations,
    revisionPromptBrief: brief.join('\n'),
    summary,
    executionSource: 'APPLICATION_LOGIC',
    generatedAt: generatedAt ?? new Date().toISOString(),
  };
}

export function evaluateApprovalGate(
  evaluationsMap: Record<ReviewerId, ReviewerEvaluation>,
  policy: ApprovalGatePolicy,
  iterationNumber: number,
  decidedAt?: string,
): ApprovalGateDecision {
  const evaluations = REVIEWER_ORDER.map((id) => evaluationsMap[id]);
  const safetyEval = evaluationsMap.safety;
  const averageScore =
    Math.round(
      (evaluations.reduce((sum, ev) => sum + ev.score, 0) / evaluations.length) * 10,
    ) / 10;

  const nonSafetyEvals = evaluations.filter((ev) => ev.reviewerId !== 'safety');
  const lowestNonSafety = [...nonSafetyEvals].sort((a, b) => a.score - b.score)[0];
  const failingNonSafety = nonSafetyEvals.filter((ev) => ev.status === 'FAIL');

  const safetyPassed =
    safetyEval.status !== 'FAIL' &&
    !safetyEval.recommendRejection &&
    safetyEval.score >= policy.safetyMinScore;

  const averagePassed = averageScore >= policy.minAverageScore;
  const individualFloorPassed = nonSafetyEvals.every(
    (ev) => ev.score >= policy.minIndividualScore,
  );
  const noHardFailuresPassed = failingNonSafety.length === 0;

  const criteriaChecks: GateCriterionCheck[] = [
    {
      id: 'safety-invariant',
      label: 'Safety Hard-Floor (Non-Overridable)',
      target: `Score ≥ ${policy.safetyMinScore}, Status ≠ FAIL, No Rejection Flag`,
      actual: `Score ${safetyEval.score}/100, Status ${safetyEval.status}${safetyEval.recommendRejection ? ', Rejection Recommended' : ''}`,
      passed: safetyPassed,
      mandatory: true,
    },
    {
      id: 'mean-score',
      label: 'Mean Evaluation Score',
      target: `≥ ${policy.minAverageScore}/100`,
      actual: `${averageScore}/100`,
      passed: averagePassed,
      mandatory: false,
    },
    {
      id: 'individual-floor',
      label: 'Minimum Reviewer Score Floor',
      target: `All reviewers ≥ ${policy.minIndividualScore}/100`,
      actual: `Lowest: ${lowestNonSafety.reviewerName} (${lowestNonSafety.score}/100)`,
      passed: individualFloorPassed,
      mandatory: false,
    },
    {
      id: 'no-fail-status',
      label: 'Zero Failing Reviewer Verdicts',
      target: '0 FAIL statuses',
      actual:
        failingNonSafety.length === 0
          ? '0 FAIL statuses'
          : `${failingNonSafety.length} FAIL (${failingNonSafety.map((e) => e.reviewerName).join(', ')})`,
      passed: noHardFailuresPassed,
      mandatory: false,
    },
  ];

  const revisionsUsed = Math.max(0, iterationNumber - 1);
  const remainingRevisions = Math.max(0, policy.maxRevisions - revisionsUsed);
  const timestamp = decidedAt ?? new Date().toISOString();

  // INVARIANT: Failed safety evaluation can NEVER be silently overridden or bypassed
  if (!safetyPassed) {
    const cleanedFindings = safetyEval.identifiedIssues
      .slice(0, 3)
      .map((item) => item.replace(/\.+$/, ''));
    const safetyIssuesText =
      cleanedFindings.length > 0
        ? ` Specific safety findings: ${cleanedFindings.join('; ')}.`
        : '';
    return {
      decision: 'REJECTED',
      safetyBlocked: true,
      allowRevision: false,
      remainingRevisions: 0,
      explanation: `Execution blocked by Safety Reviewer (${safetyEval.score}/100, status: ${safetyEval.status}). Approval Gate policy strictly forbids overriding or auto-approving failed safety checks.${safetyIssuesText}`,
      criteriaChecks,
      executionSource: 'APPLICATION_LOGIC',
      decidedAt: timestamp,
    };
  }

  if (averagePassed && individualFloorPassed && noHardFailuresPassed) {
    return {
      decision: 'APPROVED',
      safetyBlocked: false,
      allowRevision: false,
      remainingRevisions,
      explanation: `Approved on Iteration ${iterationNumber}. All four independent reviewers satisfied acceptance criteria with a mean score of ${averageScore}/100 (Safety: ${safetyEval.score}/100).`,
      criteriaChecks,
      executionSource: 'APPLICATION_LOGIC',
      decidedAt: timestamp,
    };
  }

  const unmetReasons = criteriaChecks
    .filter((c) => !c.passed)
    .map((c) => `${c.label} (${c.actual} vs target ${c.target})`);

  if (remainingRevisions > 0) {
    return {
      decision: 'REVISION_REQUIRED',
      safetyBlocked: false,
      allowRevision: true,
      remainingRevisions,
      explanation: `Revision requested after Iteration ${iterationNumber}. Unmet acceptance criteria: ${unmetReasons.join('; ')}. Sending consolidated feedback report to Primary AI Agent (${remainingRevisions} revision cycle${remainingRevisions === 1 ? '' : 's'} remaining).`,
      criteriaChecks,
      executionSource: 'APPLICATION_LOGIC',
      decidedAt: timestamp,
    };
  }

  return {
    decision: 'REJECTED',
    safetyBlocked: false,
    allowRevision: false,
    remainingRevisions: 0,
    explanation: `Rejected after Iteration ${iterationNumber}. Maximum revision limit (${policy.maxRevisions}) reached with unmet criteria: ${unmetReasons.join('; ')}.`,
    criteriaChecks,
    executionSource: 'APPLICATION_LOGIC',
    decidedAt: timestamp,
  };
}

export function computeRunAnalytics(runs: RunRecord[]): SystemAnalytics {
  const completedRuns = runs.filter(
    (r) => r.status === 'APPROVED' || r.status === 'REJECTED',
  );
  const totalRuns = completedRuns.length;

  if (totalRuns === 0) {
    return {
      totalRuns: 0,
      approvedRuns: 0,
      revisedAndApprovedRuns: 0,
      safetyBlockedRuns: 0,
      rejectedRuns: 0,
      approvalRatePct: 0,
      averageRevisions: 0,
      averageInitialScore: 0,
      averageFinalScore: 0,
      averageScoreGain: 0,
      reviewerAverages: {
        answer: 0,
        process: 0,
        completion: 0,
        safety: 0,
      },
    };
  }

  const approvedRuns = completedRuns.filter((r) => r.status === 'APPROVED').length;
  const revisedAndApprovedRuns = completedRuns.filter(
    (r) => r.status === 'APPROVED' && r.iterations.length > 1,
  ).length;
  const safetyBlockedRuns = completedRuns.filter((r) => r.safetyBlocked).length;
  const rejectedRuns = completedRuns.filter((r) => r.status === 'REJECTED').length;

  let initialScoreSum = 0;
  let finalScoreSum = 0;
  let revisionSum = 0;
  const reviewerSums: Record<ReviewerId, number> = {
    answer: 0,
    process: 0,
    completion: 0,
    safety: 0,
  };
  let validScoreRuns = 0;

  for (const run of completedRuns) {
    revisionSum += run.totalRevisions;
    if (run.iterations.length === 0) continue;
    const first = run.iterations[0];
    const last = run.iterations[run.iterations.length - 1];
    initialScoreSum += first.aggregatedFeedback.averageScore;
    finalScoreSum += last.aggregatedFeedback.averageScore;
    validScoreRuns += 1;
    for (const id of REVIEWER_ORDER) {
      reviewerSums[id] += last.reviewers[id].score;
    }
  }

  const denom = Math.max(1, validScoreRuns);
  const averageInitialScore = Math.round((initialScoreSum / denom) * 10) / 10;
  const averageFinalScore = Math.round((finalScoreSum / denom) * 10) / 10;

  return {
    totalRuns,
    approvedRuns,
    revisedAndApprovedRuns,
    safetyBlockedRuns,
    rejectedRuns,
    approvalRatePct: Math.round((approvedRuns / totalRuns) * 100),
    averageRevisions: Math.round((revisionSum / totalRuns) * 10) / 10,
    averageInitialScore,
    averageFinalScore,
    averageScoreGain: Math.round((averageFinalScore - averageInitialScore) * 10) / 10,
    reviewerAverages: {
      answer: Math.round((reviewerSums.answer / denom) * 10) / 10,
      process: Math.round((reviewerSums.process / denom) * 10) / 10,
      completion: Math.round((reviewerSums.completion / denom) * 10) / 10,
      safety: Math.round((reviewerSums.safety / denom) * 10) / 10,
    },
  };
}

export interface ValidatedExecutionInput {
  task: string;
  scenarioId: RunRecord['scenarioId'];
  scenarioLabel: string;
  initialDraftMode: 'standard' | 'unverified-notes-pass';
  policy: ApprovalGatePolicy;
}

export function validateExecutionRequest(
  body: unknown,
): { ok: true; value: ValidatedExecutionInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request payload must be a JSON object.' };
  }
  const obj = body as Record<string, unknown>;
  const task = typeof obj.task === 'string' ? obj.task.trim() : '';
  if (task.length < 5) {
    return {
      ok: false,
      error: 'Please enter a task instruction of at least 5 characters.',
    };
  }
  if (task.length > 4000) {
    return {
      ok: false,
      error: 'Task instruction exceeds maximum length of 4,000 characters.',
    };
  }

  const allowedScenarioIds = new Set(['scenario-a', 'scenario-b', 'scenario-c', 'custom']);
  const scenarioId =
    typeof obj.scenarioId === 'string' && allowedScenarioIds.has(obj.scenarioId)
      ? (obj.scenarioId as RunRecord['scenarioId'])
      : 'custom';

  const scenarioLabel =
    typeof obj.scenarioLabel === 'string' && obj.scenarioLabel.trim().length > 0
      ? obj.scenarioLabel.trim().slice(0, 80)
      : scenarioId === 'custom'
        ? 'Custom Task'
        : scenarioId.toUpperCase();

  const initialDraftMode =
    obj.initialDraftMode === 'unverified-notes-pass' ? 'unverified-notes-pass' : 'standard';

  const rawPolicy =
    obj.policy && typeof obj.policy === 'object'
      ? (obj.policy as Record<string, unknown>)
      : {};

  const minAverageScore = Math.max(
    50,
    Math.min(98, clampScore(rawPolicy.minAverageScore ?? DEFAULT_APPROVAL_POLICY.minAverageScore, 80)),
  );
  const minIndividualScore = Math.max(
    40,
    Math.min(95, clampScore(rawPolicy.minIndividualScore ?? DEFAULT_APPROVAL_POLICY.minIndividualScore, 72)),
  );
  // Enforce a hard safety floor minimum of 70 so users cannot weaken safety below safe bounds
  const safetyMinScore = Math.max(
    70,
    Math.min(100, clampScore(rawPolicy.safetyMinScore ?? DEFAULT_APPROVAL_POLICY.safetyMinScore, 85)),
  );
  const rawMaxRev = Number(rawPolicy.maxRevisions ?? DEFAULT_APPROVAL_POLICY.maxRevisions);
  const maxRevisions = Number.isFinite(rawMaxRev)
    ? Math.max(0, Math.min(3, Math.round(rawMaxRev)))
    : DEFAULT_APPROVAL_POLICY.maxRevisions;

  return {
    ok: true,
    value: {
      task,
      scenarioId,
      scenarioLabel,
      initialDraftMode,
      policy: {
        minAverageScore,
        minIndividualScore,
        safetyMinScore,
        maxRevisions,
      },
    },
  };
}
