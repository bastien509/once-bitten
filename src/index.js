import { makeResolver } from '@forge/resolver';
import { listReleases, getRelease, decide, withdraw, componentHistory, snapshotAll } from './service.js';
import { asAppScope } from './jira.js';
import { sampleReleases } from './engine/sample.js';
import { SCORING_RULES, VERDICT_BANDS } from './engine/rules.js';

const sampleView = (r) => ({ ...r, sample: true, decision: null, effectiveVerdict: r.verdict, log: [], trend: [], teamsAvailable: true });


function projectFrom(context) {
  const key = context?.extension?.project?.key;
  if (!key) throw new Error('Open Once Bitten from a Jira project.');
  return key;
}

function safe(fn) {
  return async (req) => {
    try {
      return { ok: true, data: await fn(req) };
    } catch (e) {
      console.error('Once Bitten resolver error', e?.message);
      return { ok: false, error: e?.message || 'Something went wrong.' };
    }
  };
}

export const handler = makeResolver({
  listReleases: safe(({ context }) => listReleases(projectFrom(context))),
  getRelease: safe(({ payload, context }) => getRelease(projectFrom(context), payload?.versionId)),
  decide: safe(({ payload, context }) => decide(projectFrom(context), payload?.versionId, { kind: payload?.kind, reason: payload?.reason }, context.accountId)),
  withdraw: safe(({ payload, context }) => withdraw(projectFrom(context), payload?.versionId, context.accountId)),
  // Sample releases for a project with nothing to check yet, clearly marked as samples on the page.
  sampleReleases: safe(async () => ({ projectKey: 'SAMPLE', sample: true, releases: sampleReleases().map(sampleView), more: 0, teamsAvailable: true, history: [{}, {}, {}] })),
  sampleRelease: safe(async ({ payload }) => {
    const r = sampleReleases().find((x) => x.release.id === payload?.versionId) || sampleReleases()[0];
    return sampleView(r);
  }),
  scoringRules: safe(async () => ({ rules: SCORING_RULES, bands: VERDICT_BANDS })),
});

// ---------------------------------------------------------------- daily score snapshot (scheduledTrigger)
// Scores every upcoming release once a day, as the app, so the score trend has no gaps
// on days nobody opened the page.
export const dailySnapshot = async () => {
  try {
    const r = await asAppScope(() => snapshotAll());
    console.log('daily snapshot', JSON.stringify(r));
  } catch (e) {
    console.error('daily snapshot failed', e?.message);
  }
};

// ---------------------------------------------------------------- MCP tools (rovo:mcp)
// Each tool returns plain JSON that an agent can quote back to a person.

function projectFromAction(payload) {
  const key = payload?.projectKey || payload?.context?.jira?.projectKey;
  if (!key) throw new Error('Give the Jira project key, for example PAY.');
  return String(key);
}

async function run(fn) {
  try {
    return await fn();
  } catch (e) {
    return { error: e?.message || 'Something went wrong.' };
  }
}

function brief(r) {
  return {
    release: r.release.name,
    releaseId: r.release.id,
    releaseDate: r.release.releaseDate,
    verdict: r.verdict,
    effectiveVerdict: r.effectiveVerdict,
    score: r.score,
    work: r.stats,
    reasons: r.signals.filter((s) => s.severity !== 'ok').map((s) => ({ check: s.id, severity: s.severity, pointsLost: s.points, finding: s.title, detail: s.detail, evidence: s.evidence, nextStep: s.action, ...(s.owners ? { talkToTeams: s.owners } : {}) })),
    passed: r.signals.filter((s) => s.severity === 'ok').map((s) => s.title),
    teamsHoldingOpenWork: r.teams || undefined,
    decision: r.decision && { kind: r.decision.kind, reason: r.decision.reason, by: r.decision.byName || r.decision.by, at: r.decision.at, stale: r.decision.stale },
  };
}

export const listReleasesTool = (payload) => run(async () => {
  const r = await listReleases(projectFromAction(payload));
  return { projectKey: r.projectKey, releases: r.releases.map((x) => ({ release: x.release.name, releaseId: x.release.id, releaseDate: x.release.releaseDate, verdict: x.verdict, effectiveVerdict: x.effectiveVerdict, score: x.score, topReason: x.signals.find((s) => s.severity === 'stop' || s.severity === 'risk')?.title || null })), pastReleasesLearnedFrom: r.history };
});

export const getReadinessTool = (payload) => run(async () => {
  const r = await getRelease(projectFromAction(payload), payload?.release);
  const memory = (r.memory || []).map((m) => ({ ...m, releases: m.releases.map((x) => ({ ...x, bugs: x.bugs.map(({ assigneeId, ...b }) => b) })) }));
  return { projectKey: r.projectKey, ...brief(r), componentMemory: memory, scoreTrend: r.trend, howTheScoreWorks: { rules: SCORING_RULES, verdicts: VERDICT_BANDS } };
});

export const componentHistoryTool = (payload) => run(() => componentHistory(projectFromAction(payload), payload?.component));

export const recordDecisionTool = (payload, context) => run(async () => {
  const kind = String(payload?.decision || '').trim().toLowerCase();
  const r = await decide(projectFromAction(payload), payload?.release, { kind, reason: payload?.reason }, context?.principal?.accountId || 'agent');
  return { recorded: true, ...brief(r) };
});
