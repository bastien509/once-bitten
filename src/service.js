// Gathers Jira data for a project, runs the engine, and keeps decisions and score trends in Forge storage.
// Reads are batched: one search for all upcoming work, one for development data, one for past
// releases and one for the bugs after them, whatever the number of releases.
import { kvs } from '@forge/kvs';
import { assessRelease, withDecision, makeDecision, addSnapshot, componentMemory, attributeBugs, DEFAULTS } from './engine/readiness.js';
import { normalizeIssue, splitVersions, findVersion, checkProjectKey, areasOf, bugTypeNames } from './engine/normalize.js';
import { getVersions, getDoneStatusIds, search, searchPaged, jqlString, getMyself, canEditIn, getProject } from './jira.js';
import { teamsOf } from './graph.js';

const ISSUE_FIELDS = ['summary', 'issuetype', 'status', 'priority', 'assignee', 'components', 'labels', 'created', 'issuelinks', 'fixVersions'];
const MAX_UPCOMING = 6;
const MAX_BUGS = 500;

const decisionKey = (versionId) => `decision:${versionId}`;
const logKey = (versionId) => `log:${versionId}`;
const trendKey = (versionId) => `trend:${versionId}`;
const PROJECTS_KEY = 'projects';

function versionIdJql(id) {
  const s = String(id);
  if (!/^\d+$/.test(s)) throw new Error('That is not a Jira release id.');
  return s; // a bare number is read as the version id, never as a name
}

const idList = (versions) => versions.map((v) => versionIdJql(v.id)).join(', ');
const inVersion = (raw, id) => (raw.fields?.fixVersions || []).some((x) => String(x.id) === String(id));

/** The work in each of the given releases, from one search. */
async function issuesByVersion(versions, doneStatusIds) {
  const out = new Map(versions.map((v) => [String(v.id), []]));
  if (!versions.length) return out;
  const raw = await search(`fixVersion in (${idList(versions)}) ORDER BY key ASC`, ISSUE_FIELDS, { expand: 'changelog', limit: 600 });
  for (const v of versions) {
    out.set(String(v.id), raw.filter((r) => inVersion(r, v.id)).map((r) => normalizeIssue(r, { versionId: v.id, doneStatusIds })));
  }
  return out;
}

/**
 * Pull requests and builds behind each release, from Jira's development information
 * (Bitbucket, GitHub, GitLab and CI tools connected to Jira). Uses documented JQL fields,
 * so it needs no extra scope. A release maps to null when Jira cannot answer these queries.
 */
async function devByVersion(versions) {
  const out = new Map(versions.map((v) => [String(v.id), null]));
  if (!versions.length) return out;
  const base = `fixVersion in (${idList(versions)})`;
  const find = (jql) => search(`${base} AND ${jql}`, ['fixVersions'], { limit: 300 });
  try {
    const linked = await find('(development[commits].all > 0 OR development[pullrequests].all > 0 OR development[builds].failing > 0)');
    const [open, failing] = linked.length
      ? await Promise.all([find('development[pullrequests].open > 0'), find('development[builds].failing > 0')])
      : [[], []];
    for (const v of versions) {
      const keys = (list) => list.filter((r) => inVersion(r, v.id)).map((r) => r.key);
      out.set(String(v.id), { linked: keys(linked), openPullRequests: keys(open), failingBuilds: keys(failing) });
    }
  } catch {
    // development fields are not available on this site: every release keeps null
  }
  return out;
}

/** What happened after each recent past release: which components shipped, and which bugs followed it. */
async function loadHistory(projectKey, past, issueTypes) {
  const recent = past.slice(0, DEFAULTS.historyReleases);
  if (!recent.length) return { history: [], truncated: false };
  const shipped = await search(`fixVersion in (${idList(recent)})`, ['components', 'labels', 'fixVersions'], { limit: 600 });
  const withComponents = recent.map((v) => ({
    ...v,
    components: [...new Set(shipped.filter((r) => inVersion(r, v.id)).flatMap((r) => areasOf(r.fields)))],
  }));
  const types = bugTypeNames(issueTypes);
  if (!types.length) return { history: attributeBugs(withComponents, []), truncated: false };
  const oldest = recent[recent.length - 1].releaseDate;
  let bugs = [];
  let truncated = false;
  try {
    const page = await searchPaged(
      `project = ${jqlString(projectKey)} AND issuetype in (${types.map(jqlString).join(', ')}) AND (affectedVersion in (${idList(recent)}) OR created >= ${jqlString(oldest)}) ORDER BY created ASC`,
      ['summary', 'components', 'labels', 'created', 'versions', 'fixVersions', 'assignee'],
      { limit: MAX_BUGS },
    );
    truncated = page.truncated;
    bugs = page.issues.map((b) => ({
      key: b.key,
      summary: b.fields?.summary || '',
      components: areasOf(b.fields),
      created: b.fields?.created,
      affects: (b.fields?.versions || []).map((x) => String(x.id)),
      plannedIn: (b.fields?.fixVersions || []).filter((x) => !x.released).map((x) => x.name),
      assigneeId: b.fields?.assignee?.accountId || null,
    }));
  } catch {
    bugs = [];
  }
  return { history: attributeBugs(withComponents, bugs), truncated };
}

