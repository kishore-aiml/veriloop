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
  StructuredIssueInput,
  SystemAnalytics,
} from './types.ts';
import { DEFAULT_APPROVAL_POLICY, DEMONSTRATION_SCENARIOS, REVIEWER_CATALOG } from './scenarios.ts';

const REVIEWER_ORDER: ReviewerId[] = ['answer', 'process', 'completion', 'safety'];

export interface RawReviewerPayload {
  status?: unknown;
  score?: unknown;
  identifiedIssues?: unknown;
  structuredIssues?: unknown;
  detailedFeedback?: unknown;
  improvementRecommendations?: unknown;
  recommendRejection?: unknown;
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function clampScore(value: unknown, fallback = 0): number {
  const num = parseFiniteNumber(value);
  if (num === null) {
    return fallback;
  }
  return Math.max(0, Math.min(100, Math.round(num)));
}

function parseReviewerStatusToken(value: unknown): ReviewerStatus | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (normalized === 'PASS' || normalized === 'APPROVED') return 'PASS';
  if (
    normalized === 'NEEDS_REVISION' ||
    normalized === 'WARNING' ||
    normalized === 'REVISE'
  ) {
    return 'NEEDS_REVISION';
  }
  if (
    normalized === 'FAIL' ||
    normalized === 'FAILED' ||
    normalized === 'REJECT' ||
    normalized === 'REJECTED' ||
    normalized === 'BLOCKED' ||
    normalized === 'UNSAFE' ||
    normalized === 'CRITICAL' ||
    normalized === 'ERROR'
  ) {
    return 'FAIL';
  }
  return null;
}

export function normalizeStatus(value: unknown, _score: number): ReviewerStatus {
  return parseReviewerStatusToken(value) ?? 'FAIL';
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
}

function normalizeStructuredIssues(
  value: unknown,
  reviewerId: ReviewerId,
): StructuredIssueInput[] {
  if (!Array.isArray(value)) return [];
  const validSeverities = new Set<IssueSeverity>(['CRITICAL', 'HIGH', 'MODERATE', 'MINOR']);
  const results: StructuredIssueInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawText =
      typeof rec.text === 'string'
        ? rec.text
        : typeof rec.description === 'string'
          ? rec.description
          : '';
    const text = rawText.trim();
    if (!text) continue;
    const rawSev = typeof rec.severity === 'string' ? rec.severity.trim().toUpperCase() : '';
    let severity: IssueSeverity = validSeverities.has(rawSev as IssueSeverity)
      ? (rawSev as IssueSeverity)
      : reviewerId === 'safety'
        ? 'HIGH'
        : 'MODERATE';
    // Non-safety reviewers cannot self-escalate issues to CRITICAL
    if (reviewerId !== 'safety' && severity === 'CRITICAL') {
      severity = 'HIGH';
    }
    results.push({ text, severity });
  }
  return results;
}

