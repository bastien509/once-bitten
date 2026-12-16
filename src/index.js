import Resolver from '@forge/resolver';
import { listReleases, getRelease, decide, withdraw, componentHistory } from './service.js';

const resolver = new Resolver();

function projectFrom(context) {
  const key = context?.extension?.project?.key;
  if (!key) throw new Error('Open ShipSure from a Jira project.');
  return key;
}

function safe(fn) {
  return async (req) => {
    try {
      return { ok: true, data: await fn(req) };
    } catch (e) {
      console.error('ShipSure resolver error', e?.message);
      return { ok: false, error: e?.message || 'Something went wrong.' };
    }
  };
}

resolver.define('listReleases', safe(({ context }) => listReleases(projectFrom(context))));
resolver.define('getRelease', safe(({ payload, context }) => getRelease(projectFrom(context), payload?.versionId)));
resolver.define('decide', safe(({ payload, context }) => decide(projectFrom(context), payload?.versionId, { kind: payload?.kind, reason: payload?.reason }, context.accountId)));
resolver.define('withdraw', safe(({ payload, context }) => withdraw(projectFrom(context), payload?.versionId, context.accountId)));

export const handler = resolver.getDefinitions();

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
    reasons: r.signals.filter((s) => s.severity !== 'ok').map((s) => ({ check: s.id, severity: s.severity, pointsLost: s.points, finding: s.title, detail: s.detail, evidence: s.evidence, nextStep: s.action })),
    passed: r.signals.filter((s) => s.severity === 'ok').map((s) => s.title),
    decision: r.decision && { kind: r.decision.kind, reason: r.decision.reason, by: r.decision.byName || r.decision.by, at: r.decision.at, stale: r.decision.stale },
  };
}

export const listReleasesTool = (payload) => run(async () => {
  const r = await listReleases(projectFromAction(payload));
  return { projectKey: r.projectKey, releases: r.releases.map((x) => ({ release: x.release.name, releaseId: x.release.id, releaseDate: x.release.releaseDate, verdict: x.verdict, effectiveVerdict: x.effectiveVerdict, score: x.score, topReason: x.signals.find((s) => s.severity === 'stop' || s.severity === 'risk')?.title || null })), pastReleasesLearnedFrom: r.history };
});

export const getReadinessTool = (payload) => run(async () => {
  const r = await getRelease(projectFromAction(payload), payload?.release);
  return { projectKey: r.projectKey, ...brief(r), componentMemory: r.memory, scoreTrend: r.trend };
});

export const componentHistoryTool = (payload) => run(() => componentHistory(projectFromAction(payload), payload?.component));

export const recordDecisionTool = (payload, context) => run(async () => {
  const kind = String(payload?.decision || '').trim().toLowerCase();
  const r = await decide(projectFromAction(payload), payload?.release, { kind, reason: payload?.reason }, context?.principal?.accountId || 'agent');
  return { recorded: true, ...brief(r) };
});