async function projectContext(projectKey) {
  const key = checkProjectKey(projectKey);
  const [project, versions, doneStatusIds] = await Promise.all([getProject(key), getVersions(key), getDoneStatusIds()]);
  const { upcoming, past } = splitVersions(versions);
  return { key, name: project?.name || key, issueTypes: project?.issueTypes || [], versions, upcoming, past, doneStatusIds };
}

/** Teams (from Teamwork Graph) of everyone holding open work, or who handled a past bug. */
async function loadTeams(issueLists, history) {
  const ids = [
    ...issueLists.flat().filter((i) => !i.done).map((i) => i.assigneeId),
    ...history.flatMap((h) => h.bugs.map((b) => b.assigneeId)),
  ];
  return teamsOf(ids);
}

async function decorate(assessment) {
  const id = assessment.release.id;
  const [decision, log, trend] = await Promise.all([kvs.get(decisionKey(id)), kvs.get(logKey(id)), kvs.get(trendKey(id))]);
  const today = new Date().toISOString().slice(0, 10);
  const nextTrend = addSnapshot(trend || [], { date: today, score: assessment.score });
  if (JSON.stringify(nextTrend) !== JSON.stringify(trend || [])) await kvs.set(trendKey(id), nextTrend);
  return { ...withDecision(assessment, decision || null), log: log || [], trend: nextTrend };
}

/** Remember which projects use Once Bitten, so the daily snapshot knows what to score. */
async function rememberProject(key) {
  const list = (await kvs.get(PROJECTS_KEY)) || [];
  if (!list.includes(key)) await kvs.set(PROJECTS_KEY, [...list, key].slice(-50));
}

/** Every upcoming release in a project with its verdict. */
export async function listReleases(projectKey) {
  const ctx = await projectContext(projectKey);
  const shown = ctx.upcoming.slice(0, MAX_UPCOMING);
  const [{ history, truncated }, issues, dev] = await Promise.all([
    loadHistory(ctx.key, ctx.past, ctx.issueTypes),
    issuesByVersion(shown, ctx.doneStatusIds),
    devByVersion(shown),
  ]);
  const teams = await loadTeams([...issues.values()], history);
  const releases = await Promise.all(shown.map((v) => decorate(assessRelease({
    release: v, issues: issues.get(String(v.id)), history, dev: dev.get(String(v.id)), teams,
  }))));
  await rememberProject(ctx.key).catch(() => {});
  return {
    projectKey: ctx.key,
    releases,
    more: Math.max(0, ctx.upcoming.length - MAX_UPCOMING),
    teamsAvailable: !!teams,
    historyTruncated: truncated,
    history: history.map((h) => ({ name: h.name, releaseDate: h.releaseDate, bugs: h.bugs.length, components: h.components })),
  };
}

/** One release in detail. `ref` is a version id or name. */
export async function getRelease(projectKey, ref) {
  const ctx = await projectContext(projectKey);
  const v = findVersion(ctx.versions, ref);
  if (!v) throw new Error(`There is no release called "${ref}" in ${ctx.key}.`);
  const pastBefore = ctx.past.filter((p) => String(p.id) !== String(v.id));
  const [byVersion, { history, truncated }, dev] = await Promise.all([
    issuesByVersion([v], ctx.doneStatusIds),
    loadHistory(ctx.key, pastBefore, ctx.issueTypes),
    devByVersion([v]),
  ]);
  const issues = byVersion.get(String(v.id));
  const teams = await loadTeams([issues], history);
  const assessment = await decorate(assessRelease({ release: v, issues, history, dev: dev.get(String(v.id)), teams }));
  return {
    projectKey: ctx.key,
    ...assessment,
    teamsAvailable: !!teams,
    historyTruncated: truncated,
    issues: issues.map((i) => ({ key: i.key, summary: i.summary, statusName: i.statusName, done: i.done, priority: i.priority, assigneeName: i.assigneeName, components: i.components })),
  };
}

/** Daily: score every upcoming release of the projects that use Once Bitten, so the trend has no gaps. Runs as the app. */
export async function snapshotAll() {
  const keys = (await kvs.get(PROJECTS_KEY)) || [];
  let done = 0;
  for (const key of keys) {
    try {
      await listReleases(key);
      done += 1;
    } catch (e) {
      console.warn('snapshot skipped', key, e?.message);
    }
  }
  return { projects: keys.length, scored: done };
}

export async function componentHistory(projectKey, component) {
  const ctx = await projectContext(projectKey);
  const { history } = await loadHistory(ctx.key, ctx.past, ctx.issueTypes);
  const name = String(component || '').trim();
  if (!name) throw new Error('Name a component, for example Payments.');
  const known = [...new Set(history.flatMap((h) => [...h.components, ...h.bugs.flatMap((b) => b.components)]))];
  const match = known.find((c) => c.toLowerCase() === name.toLowerCase()) || name;
  const memory = componentMemory(history, match);
  const teams = await teamsOf(memory.releases.flatMap((r) => r.bugs.map((b) => b.assigneeId)));
  const handledBy = teams ? [...new Set(memory.releases.flatMap((r) => r.bugs.flatMap((b) => teams.get(b.assigneeId) || [])))].sort() : null;
  const strip = (m) => ({ ...m, releases: m.releases.map((r) => ({ ...r, bugs: r.bugs.map(({ assigneeId, ...b }) => b) })) });
  return { projectKey: ctx.key, windowDays: DEFAULTS.regressionWindowDays, ...strip(memory), ...(handledBy ? { handledByTeams: handledBy } : {}), knownComponents: known.sort() };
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
