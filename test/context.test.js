import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessRelease, projectBugRate, isHot, openWorkByTeam, DAY, VERDICT } from '../src/engine/readiness.js';
import { areasOf, bugTypeNames, normalizeIssue } from '../src/engine/normalize.js';
import { sampleReleases } from '../src/engine/sample.js';
import { SCORING_RULES } from '../src/engine/rules.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const release = { id: '100', name: 'v2.4', releaseDate: '2026-12-26', released: false };
const issue = (key, over = {}) => ({
  key, summary: key, statusName: 'Done', done: true, priority: 'Medium', assigneeId: 'a1', assigneeName: 'Ana',
  components: ['Payments'], addedAt: NOW - 20 * DAY, reopenCount: 0, blockedBy: [], ...over,
});
const byId = (r, id) => r.signals.find((s) => s.id === id);

// ------------------------------------------------------------ release memory compares with the project

const bug = (key, c, assigneeId = null) => ({ key, summary: key, components: [c], assigneeId });

test('a busy project: a component with as many bugs as everyone else does not raise a warning', () => {
  const history = [
    { name: 'v3', components: ['Payments', 'Search'], bugs: [bug('B1', 'Payments'), bug('B2', 'Payments'), bug('B3', 'Search'), bug('B4', 'Search')] },
    { name: 'v2', components: ['Payments', 'Search'], bugs: [bug('B5', 'Payments'), bug('B6', 'Payments'), bug('B7', 'Search'), bug('B8', 'Search')] },
  ];
  assert.equal(projectBugRate(history), 2);
  const r = assessRelease({ release, issues: [issue('A-1')], history, now: NOW });
  assert.equal(byId(r, 'memory').severity, 'ok');
});

test('a component that breaks clearly more than the rest is flagged, with the comparison in words', () => {
  const history = [
    { name: 'v3', components: ['Payments', 'Search', 'Web'], bugs: [bug('B1', 'Payments'), bug('B2', 'Payments')] },
    { name: 'v2', components: ['Payments', 'Search', 'Web'], bugs: [bug('B3', 'Payments'), bug('B4', 'Payments'), bug('B5', 'Search')] },
  ];
  const s = byId(assessRelease({ release, issues: [issue('A-1')], history, now: NOW }), 'memory');
  assert.equal(s.severity, 'risk');
  assert.match(s.detail, /2 bugs per release, against 0.8 for this project/);
});

test('one bug every other release is normal and never flagged', () => {
  assert.equal(isHot({ releases: [{}, {}, {}, {}], bugCount: 2 }, 0, 1), false);
  assert.equal(isHot({ releases: [{}, {}], bugCount: 2 }, 0, 1), true);
});

// ------------------------------------------------------------ projects without components or a Bug type

test('labels stand in for components when a team does not use components', () => {
  assert.deepEqual(areasOf({ components: [], labels: ['payments'] }), ['payments']);
  assert.deepEqual(areasOf({ components: [{ name: 'Web' }], labels: ['payments'] }), ['Web']);
  const n = normalizeIssue({ key: 'A-1', fields: { labels: ['checkout'], status: {} } });
  assert.deepEqual(n.components, ['checkout']);
});

test('bug-like issue types are found by name', () => {
  assert.deepEqual(bugTypeNames([{ name: 'Story' }, { name: 'Bug' }, { name: 'Defect' }, { name: 'Debugging task' }]), ['Bug', 'Defect']);
  assert.deepEqual(bugTypeNames([{ name: 'Task' }]), []);
});

// ------------------------------------------------------------ teams from Teamwork Graph

test('open work is grouped by Atlassian team, and findings name the team to talk to', () => {
  const teams = new Map([['a1', ['Payments squad']], ['a2', ['Checkout squad', 'Payments squad']]]);
  const issues = [
    issue('A-1', { done: false, priority: 'Highest', statusName: 'In Progress' }),
    issue('A-2', { done: false, assigneeId: 'a2' }),
    issue('A-3', { done: false, assigneeId: null }),
  ];
  assert.deepEqual(openWorkByTeam(issues, teams), [{ team: 'Payments squad', open: 2 }, { team: 'Checkout squad', open: 1 }]);
  const r = assessRelease({ release, issues, teams, now: NOW });
  assert.deepEqual(byId(r, 'blockers').owners, ['Payments squad']);
  assert.deepEqual(r.teams[0], { team: 'Payments squad', open: 2 });
});

test('release memory names the teams that handled the bugs after past releases', () => {
  const teams = new Map([['fixer', ['Payments squad']]]);
  const history = [
    { name: 'v3', components: ['Payments'], bugs: [bug('B1', 'Payments', 'fixer'), bug('B2', 'Payments', 'fixer')] },
  ];
  const r = assessRelease({ release, issues: [issue('A-1')], history, teams, now: NOW });
  assert.deepEqual(byId(r, 'memory').owners, ['Payments squad']);
  assert.deepEqual(r.memory[0].teams, ['Payments squad']);
});

test('without Teamwork Graph the check works the same and names no teams', () => {
  const r = assessRelease({ release, issues: [issue('A-1', { done: false, priority: 'Highest' })], teams: null, now: NOW });
  assert.equal(r.teams, null);
  assert.equal(byId(r, 'blockers').owners, undefined);
  assert.equal(r.verdict, VERDICT.HOLD);
});

// ------------------------------------------------------------ sample data and scoring rules

test('the sample shows a full check: a Hold with every kind of finding, and a Go', () => {
  const [hold, go] = sampleReleases(NOW);
  assert.equal(hold.verdict, VERDICT.HOLD);
  assert.ok(['blockers', 'blocked', 'reopened', 'ownership', 'memory'].every((id) => byId(hold, id).severity !== 'ok'));
  assert.equal(go.verdict, VERDICT.GO);
  assert.ok(hold.teams.length > 0);
});

test('every check has a written scoring rule', () => {
  const ids = assessRelease({ release, issues: [issue('A-1')], now: NOW }).signals.length;
  assert.equal(SCORING_RULES.length, ids);
});
