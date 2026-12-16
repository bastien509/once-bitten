// Reads from Jira as the signed-in user, so people only ever see what Jira already lets them see.
import { asUser, route } from '@forge/api';

async function json(res, what) {
  if (res.ok) return res.status === 204 ? null : res.json();
  let msg = '';
  try {
    const body = await res.json();
    msg = (body.errorMessages || []).join(' ') || Object.values(body.errors || {}).join(' ');
  } catch { /* not JSON */ }
  if (res.status === 404) throw new Error(`${what} was not found, or you cannot see it.`);
  if (res.status === 401 || res.status === 403) throw new Error(`You do not have permission to read ${what}.`);
  throw new Error(`Jira could not load ${what} (${res.status})${msg ? `: ${msg}` : ''}.`);
}

export async function getProject(projectKey) {
  return json(await asUser().requestJira(route`/rest/api/3/project/${projectKey}`), `project ${projectKey}`);
}

export async function getVersions(projectKey) {
  return json(await asUser().requestJira(route`/rest/api/3/project/${projectKey}/versions`), `the releases of ${projectKey}`);
}

export async function getDoneStatusIds() {
  const list = await json(await asUser().requestJira(route`/rest/api/3/status`), 'the workflow statuses');
  return new Set((list || []).filter((s) => s.statusCategory?.key === 'done').map((s) => String(s.id)));
}

export async function getMyself() {
  return json(await asUser().requestJira(route`/rest/api/3/myself`), 'your profile');
}

export async function canEditIn(projectKey) {
  const r = await json(await asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=EDIT_ISSUES`), 'your permissions');
  return !!r?.permissions?.EDIT_ISSUES?.havePermission;
}

/** Runs a JQL search with the enhanced search API, following pages up to `limit` issues. */
export async function search(jql, fields, { expand, limit = 300 } = {}) {
  const out = [];
  let nextPageToken;
  do {
    const body = { jql, fields, maxResults: Math.min(100, limit - out.length) };
    if (expand) body.expand = expand;
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const res = await asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const page = await json(res, 'the issues');
    out.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && out.length < limit);
  return out;
}

/** Build a quoted JQL string value. Only used with values we validated or got from Jira itself. */
export function jqlString(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}
