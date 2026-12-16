// A small sample project, used only when a Jira project has no upcoming releases yet, so a new
// user can see what a full release check looks like. It runs through the same engine as real
// data, and the page labels it as a sample everywhere. Nothing here is stored or written to Jira.
import { assessRelease, DAY } from './readiness.js';

const day = (now, n) => new Date(now + n * DAY).toISOString().slice(0, 10);

function issue(key, summary, over = {}) {
  return {
    key, summary, type: 'Story', statusName: 'Done', done: true, priority: 'Medium',
    assigneeId: 'sample-ana', assigneeName: 'Ana (sample)', components: ['Payments'],
    created: null, addedAt: null, reopenCount: 0, blockedBy: [], ...over,
  };
}

/** The sample releases, scored now. */
export function sampleReleases(now = Date.now()) {
  const ago = (n) => now - n * DAY;
  const teams = new Map([
    ['sample-ana', ['Payments squad (sample)']],
    ['sample-ben', ['Checkout squad (sample)']],
  ]);
  const history = [
    { id: 's23', name: 'v2.3', releaseDate: day(now, -10), components: ['Payments', 'Search'], bugs: [
      { key: 'DEMO-31', summary: 'Refund fails for partial orders', components: ['Payments'], assigneeId: 'sample-ana' },
      { key: 'DEMO-32', summary: 'Card declined message missing', components: ['Payments'], assigneeId: 'sample-ana' },
      { key: 'DEMO-33', summary: 'Search ignores accents', components: ['Search'], assigneeId: 'sample-ben' },
    ] },
    { id: 's22', name: 'v2.2', releaseDate: day(now, -40), components: ['Payments', 'Checkout'], bugs: [
      { key: 'DEMO-21', summary: 'Payment timeout on slow networks', components: ['Payments'], assigneeId: 'sample-ana' },
      { key: 'DEMO-22', summary: 'Duplicate charge on retry', components: ['Payments'], assigneeId: 'sample-ana' },
    ] },
    { id: 's21', name: 'v2.1', releaseDate: day(now, -70), components: ['Checkout', 'Search'], bugs: [] },
  ];
  const v24 = { id: 'sample-24', name: 'v2.4 (sample)', releaseDate: day(now, 6), released: false };
  const v24Issues = [
    issue('DEMO-40', 'Retry payment after timeout', { done: false, statusName: 'In Progress', priority: 'Highest', addedAt: ago(20) }),
    issue('DEMO-41', 'Saved cards for returning buyers', { done: false, statusName: 'In Progress', addedAt: ago(20), blockedBy: [{ key: 'DEMO-39', summary: 'Card vault API', statusName: 'To Do', done: false }] }),
    issue('DEMO-42', 'Refund status page', { done: false, statusName: 'In Review', addedAt: ago(20), reopenCount: 1 }),
    issue('DEMO-43', 'Receipt email layout', { done: false, statusName: 'To Do', assigneeId: null, assigneeName: null, components: ['Checkout'], addedAt: ago(18) }),
    issue('DEMO-44', 'Currency rounding rules', { addedAt: ago(25) }),
    issue('DEMO-45', 'Checkout button states', { assigneeId: 'sample-ben', assigneeName: 'Ben (sample)', components: ['Checkout'], addedAt: ago(25) }),
  ];
  const v25 = { id: 'sample-25', name: 'v2.5 (sample)', releaseDate: day(now, 30), released: false };
  const v25Issues = [
    issue('DEMO-50', 'Search filters on mobile', { done: false, statusName: 'In Progress', assigneeId: 'sample-ben', assigneeName: 'Ben (sample)', components: ['Search'], addedAt: ago(5) }),
    issue('DEMO-51', 'Order history export', { assigneeId: 'sample-ben', assigneeName: 'Ben (sample)', components: ['Checkout'], addedAt: ago(8) }),
  ];
  const dev = { linked: [], openPullRequests: [], failingBuilds: [] };
  return [
    { ...assessRelease({ release: v24, issues: v24Issues, history, dev, teams, now }), issues: v24Issues },
    { ...assessRelease({ release: v25, issues: v25Issues, history, dev, teams, now }), issues: v25Issues },
  ];
}