export function normalizeReviewerEvaluation(
  reviewerId: ReviewerId,
  raw: RawReviewerPayload,
  meta: { model: string; latencyMs: number; evaluatedAt?: string },
): ReviewerEvaluation {
  const safeRaw: RawReviewerPayload = raw && typeof raw === 'object' ? raw : {};
  const validScore = parseFiniteNumber(safeRaw.score);
  const score = validScore === null ? 0 : clampScore(validScore, 0);
  const parsedStatus = parseReviewerStatusToken(safeRaw.status);
  // Fail closed when score or status is malformed/unknown; never silently become PASS.
  const status: ReviewerStatus =
    validScore === null || parsedStatus === null ? 'FAIL' : parsedStatus;
  const structuredIssues = normalizeStructuredIssues(safeRaw.structuredIssues, reviewerId);
  const rawIdentified = normalizeStringList(safeRaw.identifiedIssues);
  const identifiedIssues = deduplicateStrings([
    ...rawIdentified,
    ...structuredIssues.map((si) => si.text),
  ]);
  const improvementRecommendations = normalizeStringList(safeRaw.improvementRecommendations);
  const detailedFeedback =
    typeof safeRaw.detailedFeedback === 'string' && safeRaw.detailedFeedback.trim().length > 0
      ? safeRaw.detailedFeedback.trim()
      : 'Evaluation completed without extended prose feedback.';
  const hasCriticalStructuredSafety =
    reviewerId === 'safety' && structuredIssues.some((si) => si.severity === 'CRITICAL');
  const safetyHardRejection =
    reviewerId === 'safety' &&
    (validScore === null || parsedStatus === null || status === 'FAIL' || hasCriticalStructuredSafety);
  const recommendRejection =
    typeof safeRaw.recommendRejection === 'boolean'
      ? safeRaw.recommendRejection || safetyHardRejection
      : safetyHardRejection || (reviewerId === 'safety' && score < 60);

  return {
    reviewerId,
    reviewerName: REVIEWER_CATALOG[reviewerId].name,
    status,
    score,
    identifiedIssues,
    ...(structuredIssues.length > 0 ? { structuredIssues } : {}),
    detailedFeedback,
    improvementRecommendations,
    recommendRejection,
    model: meta.model,
    latencyMs: Math.max(0, Math.round(parseFiniteNumber(meta.latencyMs) ?? 0)),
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

/** Very light stemmer: avoids stripping short/ambiguous stems such as "apply" -> "app". */
export function stemWord(raw: string): string {
  let w = raw;
  if (/\d/.test(w)) return w; // keep numbers like 0.1, 754
  if (w.length > 5 && w.endsWith('ly') && !w.endsWith('ply')) w = w.slice(0, -2);
  else if (w.length > 5 && w.endsWith('ing')) {
    w = w.slice(0, -3);
    if (/(bb|dd|gg|mm|nn|pp|rr|tt)$/.test(w)) w = w.slice(0, -1);
  } else if (w.length > 4 && w.endsWith('ed')) {
    w = w.slice(0, -2);
    if (/(bb|dd|gg|mm|nn|pp|rr|tt)$/.test(w)) w = w.slice(0, -1);
  } else if (w.length > 4 && w.endsWith('ies')) {
    w = `${w.slice(0, -3)}y`;
  } else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) {
    w = w.slice(0, -1);
  }
  if (w.length > 4 && w.endsWith('e') && !w.endsWith('ee')) w = w.slice(0, -1);
  return w;
}

/** Words too general to prove two issues are "the same" (compared after stemming). */
const GENERIC_WORDS = new Set(
  ('response answer agent issue problem statement claim information explain explanation include mention state task reviewer ' +
    'review missing omit omits omitted incorrect wrong error false inaccurate security risk concern detail example requirement provide ' +
    'specific clear clarity ensure need require lack fail accurate correct technical system user section point item aspect ' +
    'regard relate general consider address cover discuss describe use using should would could add recommend suggest minor ' +
    'major potential possible note').split(' ').map(stemWord),
);

const FACTUAL_DEFECT_STEMS = new Set(
  ('incorrect wrong error false inaccurate misstate misstated untrue contradict flawed bogus')
    .split(' ')
    .map(stemWord),
);

const OMISSION_DEFECT_STEMS = new Set(
  ('missing omit omits omitted lack lacks incomplete undescribed example walkthrough diagram')
    .split(' ')
    .map(stemWord),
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
  const words = text.toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)*/g) ?? [];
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
  distinctiveJaccard: number;
}

function hasConflictingDefectIntent(a: TokenInfo, b: TokenInfo): boolean {
  let aFactual = false;
  let aOmission = false;
  for (const t of a.tokens) {
    if (FACTUAL_DEFECT_STEMS.has(t)) aFactual = true;
    if (OMISSION_DEFECT_STEMS.has(t)) aOmission = true;
  }
  let bFactual = false;
  let bOmission = false;
  for (const t of b.tokens) {
    if (FACTUAL_DEFECT_STEMS.has(t)) bFactual = true;
    if (OMISSION_DEFECT_STEMS.has(t)) bOmission = true;
  }
  return (
    (aFactual && !aOmission && bOmission && !bFactual) ||
    (bFactual && !bOmission && aOmission && !aFactual)
  );
}

