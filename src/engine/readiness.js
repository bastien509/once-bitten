// Once Bitten readiness engine. Pure functions only: no Forge or network calls,
// so every rule can be unit tested with plain data.

export const DAY = 24 * 60 * 60 * 1000;

export const DEFAULTS = Object.freeze({
  lateScopeDays: 3, // work added this close to the release date counts as late scope
  regressionWindowDays: 14, // bugs filed this long after a past release count against it
  historyReleases: 4, // how many past releases to learn from
  crunchDays: 3, // "close to the release date"
  concentrationShare: 0.5, // one person holding more than this share of open work
  minOpenForConcentration: 4,
});

const STOP_PRIORITIES = new Set(['highest', 'blocker', 'critical']);

export const VERDICT = Object.freeze({ GO: 'GO', CAUTION: 'CAUTION', HOLD: 'HOLD' });

/** End of the release day (UTC) in ms, or null when no date is set. */
export function releaseDeadline(releaseDate) {
  if (!releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) return null;
  const t = Date.parse(`${releaseDate}T23:59:59.999Z`);
  return Number.isFinite(t) ? t : null;
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function capped(perItem, count, cap) {
  return Math.min(cap, perItem * count);
}

function signal(id, title, severity, points, detail, evidence = [], action = null) {
  return { id, title, severity, points, detail, evidence, action };
}

// ------------------------------------------------------------------ checks

function checkBlockers(issues) {
  const open = issues.filter((i) => !i.done && STOP_PRIORITIES.has(String(i.priority || '').toLowerCase()));
  if (!open.length) return signal('blockers', 'No open top-priority work', 'ok', 0, 'Every highest-priority item in this release is done.');
  return signal(
    'blockers',
    `${plural(open.length, 'top-priority item')} still open`,
    'stop',
    capped(20, open.length, 40),
    `${open.map((i) => `${i.key} (${i.priority}, ${i.statusName})`).join(', ')} ${open.length === 1 ? 'is' : 'are'} not done.`,
    open.map((i) => i.key),
    'Finish these items or move them to the next release before you ship.',
  );
}

function checkBlockedBy(issues) {
  const rows = [];
  for (const i of issues) {
    if (i.done) continue;
    for (const b of i.blockedBy || []) if (!b.done) rows.push({ issue: i.key, by: b });
  }
  if (!rows.length) return signal('blocked', 'Nothing is waiting on other work', 'ok', 0, 'No open item in this release is blocked by unfinished work.');
  const keys = [...new Set(rows.map((r) => r.issue))];
  return signal(
    'blocked',
    `${plural(keys.length, 'item')} blocked by unfinished work`,
    'risk',
    capped(8, keys.length, 16),
    rows.map((r) => `${r.issue} is blocked by ${r.by.key}${r.by.statusName ? ` (${r.by.statusName})` : ''}`).join('; ') + '.',
    [...keys, ...new Set(rows.map((r) => r.by.key))],
    'Check with the owners of the blocking work, or take the blocked items out of this release.',
  );
}

function checkUnfinished(issues, release, now, o) {
  const total = issues.length;
  const open = issues.filter((i) => !i.done);
  const deadline = releaseDeadline(release.releaseDate);
  const share = total ? open.length / total : 0;
  if (!total) return signal('progress', 'No work in this release yet', 'risk', 10, 'The release has no issues, so there is nothing to check.', [], 'Add the work you plan to ship to this release.');
  if (!open.length) return signal('progress', 'All work is done', 'ok', 0, `All ${total} items are done.`);
  const openKeys = open.map((i) => i.key);
  if (deadline === null) {
    return signal('progress', `${open.length} of ${total} items still open`, 'info', 0, 'No release date is set, so Once Bitten cannot tell whether the remaining work fits.', openKeys, 'Set a release date so the team can see if the work fits.');
  }
  const daysLeft = Math.floor((deadline - now) / DAY); // whole days left, 0 on release day
  if (daysLeft < 0) {
    return signal('progress', `Release date passed with ${open.length} items open`, 'risk', 15, `The release date was ${release.releaseDate}. ${open.length} of ${total} items are still open.`, openKeys, 'Move the date or cut scope so the plan matches reality.');
  }
  if (daysLeft <= o.crunchDays && share > 0.2) {
    const pts = Math.min(20, Math.round(share * 30));
    return signal('progress', `${Math.round(share * 100)}% of the work is open with ${plural(daysLeft, 'day')} left`, 'risk', pts, `${open.length} of ${total} items are not done and the release is due ${release.releaseDate}.`, openKeys, 'Agree now what gets cut if it is not done in time.');
  }
  return signal('progress', `${open.length} of ${total} items still open, ${plural(daysLeft, 'day')} left`, 'info', 0, 'The remaining work is not yet a risk for the date.', openKeys);
}

function checkLateScope(issues, release, now, o) {
  const deadline = releaseDeadline(release.releaseDate);
  if (deadline === null) return signal('late-scope', 'Late additions not checked', 'info', 0, 'Set a release date so Once Bitten can spot work added at the last minute.');
  const from = deadline - (o.lateScopeDays + 1) * DAY; // the release day plus the N days before it
  const late = issues.filter((i) => Number.isFinite(i.addedAt) && i.addedAt > from);
  if (!late.length) return signal('late-scope', 'No last-minute additions', 'ok', 0, `Nothing was added in the ${o.lateScopeDays} days before the release.`);
  return signal(
    'late-scope',
    `${plural(late.length, 'item')} added in the last ${o.lateScopeDays} days`,
    'risk',
    capped(5, late.length, 15),
    `${late.map((i) => i.key).join(', ')} joined the release late, leaving little time to test.`,
    late.map((i) => i.key),
    'Ask whether each late item really has to ship now.',
  );
}

function checkReopened(issues) {
  const re = issues.filter((i) => (i.reopenCount || 0) > 0);
  if (!re.length) return signal('reopened', 'Nothing has been reopened', 'ok', 0, 'No item went back from done to open.');
  return signal(
    'reopened',
    `${plural(re.length, 'item')} reopened after being done`,
    'risk',
    capped(5, re.length, 15),
    re.map((i) => `${i.key} reopened ${plural(i.reopenCount, 'time')}`).join(', ') + '. Reopened work often hides a fix that did not hold.',
    re.map((i) => i.key),
    'Re-test the reopened items before you ship.',
  );
}

function checkOwnership(issues, o) {
  const open = issues.filter((i) => !i.done);
  const unassigned = open.filter((i) => !i.assigneeId);
  const counts = new Map();
  for (const i of open) if (i.assigneeId) counts.set(i.assigneeId, { name: i.assigneeName, n: (counts.get(i.assigneeId)?.n || 0) + 1 });
  let top = null;
  for (const [id, v] of counts) if (!top || v.n > top.n) top = { id, ...v };
  const parts = [];
  let points = 0;
  const evidence = [];
  if (top && open.length >= o.minOpenForConcentration && top.n / open.length > o.concentrationShare) {
    parts.push(`${top.name || 'One person'} holds ${top.n} of the ${open.length} open items.`);
    points += 8;
    evidence.push(...open.filter((i) => i.assigneeId === top.id).map((i) => i.key));
  }
  if (unassigned.length) {
    parts.push(`${plural(unassigned.length, 'open item')} ${unassigned.length === 1 ? 'has' : 'have'} no owner.`);
    points += capped(3, unassigned.length, 9);
    evidence.push(...unassigned.map((i) => i.key));
  }
  if (!parts.length) return signal('ownership', 'Open work has clear owners', 'ok', 0, 'Every open item has an owner and the load is shared.');
  return signal('ownership', 'Ownership needs attention', 'risk', points, parts.join(' '), evidence, 'Give every open item an owner and spread the load before release day.');
}

/**
 * Code behind the work, from Jira's development information (Bitbucket, GitHub, GitLab and CI tools
 * connected to Jira). dev: { linked: [key], openPullRequests: [key], failingBuilds: [key] }, or null
 * when Jira could not answer. Keys are issues of this release.
 */
function checkCode(issues, dev) {
  if (!dev) return signal('code', 'Code checks not available', 'info', 0, 'Jira did not return development information for this project, so pull requests and builds were not checked.');
  const inRelease = new Map(issues.map((i) => [i.key, i]));
  const linked = (dev.linked || []).filter((k) => inRelease.has(k));
  if (!linked.length) {
    return signal('code', 'No code linked to this release yet', 'info', 0, 'Connect Bitbucket, GitHub or GitLab to Jira and put issue keys in branch names and pull requests. Once Bitten then checks for unmerged pull requests and failing builds.');
  }
  const doneOpenPr = [...new Set(dev.openPullRequests || [])].filter((k) => inRelease.get(k)?.done).sort();
  const failing = [...new Set(dev.failingBuilds || [])].filter((k) => inRelease.has(k)).sort();
  const parts = [];
  let points = 0;
  if (doneOpenPr.length) {
    parts.push(`${doneOpenPr.join(', ')} ${doneOpenPr.length === 1 ? 'is' : 'are'} marked done but still ${doneOpenPr.length === 1 ? 'has an open pull request' : 'have open pull requests'}, so the code may not be in the release.`);
    points += capped(6, doneOpenPr.length, 18);
  }
  if (failing.length) {
    parts.push(`Jira reports failing builds for ${failing.join(', ')}.`);
    points += capped(5, failing.length, 15);
  }
  if (!parts.length) {
    return signal('code', 'Linked code looks ready', 'ok', 0, `${linked.length} of ${issues.length} items have linked code. No done item has an open pull request and no build is failing.`);
  }
  const title = [
    doneOpenPr.length ? `${plural(doneOpenPr.length, 'done item')} with open pull requests` : null,
    failing.length ? `${plural(failing.length, 'item')} with failing builds` : null,
  ].filter(Boolean).join(', ');
  return signal(
    'code',
    title.charAt(0).toUpperCase() + title.slice(1),
    'risk',
    Math.min(25, points),
    parts.join(' '),
    [...new Set([...doneOpenPr, ...failing])],
    'Merge or close the open pull requests and get the builds green, or reopen the items they belong to.',
  );
}

/**
 * What happened after past releases that touched the same components.
 * history: [{ name, releaseDate, components: [..], bugs: [{ key, summary, components, created }] }]
 */
export function componentMemory(history, component) {
  const rows = [];
  for (const h of history || []) {
    if (!(h.components || []).includes(component)) continue;
    const bugs = (h.bugs || []).filter((b) => (b.components || []).includes(component));
    rows.push({ release: h.name, releaseDate: h.releaseDate, bugs: bugs.map((b) => ({ key: b.key, summary: b.summary, ...(b.assigneeId ? { assigneeId: b.assigneeId } : {}), ...(b.plannedIn?.length ? { alreadyPlannedIn: b.plannedIn } : {}) })) });
  }
  const bugCount = rows.reduce((n, r) => n + r.bugs.length, 0);
  return { component, releases: rows, bugCount };
}

/**
 * Give each bug to exactly one past release, so close releases do not count the same bug twice.
 * 1. A bug whose "Affects versions" names a past release belongs to it (the newest one named).
 * 2. Otherwise it belongs to the newest release shipped on or before the day it was filed,
 *    if it was filed within `windowDays` of that release.
 * releases: [{ id, name, releaseDate, components }]  bugs: [{ key, summary, components, created, affects: [versionId] }]
 */
export function attributeBugs(releases, bugs, windowDays = DEFAULTS.regressionWindowDays) {
  const byDate = [...releases].filter((r) => r.releaseDate).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  const out = new Map(byDate.map((r) => [String(r.id), []]));
  for (const b of bugs || []) {
    const named = byDate.find((r) => (b.affects || []).map(String).includes(String(r.id)));
    let target = named;
    if (!target && b.created) {
      const day = new Date(b.created).toISOString().slice(0, 10);
      const live = byDate.find((r) => r.releaseDate <= day);
      const end = live ? new Date(Date.parse(`${live.releaseDate}T00:00:00Z`) + (windowDays + 1) * DAY).toISOString().slice(0, 10) : null;
      if (live && day < end) target = live;
    }
    if (target) out.get(String(target.id)).push({ key: b.key, summary: b.summary, components: b.components || [], created: b.created, plannedIn: b.plannedIn || [], assigneeId: b.assigneeId || null });
  }
  return byDate.map((r) => ({ id: r.id, name: r.name, releaseDate: r.releaseDate, components: r.components || [], bugs: out.get(String(r.id)) }));
}

/**
 * Bugs per past release, across every component those releases touched. Release memory warns about
 * a component only when it breaks clearly more often than the project as a whole, so a busy
 * component that always has a few bugs does not raise an alarm every time.
 */
export function projectBugRate(history) {
  let pairs = 0;
  let bugs = 0;
  for (const h of history || []) {
    for (const c of h.components || []) {
      pairs += 1;
      bugs += (h.bugs || []).filter((b) => (b.components || []).includes(c)).length;
    }
  }
  return pairs ? bugs / pairs : 0;
}

export function isHot(m, baseline, componentCount) {
  if (!m.releases.length || m.bugCount < 2) return false;
  const rate = m.bugCount / m.releases.length;
  if (rate < 1) return false; // fewer than one bug per release is normal
  return componentCount < 2 || rate >= 1.5 * baseline;
}

function checkRegressionMemory(issues, history, o) {
  const components = [...new Set(issues.flatMap((i) => i.components || []))].sort();
  if (!components.length) return { signal: signal('memory', 'No components or labels to compare', 'info', 0, 'Add components or labels to the work in this release so Once Bitten can learn from past releases.'), memory: [] };
  const memory = components.map((c) => componentMemory(history, c));
  if (!(history || []).length) return { signal: signal('memory', 'No past releases to learn from', 'info', 0, 'Once this project has released versions, Once Bitten compares them with this one.'), memory };
  const baseline = projectBugRate(history);
  const known = new Set((history || []).flatMap((h) => h.components || []));
  const hot = memory.filter((m) => isHot(m, baseline, known.size));
  for (const m of memory) {
    m.rate = m.releases.length ? Math.round((m.bugCount / m.releases.length) * 10) / 10 : 0;
    m.hot = hot.includes(m);
  }
  if (!hot.length) return { signal: signal('memory', 'These components shipped cleanly before', 'ok', 0, `Past releases touching ${components.join(', ')} were not followed by more bugs than usual for this project.`), memory };
  const points = Math.min(18, hot.reduce((n, m) => n + (m.bugCount >= 4 ? 10 : 6), 0));
  const detail = hot
    .map((m) => `The last ${plural(m.releases.length, 'release')} touching ${m.component} ${m.releases.length === 1 ? 'was' : 'were'} followed by ${plural(m.bugCount, 'bug')} within ${o.regressionWindowDays} days`)
    .join('. ') + `. That is ${hot.length === 1 ? `${hot[0].rate} bugs per release, against ${Math.round(baseline * 10) / 10}` : `well above the average of ${Math.round(baseline * 10) / 10}`} for this project.`;
  const s = signal('memory', `History warns about ${hot.map((m) => m.component).join(', ')}`, 'risk', points, detail, hot.flatMap((m) => m.releases.flatMap((r) => r.bugs.map((b) => b.key))), `Plan extra testing and a rollback for ${hot.map((m) => m.component).join(', ')}.`);
  s.historyAssignees = [...new Set(hot.flatMap((m) => m.releases.flatMap((r) => r.bugs.map((b) => b.assigneeId)).filter(Boolean)))];
  return { signal: s, memory };
}

// ------------------------------------------------------------------ teams (Teamwork Graph)

function teamsFor(accountIds, teams) {
  const out = new Set();
  for (const id of accountIds) for (const t of teams.get(id) || []) out.add(t);
  return [...out].sort();
}

/** Which Atlassian teams hold the open work in a release, most open items first. */
export function openWorkByTeam(issues, teams) {
  const count = new Map();
  for (const i of issues) {
    if (i.done || !i.assigneeId) continue;
    for (const t of teams.get(i.assigneeId) || []) count.set(t, (count.get(t) || 0) + 1);
  }
  return [...count].map(([team, open]) => ({ team, open })).sort((a, b) => b.open - a.open || a.team.localeCompare(b.team));
}

/** Names the teams to talk to on each finding, and the teams that handled each component's past bugs. */
export function addOwners(signals, issues, memory, teams) {
  const assignee = new Map(issues.map((i) => [i.key, i.assigneeId]));
  for (const s of signals) {
    if (s.severity !== 'stop' && s.severity !== 'risk') continue;
    const ids = s.id === 'memory' ? s.historyAssignees || [] : s.evidence.map((k) => assignee.get(k)).filter(Boolean);
    const owners = teamsFor(ids, teams);
    if (owners.length) s.owners = owners;
  }
  for (const m of memory || []) {
    const owners = teamsFor(m.releases.flatMap((r) => r.bugs.map((b) => b.assigneeId)).filter(Boolean), teams);
    if (owners.length) m.teams = owners;
  }
}

// ------------------------------------------------------------------ verdict

export function verdictFor(score, signals) {
  if (signals.some((s) => s.severity === 'stop')) return VERDICT.HOLD;
  if (score >= 80) return VERDICT.GO;
  if (score >= 60) return VERDICT.CAUTION;
  return VERDICT.HOLD;
}

/** A short, stable fingerprint of what is wrong, so a decision can go stale when the facts change. */
export function fingerprint(signals) {
  const text = signals
    .filter((s) => s.severity === 'stop' || s.severity === 'risk')
    .map((s) => `${s.id}:${[...s.evidence].sort().join(',')}`)
    .sort()
    .join('|');
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * Score one release.
 * release: { id, name, releaseDate, released }
 * issues: normalized issues (see normalize.js)
 * history: past releases with the bugs that followed them
 * dev: development information from Jira (see checkCode), or null
 * teams: Map of accountId -> [team name] from Teamwork Graph, or null when not available
 */
export function assessRelease({ release, issues, history = [], dev = null, teams = null, now = Date.now(), options = {} }) {
  const o = { ...DEFAULTS, ...options };
  // The release's own work is judged by the other checks; do not also count it as history.
  const own = new Set(issues.map((i) => i.key));
  const past = (history || []).map((h) => ({ ...h, bugs: (h.bugs || []).filter((b) => !own.has(b.key)) }));
  const mem = checkRegressionMemory(issues, past, o);
  const signals = [
    checkBlockers(issues),
    checkBlockedBy(issues),
    checkUnfinished(issues, release, now, o),
    checkLateScope(issues, release, now, o),
    checkReopened(issues),
    checkOwnership(issues, o),
    checkCode(issues, dev),
    mem.signal,
  ];
  const lost = signals.reduce((n, s) => n + s.points, 0);
  const score = Math.max(0, 100 - lost);
  const verdict = verdictFor(score, signals);
  const order = { stop: 0, risk: 1, info: 2, ok: 3 };
  signals.sort((a, b) => order[a.severity] - order[b.severity] || b.points - a.points);
  const done = issues.filter((i) => i.done).length;
  if (teams) addOwners(signals, issues, mem.memory, teams);
  return {
    release: { id: release.id, name: release.name, releaseDate: release.releaseDate || null, released: !!release.released },
    score,
    verdict,
    signals,
    memory: mem.memory,
    stats: { total: issues.length, done, open: issues.length - done },
    teams: teams ? openWorkByTeam(issues, teams) : null,
    fingerprint: fingerprint(signals),
    checkedAt: new Date(now).toISOString(),
  };
}

/**
 * Combine an assessment with the team's recorded decision.
 * decision: { kind: 'accept' | 'hold', reason, by, byName, at, fingerprint, score, verdict }
 */
export function withDecision(assessment, decision) {
  if (!decision) return { ...assessment, decision: null, effectiveVerdict: assessment.verdict };
  const stale = decision.fingerprint !== assessment.fingerprint;
  let effective = assessment.verdict;
  if (!stale && decision.kind === 'accept' && assessment.verdict !== VERDICT.GO) effective = 'ACCEPTED';
  if (!stale && decision.kind === 'hold') effective = VERDICT.HOLD;
  return { ...assessment, decision: { ...decision, stale }, effectiveVerdict: effective };
}

/** Validate a decision request from the UI or an agent. Throws a readable Error. */
export function makeDecision({ kind, reason, by, byName, assessment, now = Date.now() }) {
  if (kind !== 'accept' && kind !== 'hold') throw new Error('The decision must be "accept" or "hold".');
  const text = String(reason || '').trim();
  if (text.length < 10) throw new Error('Write a reason of at least 10 characters, so the team knows why.');
  if (text.length > 1000) throw new Error('Keep the reason under 1000 characters.');
  if (kind === 'accept' && assessment.verdict === VERDICT.GO) throw new Error('This release is already a Go. There is no risk to accept.');
  return {
    kind,
    reason: text,
    by: by || 'unknown',
    byName: byName || null,
    at: new Date(now).toISOString(),
    fingerprint: assessment.fingerprint,
    score: assessment.score,
    verdict: assessment.verdict,
  };
}

/** Keep one score per day, newest last, at most `max` days. */
export function addSnapshot(trend, { date, score }, max = 30) {
  const list = (trend || []).filter((t) => t.date !== date);
  list.push({ date, score });
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return list.slice(-max);
}
