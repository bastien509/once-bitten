// Turns raw Jira REST shapes into the plain objects the readiness engine reads.
// Pure functions: tested with recorded Jira payloads.

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,49}$/;

export function checkProjectKey(key) {
  const k = String(key || '').trim().toUpperCase();
  if (!PROJECT_KEY.test(k)) throw new Error(`"${key}" is not a valid Jira project key.`);
  return k;
}

const isDone = (status) => status?.statusCategory?.key === 'done';

/**
 * The parts of the product an issue touches: its components, or its labels when the team does not
 * use components. Release memory groups past bugs by these.
 */
export function areasOf(fields) {
  const comps = (fields?.components || []).map((c) => c.name).filter(Boolean);
  return comps.length ? comps : (fields?.labels || []).filter(Boolean);
}

/** Issue types that count as bugs for release memory: Bug, Defect and the like. */
export function bugTypeNames(issueTypes) {
  return [...new Set((issueTypes || []).map((t) => t.name).filter((n) => /\b(bug|defect)s?\b/i.test(n || '')))];
}

/** True when a link means "this issue is blocked by the other one". */
function isBlockedByLink(link) {
  if (!link?.inwardIssue) return false;
  const t = link.type || {};
  return t.name === 'Blocks' || /blocked by/i.test(t.inward || '');
}

/**
 * raw: an issue from /rest/api/3/search/jql with expand=changelog
 * versionId: the release being checked (for when the issue joined it)
 * doneStatusIds: Set of status ids in the Done category (to count reopenings)
 */
export function normalizeIssue(raw, { versionId = null, doneStatusIds = new Set() } = {}) {
  const f = raw.fields || {};
  const histories = [...(raw.changelog?.histories || [])].sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
  let addedAt = null;
  let reopenCount = 0;
  for (const h of histories) {
    for (const it of h.items || []) {
      if (versionId && (it.fieldId === 'fixVersions' || it.field === 'Fix Version') && String(it.to) === String(versionId)) {
        addedAt = Date.parse(h.created);
      }
      if (it.field === 'status' && doneStatusIds.has(String(it.from)) && !doneStatusIds.has(String(it.to))) reopenCount += 1;
    }
  }
  const created = Date.parse(f.created);
  if (addedAt === null && versionId && Number.isFinite(created)) addedAt = created; // created straight into the release
  return {
    key: raw.key,
    summary: f.summary || '',
    type: f.issuetype?.name || '',
    statusName: f.status?.name || '',
    done: isDone(f.status),
    priority: f.priority?.name || '',
    assigneeId: f.assignee?.accountId || null,
    assigneeName: f.assignee?.displayName || null,
    components: areasOf(f),
    created: Number.isFinite(created) ? created : null,
    addedAt,
    reopenCount,
    blockedBy: (f.issuelinks || []).filter(isBlockedByLink).map((l) => ({
      key: l.inwardIssue.key,
      summary: l.inwardIssue.fields?.summary || '',
      statusName: l.inwardIssue.fields?.status?.name || '',
      done: isDone(l.inwardIssue.fields?.status),
    })),
  };
}

/** Versions from /rest/api/3/project/{key}/versions. */
export function splitVersions(versions, now = Date.now()) {
  const list = (versions || []).filter((v) => !v.archived);
  const upcoming = list
    .filter((v) => !v.released)
    .sort((a, b) => (a.releaseDate || '9999') .localeCompare(b.releaseDate || '9999') || String(a.name).localeCompare(String(b.name)));
  const past = list
    .filter((v) => v.released && v.releaseDate && Date.parse(v.releaseDate) <= now)
    .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  return { upcoming, past };
}

export function addDays(isoDate, days) {
  const t = Date.parse(`${isoDate}T00:00:00Z`) + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Pick a release by id or by name (case-insensitive), as people and agents say it. */
export function findVersion(versions, ref) {
  const r = String(ref || '').trim();
  if (!r) return null;
  return (versions || []).find((v) => String(v.id) === r) || (versions || []).find((v) => String(v.name).toLowerCase() === r.toLowerCase()) || null;
}