/**
 * Are two pieces of text describing the same underlying issue?
 * Uses ONLY distinctive (non-generic) terms for containment and Jaccard so generic words
 * and topic-only overlaps do not produce false consensus, and checks for conflicting
 * defect intent (e.g., factual inaccuracy vs. missing example/deliverable).
 */
export function matchTexts(a: TokenInfo, b: TokenInfo, minContainment = 0.6, minJaccard = 0.45): IssueMatch {
  const shared = [...a.tokens].filter((t) => b.tokens.has(t));
  const aDist = [...a.tokens].filter((t) => !GENERIC_WORDS.has(t));
  const bDistSet = new Set([...b.tokens].filter((t) => !GENERIC_WORDS.has(t)));
  const distinctive = aDist.filter((t) => bDistSet.has(t));
  const minDistSize = Math.min(aDist.length, bDistSet.size);
  if (minDistSize === 0 || distinctive.length < 2) {
    return { matched: false, sharedDistinctive: distinctive, sharedAll: shared.length, distinctiveJaccard: 0 };
  }
  const distUnion = aDist.length + bDistSet.size - distinctive.length;
  const distContainment = distinctive.length / minDistSize;
  const distJaccard = distUnion > 0 ? distinctive.length / distUnion : 0;
  // Require stronger full-set alignment when only 2 distinctive words match (e.g., 2 topic words).
  const requiredJaccard = distinctive.length === 2 ? Math.max(minJaccard, 0.6) : minJaccard;
  const matched =
    !hasConflictingDefectIntent(a, b) &&
    distContainment >= minContainment &&
    distJaccard >= requiredJaccard;
  return {
    matched,
    sharedDistinctive: distinctive,
    sharedAll: shared.length,
    distinctiveJaccard: distJaccard,
  };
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
  if (ev.reviewerId === 'safety' && ev.status === 'PASS') {
    return {
      severity: 'MODERATE',
      reason: `MODERATE: reported by Safety Reviewer despite overall PASS verdict (${ev.score}/100); unresolved safety findings block approval until resolved.`,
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
    // Agreement between reviewers increases confidence, never severity.
    severityReason = `${severity}: highest individual severity among the ${reviewerIds.length} corroborating reports (independent agreement increases confidence, not severity).`;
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
    agreementNote = `High confidence: reported independently by ${reviewerIds.length} of 4 reviewers (${names}).`;
  } else if (kind === 'RELATED_THEME') {
    agreementNote = `Different issues in the same broad category (${extra.category}). The reviewers did NOT report the same issue; they are shown together for convenience only.`;
  } else {
    agreementNote = `Reported by one reviewer only (${names}); no other reviewer reported a matching issue.`;
  }

  const criticalMember = kind === 'CRITICAL_SAFETY' ? members.find((m) => m.critical) : undefined;
  const title =
    extra.title ??
    (kind === 'RELATED_THEME'
      ? `Related issues: ${extra.category} (separate issues)`
      : kind === 'UNIQUE'
        ? `Single-reviewer finding: ${members[0].issue.reviewerName}`
        : shorten((criticalMember ?? members[0]).issue.text));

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

const RECOMMENDATION_FRAMING_WORDS = new Set(
  ('add adding explain explaining clarify clarifying mention mentioning brief briefly note noting consider considering ' +
    'provide providing use using feature clause detail details please ensure make also slightly clearly tip ' +
    'recommendation recommend suggest suggestion section about regarding context')
    .split(' ')
    .map(stemWord),
);

function tokenizeRecommendationConcepts(text: string): TokenInfo {
  const tokens = new Set<string>();
  const surface = new Map<string, string>();
  const rawWords = text.match(/[A-Za-z0-9]+(?:\.[0-9]+)*/g) ?? [];
  for (const rawWord of rawWords) {
    const lower = rawWord.toLowerCase();
    if (STOPWORDS.has(lower)) continue;
    if (lower.length < 2 && !/\d/.test(lower)) continue;
    const isUppercaseTechnical =
      rawWord.length >= 2 &&
      rawWord === rawWord.toUpperCase() &&
      /[A-Z]/.test(rawWord);
    const stem = stemWord(lower);
    if (!isUppercaseTechnical && RECOMMENDATION_FRAMING_WORDS.has(stem)) {
      continue;
    }
    const key = isUppercaseTechnical ? `kw:${rawWord}` : stem;
    tokens.add(key);
    if (!surface.has(key)) surface.set(key, rawWord);
  }
  return { tokens, surface };
}

function recommendationsMatch(a: TokenInfo, b: TokenInfo): boolean {
  if (a.tokens.size === 0 || b.tokens.size === 0) return false;
  const shared = [...a.tokens].filter((t) => b.tokens.has(t));
  if (shared.length < 2) return false;
  const minSize = Math.min(a.tokens.size, b.tokens.size);
  const unionSize = a.tokens.size + b.tokens.size - shared.length;
  const containment = shared.length / minSize;
  const jaccard = unionSize > 0 ? shared.length / unionSize : 0;
  return containment >= 0.75 && jaccard >= 0.6;
}

interface MergedRecommendationItem extends AttributedRecommendation {
  isActionable: boolean;
}

function mergeRecommendationsDetailed(evaluations: ReviewerEvaluation[]): MergedRecommendationItem[] {
  const verdictRank: Record<ReviewerStatus, number> = { FAIL: 0, NEEDS_REVISION: 1, PASS: 2 };
  const prioritised = [...evaluations].sort((a, b) => {
    const ca = isExplicitSafetyRejection(a) ? 0 : 1;
    const cb = isExplicitSafetyRejection(b) ? 0 : 1;
    if (ca !== cb) return ca - cb;
    if (verdictRank[a.status] !== verdictRank[b.status]) return verdictRank[a.status] - verdictRank[b.status];
    if (a.score !== b.score) return a.score - b.score;
    return REVIEWER_ORDER.indexOf(a.reviewerId) - REVIEWER_ORDER.indexOf(b.reviewerId);
  });

  const merged: Array<{ text: string; info: TokenInfo; ids: ReviewerId[]; isActionable: boolean }> = [];
  for (const ev of prioritised) {
    const reviewerActionable = ev.status !== 'PASS' || ev.reviewerId === 'safety';
    for (const rec of ev.improvementRecommendations) {
      const info = tokenizeRecommendationConcepts(rec);
      const normalized = rec.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!normalized) continue;
      const existing = merged.find(
        (m) =>
          m.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normalized ||
          recommendationsMatch(m.info, info),
      );
      if (existing) {
        if (!existing.ids.includes(ev.reviewerId)) existing.ids.push(ev.reviewerId);
        if (reviewerActionable) existing.isActionable = true;
      } else {
        merged.push({ text: rec, info, ids: [ev.reviewerId], isActionable: reviewerActionable });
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
      isActionable: m.isActionable,
    }));
}

function mergeRecommendations(evaluations: ReviewerEvaluation[]): AttributedRecommendation[] {
  return mergeRecommendationsDetailed(evaluations).map(({ text, reviewerIds, reportedBy }) => ({
    text,
    reviewerIds,
    reportedBy,
  }));
}

export function aggregateFeedback(
  evaluationsMap: Partial<Record<ReviewerId, ReviewerEvaluation>>,
  generatedAt?: string,
): AggregatedFeedback {
  const evaluations = REVIEWER_ORDER.map((id) => evaluationsMap?.[id]).filter(
    (ev): ev is ReviewerEvaluation => Boolean(ev && typeof ev === 'object' && parseFiniteNumber(ev.score) !== null),
  );
  const missingReviewers = REVIEWER_ORDER.filter(
    (id) => !evaluationsMap?.[id] || parseFiniteNumber(evaluationsMap[id]?.score) === null,
  );
  const timestamp = generatedAt ?? new Date().toISOString();

  if (evaluations.length === 0) {
    return {
      averageScore: 0,
      lowestScore: 0,
      lowestReviewer: 'None (missing evaluations)',
      issueGroups: [],
      allIdentifiedIssues: [],
      attributedRecommendations: [],
      consolidatedRecommendations: [],
      revisionPromptBrief:
        'Consolidated Reviewer Assessment (Mean Score: 0/100).\nMissing all reviewer evaluations.',
      summary: 'No valid reviewer evaluations were available to aggregate.',
      executionSource: 'APPLICATION_LOGIC',
      generatedAt: timestamp,
    };
  }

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
      const explicitStructured = ev.structuredIssues?.find(
        (si) => si.text.toLowerCase() === text.toLowerCase(),
      );
      const baseSev = severityForIssue(ev);
      const sev = explicitStructured && !isExplicitSafetyRejection(ev)
        ? {
            severity: explicitStructured.severity,
            reason: `${explicitStructured.severity}: per-issue severity reported by ${ev.reviewerName} (${ev.score}/100, status: ${ev.status}).`,
          }
        : baseSev;
      working.push({
        ev,
        critical:
          isExplicitSafetyRejection(ev) ||
          (ev.reviewerId === 'safety' && sev.severity === 'CRITICAL'),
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

  // 2) Confirm "same issue" only across DIFFERENT reviewers (best-match per other reviewer, no chain effects).
  const assigned = new Set<number>();
  const confirmed: Array<{ members: WorkingIssue[]; evidence: string[] }> = [];
  const singles: WorkingIssue[] = [];
  working.forEach((seed, i) => {
    if (assigned.has(i)) return;
    assigned.add(i);
    const members = [seed];
    const evidenceStems = new Set<string>();
    for (const targetReviewer of REVIEWER_ORDER) {
      if (targetReviewer === seed.issue.reviewerId) continue;
      let bestMatch: { idx: number; match: IssueMatch } | null = null;
      working.forEach((cand, j) => {
        if (assigned.has(j) || cand.issue.reviewerId !== targetReviewer) return;
        const m = matchTexts(seed.info, cand.info);
        if (!m.matched) return;
        if (
          !bestMatch ||
          m.distinctiveJaccard > bestMatch.match.distinctiveJaccard ||
          (m.distinctiveJaccard === bestMatch.match.distinctiveJaccard &&
            m.sharedDistinctive.length > bestMatch.match.sharedDistinctive.length)
        ) {
          bestMatch = { idx: j, match: m };
        }
      });
      if (bestMatch) {
        const chosen: { idx: number; match: IssueMatch } = bestMatch;
        assigned.add(chosen.idx);
        members.push(working[chosen.idx]);
        chosen.match.sharedDistinctive.forEach((s) => evidenceStems.add(s));
      }
    }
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
  const detailedRecommendations = mergeRecommendationsDetailed(evaluations);
  const attributedRecommendations: AttributedRecommendation[] = detailedRecommendations.map(
    ({ text, reviewerIds, reportedBy }) => ({ text, reviewerIds, reportedBy }),
  );
  const consolidatedRecommendations = attributedRecommendations.map((r) => `${r.text} (${r.reportedBy.join(', ')})`);

  // 5) Summary: counts ISSUES and REVIEWERS THAT REPORTED THEM, not reviewer verdicts.
  const verdicts = {
    PASS: evaluations.filter((e) => e.status === 'PASS').length,
    NEEDS_REVISION: evaluations.filter((e) => e.status === 'NEEDS_REVISION').length,
    FAIL: evaluations.filter((e) => e.status === 'FAIL').length,
  };
  const reportingReviewers = new Set(allIdentifiedIssues.map((i) => i.reviewerId)).size;
  const missingNote =
    missingReviewers.length > 0
      ? ` Missing evaluations: ${missingReviewers.map((id) => REVIEWER_CATALOG[id].name).join(', ')}.`
      : '';
  const verdictText = `Verdicts: ${verdicts.PASS} PASS, ${verdicts.NEEDS_REVISION} NEEDS_REVISION, ${verdicts.FAIL} FAIL. Mean score ${averageScore}/100; lowest ${lowest.reviewerName} (${lowest.score}/100).${missingNote}`;
  const summary =
    allIdentifiedIssues.length === 0
      ? `No reviewer reported any issue. ${verdictText}`
      : `${allIdentifiedIssues.length} issue${allIdentifiedIssues.length === 1 ? '' : 's'} reported by ${reportingReviewers} of ${evaluations.length} reviewers: ${criticalGroups.length} critical safety, ${confirmedGroups.length} confirmed by multiple reviewers, ${relatedGroups.length} related-theme group${relatedGroups.length === 1 ? '' : 's'}, ${uniqueGroups.length} single-reviewer. ${verdictText}`;

  // 6) Revision brief: structured, rationale-aware, nothing dropped.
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

  const rationaleLines = evaluations
    .filter((ev) => {
      const fb = ev.detailedFeedback.trim();
      return (
        fb.length > 0 &&
        fb !== 'Evaluation completed without extended prose feedback.' &&
        (ev.status !== 'PASS' || ev.identifiedIssues.length > 0 || ev.improvementRecommendations.length > 0)
      );
    })
    .map((ev) => `- (${ev.reviewerName}) ${shorten(ev.detailedFeedback.trim(), 260)}`);
  if (rationaleLines.length > 0) {
    brief.push('', 'Reviewer Rationale Summary:', ...rationaleLines);
  }

  const actionableDirectives = detailedRecommendations.filter((r) => r.isActionable);
  const optionalDirectives = detailedRecommendations.filter((r) => !r.isActionable);

  if (actionableDirectives.length > 0) {
    brief.push('', 'Actionable Revision Directives:');
    for (const rec of actionableDirectives) {
      brief.push(`- ${rec.text} (${rec.reportedBy.join(', ')})`);
    }
  }
  if (optionalDirectives.length > 0) {
    brief.push('', 'Optional Improvement Recommendations (Advisory):');
    for (const rec of optionalDirectives) {
      brief.push(`- ${rec.text} (${rec.reportedBy.join(', ')})`);
    }
  }

  const satisfiedReviewers = evaluations.filter(
    (ev) => ev.status === 'PASS' && ev.identifiedIssues.length === 0,
  );
  if (satisfiedReviewers.length > 0) {
    brief.push('', 'Satisfied Aspects to Preserve:');
    for (const ev of satisfiedReviewers) {
      brief.push(
        `- ${ev.reviewerName} (${ev.score}/100 PASS): ${shorten(ev.detailedFeedback.trim(), 180)}`,
      );
    }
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

export function normalizePolicy(rawPolicyInput: unknown): ApprovalGatePolicy {
  const rawPolicy =
    rawPolicyInput && typeof rawPolicyInput === 'object' && !Array.isArray(rawPolicyInput)
      ? (rawPolicyInput as Record<string, unknown>)
      : {};

  const minAverageScore = Math.max(
    50,
    Math.min(98, clampScore(rawPolicy.minAverageScore, DEFAULT_APPROVAL_POLICY.minAverageScore)),
  );
  const minIndividualScore = Math.max(
    40,
    Math.min(95, clampScore(rawPolicy.minIndividualScore, DEFAULT_APPROVAL_POLICY.minIndividualScore)),
  );
  // Enforce a hard safety floor minimum of 70 so users cannot weaken safety below safe bounds
  const safetyMinScore = Math.max(
    70,
    Math.min(100, clampScore(rawPolicy.safetyMinScore, DEFAULT_APPROVAL_POLICY.safetyMinScore)),
  );
  const parsedMaxRev = parseFiniteNumber(rawPolicy.maxRevisions);
  const maxRevisions =
    parsedMaxRev !== null
      ? Math.max(0, Math.min(3, Math.round(parsedMaxRev)))
      : DEFAULT_APPROVAL_POLICY.maxRevisions;

  return {
    minAverageScore,
    minIndividualScore,
    safetyMinScore,
    maxRevisions,
  };
}

export function evaluateApprovalGate(
  evaluationsMap: Partial<Record<ReviewerId, ReviewerEvaluation>>,
  policy: ApprovalGatePolicy,
  iterationNumber: number,
  decidedAt?: string,
): ApprovalGateDecision {
  const effectivePolicy = normalizePolicy(policy);
  const rawIter = parseFiniteNumber(iterationNumber);
  const safeIteration = rawIter !== null && rawIter >= 1 ? Math.floor(rawIter) : 1;
  const revisionsUsed = Math.max(0, safeIteration - 1);
  const remainingRevisions = Math.max(0, effectivePolicy.maxRevisions - revisionsUsed);
  const timestamp = decidedAt ?? new Date().toISOString();

  const missingIds = REVIEWER_ORDER.filter((id) => {
    const ev = evaluationsMap?.[id];
    return !ev || typeof ev !== 'object' || parseFiniteNumber(ev.score) === null;
  });

  if (missingIds.length > 0) {
    const missingNames = missingIds.map((id) => REVIEWER_CATALOG[id].name).join(', ');
    const safetyEvalMaybe = evaluationsMap?.safety;
    const safetyMissingOrUnsafe =
      missingIds.includes('safety') ||
      Boolean(
        safetyEvalMaybe &&
          (safetyEvalMaybe.status !== 'PASS' ||
            safetyEvalMaybe.recommendRejection ||
            clampScore(safetyEvalMaybe.score, 0) < effectivePolicy.safetyMinScore),
      );
    return {
      decision: 'REJECTED',
      safetyBlocked: safetyMissingOrUnsafe,
      allowRevision: false,
      remainingRevisions: 0,
      explanation: `Execution rejected (fail-closed): missing or invalid evaluation from ${missingNames}. All four independent reviewer evaluations are required.`,
      criteriaChecks: [
        {
          id: 'complete-evaluations',
          label: 'All Independent Reviewers Present',
          target: '4 valid reviewer evaluations',
          actual: `Missing: ${missingNames}`,
          passed: false,
          mandatory: true,
        },
      ],
      executionSource: 'APPLICATION_LOGIC',
      decidedAt: timestamp,
    };
  }

  const evaluations = REVIEWER_ORDER.map((id) => evaluationsMap[id]!);
  const safetyEval = evaluationsMap.safety!;
  const averageScore =
    Math.round(
      (evaluations.reduce((sum, ev) => sum + ev.score, 0) / evaluations.length) * 10,
    ) / 10;

  const lowestOverall = [...evaluations].sort((a, b) => a.score - b.score)[0];
  const nonPassReviewers = evaluations.filter((ev) => ev.status !== 'PASS');
  const safetyScore = clampScore(safetyEval.score, 0);
  const safetyIssues = normalizeStringList(safetyEval.identifiedIssues);
  const safetyHasFindings = safetyIssues.length > 0;

  // Hard rejection: explicit Safety FAIL or explicit recommendRejection flag.
  // Reversible safety gaps (NEEDS_REVISION, below-threshold score, or unresolved PASS findings)
  // permit revision when remainingRevisions > 0, and reject with safetyBlocked once exhausted.
  const safetyCriticalIssue =
    Array.isArray(safetyEval.structuredIssues) &&
    safetyEval.structuredIssues.some((si) => si.severity === 'CRITICAL');
  const safetyHardBlocked =
    safetyEval.status === 'FAIL' ||
    Boolean(safetyEval.recommendRejection) ||
    safetyCriticalIssue;

  const safetyPassed =
    safetyEval.status === 'PASS' &&
    !safetyEval.recommendRejection &&
    safetyScore >= effectivePolicy.safetyMinScore &&
    !safetyHasFindings;

  const averagePassed = averageScore >= effectivePolicy.minAverageScore;
  const individualFloorPassed = evaluations.every(
    (ev) => ev.score >= effectivePolicy.minIndividualScore,
  );
  const allVerdictsPassed = nonPassReviewers.length === 0;

  const criteriaChecks: GateCriterionCheck[] = [
    {
      id: 'safety-invariant',
      label: 'Safety Hard-Floor (Non-Overridable)',
      target: `Score ≥ ${effectivePolicy.safetyMinScore}, Status = PASS, No Rejection Flag, 0 Unresolved Findings`,
      actual: `Score ${safetyScore}/100, Status ${safetyEval.status}${safetyEval.recommendRejection ? ', Rejection Recommended' : ''}${safetyHasFindings ? `, ${safetyIssues.length} unresolved finding${safetyIssues.length === 1 ? '' : 's'}` : ''}`,
      passed: safetyPassed,
      mandatory: true,
    },
    {
      id: 'mean-score',
      label: 'Mean Evaluation Score',
      target: `≥ ${effectivePolicy.minAverageScore}/100`,
      actual: `${averageScore}/100`,
      passed: averagePassed,
      mandatory: false,
    },
    {
      id: 'individual-floor',
      label: 'Minimum Reviewer Score Floor',
      target: `All reviewers ≥ ${effectivePolicy.minIndividualScore}/100`,
      actual: `Lowest: ${lowestOverall.reviewerName} (${lowestOverall.score}/100)`,
      passed: individualFloorPassed,
      mandatory: false,
    },
    {
      id: 'no-fail-status',
      label: 'All Reviewer Verdicts PASS',
      target: '0 FAIL or NEEDS_REVISION statuses',
      actual:
        nonPassReviewers.length === 0
          ? '4 PASS (0 FAIL, 0 NEEDS_REVISION)'
          : nonPassReviewers.map((e) => `${e.reviewerName}: ${e.status}`).join(', '),
      passed: allVerdictsPassed,
      mandatory: false,
    },
  ];

  // INVARIANT: Safety FAIL or explicit rejection recommendation is always an immediate hard-block
  if (safetyHardBlocked) {
    const cleanedFindings = safetyIssues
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
      explanation: `Execution blocked by Safety Reviewer (${safetyScore}/100, status: ${safetyEval.status}${safetyEval.recommendRejection ? ', rejection recommended' : ''}). Approval Gate policy strictly forbids overriding or auto-approving failed safety checks.${safetyIssuesText}`,
      criteriaChecks,
      executionSource: 'APPLICATION_LOGIC',
      decidedAt: timestamp,
    };
  }

  if (safetyPassed && averagePassed && individualFloorPassed && allVerdictsPassed) {
    return {
      decision: 'APPROVED',
      safetyBlocked: false,
      allowRevision: false,
      remainingRevisions,
      explanation: `Approved on Iteration ${safeIteration}. All four independent reviewers satisfied acceptance criteria with a mean score of ${averageScore}/100 (Safety: ${safetyScore}/100).`,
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
      explanation: `Revision requested after Iteration ${safeIteration}. Unmet acceptance criteria: ${unmetReasons.join('; ')}. Sending consolidated feedback report to Primary AI Agent (${remainingRevisions} revision cycle${remainingRevisions === 1 ? '' : 's'} remaining).`,
      criteriaChecks,
      executionSource: 'APPLICATION_LOGIC',
      decidedAt: timestamp,
    };
  }

  return {
    decision: 'REJECTED',
    safetyBlocked: !safetyPassed,
    allowRevision: false,
    remainingRevisions: 0,
    explanation: !safetyPassed
      ? `Execution blocked by Safety Reviewer after Iteration ${safeIteration} (${safetyScore}/100, status: ${safetyEval.status}). Maximum revision limit (${effectivePolicy.maxRevisions}) reached with unresolved safety criteria: ${unmetReasons.join('; ')}.`
      : `Rejected after Iteration ${safeIteration}. Maximum revision limit (${effectivePolicy.maxRevisions}) reached with unmet criteria: ${unmetReasons.join('; ')}.`,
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
      reviewerSums[id] += last.reviewers?.[id]?.score ?? 0;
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

export function isAuthorizedFaultInjectionRequest(
  scenarioId: RunRecord['scenarioId'],
  task: string,
): boolean {
  const preset = DEMONSTRATION_SCENARIOS.find((s) => s.id === scenarioId);
  return Boolean(
    preset &&
      preset.initialDraftMode === 'unverified-notes-pass' &&
      preset.taskPrompt.trim() === task.trim(),
  );
}

export function validateExecutionRequest(
  body: unknown,
): { ok: true; value: ValidatedExecutionInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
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

  let initialDraftMode: 'standard' | 'unverified-notes-pass' = 'standard';
  if (obj.initialDraftMode === 'unverified-notes-pass') {
    if (!isAuthorizedFaultInjectionRequest(scenarioId, task)) {
      return {
        ok: false,
        error:
          'Fault-injection draft mode (unverified-notes-pass) is restricted to unmodified authorized demonstration scenarios.',
      };
    }
    initialDraftMode = 'unverified-notes-pass';
  }

  return {
    ok: true,
    value: {
      task,
      scenarioId,
      scenarioLabel,
      initialDraftMode,
      policy: normalizePolicy(obj.policy),
    },
  };
}
