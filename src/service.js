// Gathers Jira data for a project, runs the engine, and keeps decisions and score trends in Forge storage.
import { kvs } from '@forge/kvs';
import { assessRelease, withDecision, makeDecision, addSnapshot, componentMemory, attributeBugs, DEFAULTS } from './engine/readiness.js';
import { normalizeIssue, splitVersions, findVersion, checkProjectKey } from './engine/normalize.js';
import { getVersions, getDoneStatusIds, search, jqlString, getMyself, canEditIn, getProject } from './jira.js';

const ISSUE_FIELDS = ['summary', 'issuetype', 'status', 'priority', 'assignee', 'components', 'created', 'issuelinks'];
const MAX_UPCOMING = 6;

const decisionKey = (versionId) => `decision:${versionId}`;
const logKey = (versionId) => `log:${versionId}`;
const trendKey = (versionId) => `trend:${versionId}`;

function versionIdJql(id) {
  const s = String(id);
  if (!/^\d+$/.test(s)) throw new Error('That is not a Jira release id.');
  return s; // a bare number is read as the version id, never as a name
}

async function issuesIn(versionId, doneStatusIds) {
  const raw = await search(`fixVersion = ${versionIdJql(versionId)} ORDER BY key ASC`, ISSUE_FIELDS, { expand: 'changelog' });
  return raw.map((r) => normalizeIssue(r, { versionId, doneStatusIds }));
}

/**
 * Pull requests and builds behind a release, from Jira's development information
 * (Bitbucket, GitHub, GitLab and CI tools connected to Jira). Uses documented JQL fields,
 * so it needs no extra scope. Returns null when Jira cannot answer these queries.
 */
async function devInfo(versionId) {
  const base = `fixVersion = ${versionIdJql(versionId)}`;
  const keys = async (jql) => (await search(`${base} AND ${jql}`, ['status'], { limit: 200 })).map((i) => i.key);
  try {
    const linked = await keys('(development[commits].all > 0 OR development[pullrequests].all > 0 OR development[builds].failing > 0)');
    if (!linked.length) return { linked: [], openPullRequests: [], failingBuilds: [] };
    const [openPullRequests, failingBuilds] = await Promise.all([
      keys('development[pullrequests].open > 0'),
      keys('development[builds].failing > 0'),
    ]);
    return { linked, openPullRequests, failingBuilds };
  } catch {
    return null; // development fields are not available on this site
  }
}

/** What happened after each recent past release: which components shipped, and which bugs followed it. */
async function loadHistory(projectKey, past) {
  const recent = past.slice(0, DEFAULTS.historyReleases);
  if (!recent.length) return [];
  const withComponents = await Promise.all(recent.map(async (v) => {
    const shipped = await search(`fixVersion = ${versionIdJql(v.id)}`, ['components'], { limit: 200 });
    return { ...v, components: [...new Set(shipped.flatMap((i) => (i.fields?.components || []).map((c) => c.name)))] };
  }));
  const oldest = recent[recent.length - 1].releaseDate;
  const ids = recent.map((v) => versionIdJql(v.id)).join(', ');
  let bugs = [];
  try {
    const raw = await search(
      `project = ${jqlString(projectKey)} AND issuetype = Bug AND (affectedVersion in (${ids}) OR created >= ${jqlString(oldest)}) ORDER BY created ASC`,
      ['summary', 'components', 'created', 'versions', 'fixVersions'],
      { limit: 300 },
    );
    bugs = raw.map((b) => ({
      key: b.key,
      summary: b.fields?.summary || '',
      components: (b.fields?.components || []).map((c) => c.name),
      created: b.fields?.created,
      affects: (b.fields?.versions || []).map((x) => String(x.id)),
      plannedIn: (b.fields?.fixVersions || []).filter((x) => !x.released).map((x) => x.name),
    }));
  } catch {
    bugs = []; // the project has no Bug issue type
  }
  return attributeBugs(withComponents, bugs);
}

async function projectContext(projectKey) {
  const key = checkProjectKey(projectKey);
  const [versions, doneStatusIds] = await Promise.all([getVersions(key), getDoneStatusIds()]);
  const { upcoming, past } = splitVersions(versions);
  return { key, versions, upcoming, past, doneStatusIds };
}

