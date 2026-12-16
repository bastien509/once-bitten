// Teamwork Graph reads, made as the signed-in user so results follow their permissions.
// Once Bitten uses it to name the Atlassian teams behind the work: who holds the open items in a
// release, and who handled the bugs that followed past releases.
import { asUser } from '@forge/api';
import { isAppScope } from './jira.js';

const MAX_PEOPLE = 25;

async function teamsOfUser(accountId) {
  const res = await asUser().requestTeamworkGraph(
    `query oncebitten_userTeams($userId: ID!) { atlassianUserInTeams(userId: $userId, first: 25) {
      edges { node { __typename ... on AtlassianTeam { id displayName } } } } }`,
    { userId: `ari:cloud:identity::user/${accountId}` },
    'oncebitten_userTeams',
  );
  const body = await res.json().catch(() => null);
  // Teamwork Graph can answer HTTP 200 with errors, so both are checked.
  if (!res.ok || !body || body.errors?.length) {
    throw new Error(body?.errors?.[0]?.message?.slice(0, 200) || `HTTP ${res.status}`);
  }
  return (body.data?.atlassianUserInTeams?.edges || [])
    .map((e) => e.node)
    .filter((n) => n?.__typename === 'AtlassianTeam' && n.displayName)
    .map((n) => n.displayName);
}

/**
 * accountId -> [team name] for the given people, from Teamwork Graph.
 * Returns null when Teamwork Graph cannot be read (the page then simply leaves teams out).
 */
export async function teamsOf(accountIds) {
  if (isAppScope()) return null; // Teamwork Graph is read as a user only
  const ids = [...new Set((accountIds || []).filter(Boolean))].slice(0, MAX_PEOPLE);
  if (!ids.length) return new Map();
  try {
    const lists = await Promise.all(ids.map(teamsOfUser));
    return new Map(ids.map((id, n) => [id, lists[n]]));
  } catch (e) {
    console.warn('Teamwork Graph teams not available:', e?.message);
    return null;
  }
}