async function decorate(assessment) {
  const id = assessment.release.id;
  const [decision, log, trend] = await Promise.all([kvs.get(decisionKey(id)), kvs.get(logKey(id)), kvs.get(trendKey(id))]);
  const today = new Date().toISOString().slice(0, 10);
  const nextTrend = addSnapshot(trend || [], { date: today, score: assessment.score });
  if (JSON.stringify(nextTrend) !== JSON.stringify(trend || [])) await kvs.set(trendKey(id), nextTrend);
  return { ...withDecision(assessment, decision || null), log: log || [], trend: nextTrend };
}

/** Every upcoming release in a project with its verdict. */
export async function listReleases(projectKey) {
  const ctx = await projectContext(projectKey);
  const history = await loadHistory(ctx.key, ctx.past);
  const releases = await Promise.all(ctx.upcoming.slice(0, MAX_UPCOMING).map(async (v) => {
    const [issues, dev] = await Promise.all([issuesIn(v.id, ctx.doneStatusIds), devInfo(v.id)]);
    return decorate(assessRelease({ release: v, issues, history, dev }));
  }));
  return {
    projectKey: ctx.key,
    releases,
    more: Math.max(0, ctx.upcoming.length - MAX_UPCOMING),
    history: history.map((h) => ({ name: h.name, releaseDate: h.releaseDate, bugs: h.bugs.length, components: h.components })),
  };
}

/** One release in detail. `ref` is a version id or name. */
export async function getRelease(projectKey, ref) {
  const ctx = await projectContext(projectKey);
  const v = findVersion(ctx.versions, ref);
  if (!v) throw new Error(`There is no release called "${ref}" in ${ctx.key}.`);
  const pastBefore = ctx.past.filter((p) => String(p.id) !== String(v.id));
  const [issues, history, dev] = await Promise.all([issuesIn(v.id, ctx.doneStatusIds), loadHistory(ctx.key, pastBefore), devInfo(v.id)]);
  const assessment = await decorate(assessRelease({ release: v, issues, history, dev }));
  return { projectKey: ctx.key, ...assessment, issues: issues.map((i) => ({ key: i.key, summary: i.summary, statusName: i.statusName, done: i.done, priority: i.priority, assigneeName: i.assigneeName, components: i.components })) };
}

export async function componentHistory(projectKey, component) {
  const ctx = await projectContext(projectKey);
  const history = await loadHistory(ctx.key, ctx.past);
  const name = String(component || '').trim();
  if (!name) throw new Error('Name a component, for example Payments.');
  const known = [...new Set(history.flatMap((h) => [...h.components, ...h.bugs.flatMap((b) => b.components)]))];
  const match = known.find((c) => c.toLowerCase() === name.toLowerCase()) || name;
  return { projectKey: ctx.key, windowDays: DEFAULTS.regressionWindowDays, ...componentMemory(history, match), knownComponents: known.sort() };
}

/** Record "accept the risk" or "hold" for a release, with the reason. */
export async function decide(projectKey, ref, { kind, reason }, accountId) {
  const key = checkProjectKey(projectKey);
  if (!(await canEditIn(key))) throw new Error(`Only people who can edit issues in ${key} can record a release decision.`);
  const current = await getRelease(key, ref);
  const me = await getMyself().catch(() => null);
  const decision = makeDecision({ kind, reason, by: accountId, byName: me?.displayName, assessment: current });
  const id = current.release.id;
  const log = [{ action: kind, ...decision }, ...(current.log || [])].slice(0, 50);
  await Promise.all([kvs.set(decisionKey(id), decision), kvs.set(logKey(id), log)]);
  return getRelease(key, id);
}

/** Withdraw the current decision; the log keeps a record of it. */
export async function withdraw(projectKey, ref, accountId) {
  const key = checkProjectKey(projectKey);
  if (!(await canEditIn(key))) throw new Error(`Only people who can edit issues in ${key} can change a release decision.`);
  const current = await getRelease(key, ref);
  const id = current.release.id;
  if (!current.decision) return current;
  const me = await getMyself().catch(() => null);
  const entry = { action: 'withdraw', by: accountId, byName: me?.displayName || null, at: new Date().toISOString(), score: current.score, verdict: current.verdict, reason: `Withdrew the earlier "${current.decision.kind}" decision.` };
  await Promise.all([kvs.delete(decisionKey(id)), kvs.set(logKey(id), [entry, ...(current.log || [])].slice(0, 50))]);
  return getRelease(key, id);
}

export async function projectName(projectKey) {
  const p = await getProject(checkProjectKey(projectKey));
  return p?.name || projectKey;
}
