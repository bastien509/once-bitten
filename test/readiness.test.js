import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessRelease, withDecision, makeDecision, addSnapshot, componentMemory, attributeBugs, releaseDeadline, DAY, VERDICT } from '../src/engine/readiness.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const release = { id: '100', name: 'v2.4', releaseDate: '2026-12-18', released: false };

function issue(key, over = {}) {
  return {
    key, summary: key, type: 'Story', statusName: 'Done', done: true, priority: 'Medium',
    assigneeId: 'a1', assigneeName: 'Ana', components: ['Web'], created: NOW - 30 * DAY,
    addedAt: NOW - 20 * DAY, reopenCount: 0, blockedBy: [], ...over,
  };
}

const byId = (r, id) => r.signals.find((s) => s.id === id);

test('a clean release is a Go with a perfect score', () => {
  const r = assessRelease({ release, issues: [issue('A-1'), issue('A-2')], now: NOW });
  assert.equal(r.score, 100);
  assert.equal(r.verdict, VERDICT.GO);
  assert.deepEqual(r.stats, { total: 2, done: 2, open: 0 });
});

test('an open highest-priority item forces a Hold whatever the score', () => {
  const r = assessRelease({ release, issues: [issue('A-1', { done: false, priority: 'Highest', statusName: 'In Progress' }), issue('A-2'), issue('A-3'), issue('A-4'), issue('A-5')], now: NOW });
  const s = byId(r, 'blockers');
  assert.equal(s.severity, 'stop');
  assert.deepEqual(s.evidence, ['A-1']);
  assert.equal(r.verdict, VERDICT.HOLD);
  assert.equal(r.signals[0].id, 'blockers', 'stop signals sort first');
});

test('blocker points are capped', () => {
  const issues = Array.from({ length: 5 }, (_, n) => issue(`A-${n}`, { done: false, priority: 'Blocker' }));
  assert.equal(byId(assessRelease({ release, issues, now: NOW }), 'blockers').points, 40);
});

test('blocked-by links count only when both sides are unfinished', () => {
  const issues = [
    issue('A-1', { done: false, blockedBy: [{ key: 'B-9', done: false, statusName: 'To Do' }] }),
    issue('A-2', { done: false, blockedBy: [{ key: 'B-8', done: true }] }),
    issue('A-3', { done: true, blockedBy: [{ key: 'B-7', done: false }] }),
  ];
  const s = byId(assessRelease({ release, issues, now: NOW }), 'blocked');
  assert.equal(s.severity, 'risk');
  assert.deepEqual(s.evidence, ['A-1', 'B-9']);
  assert.match(s.detail, /A-1 is blocked by B-9 \(To Do\)/);
});

test('work added in the days before the release date is late scope', () => {
  const issues = [issue('A-1', { addedAt: Date.parse('2026-12-16T09:00:00Z') }), issue('A-2', { addedAt: Date.parse('2026-12-01T09:00:00Z') })];
  const s = byId(assessRelease({ release, issues, now: NOW }), 'late-scope');
  assert.deepEqual(s.evidence, ['A-1']);
  assert.equal(s.points, 5);
});

test('late scope is not judged against a release far in the future', () => {
  const far = { ...release, releaseDate: '2027-02-01' };
  const s = byId(assessRelease({ release: far, issues: [issue('A-1', { addedAt: NOW - DAY })], now: NOW }), 'late-scope');
  assert.equal(s.severity, 'ok');
});

test('no release date: progress and late scope become information, not penalties', () => {
  const r = assessRelease({ release: { ...release, releaseDate: null }, issues: [issue('A-1', { done: false })], now: NOW });
  assert.equal(byId(r, 'progress').severity, 'info');
  assert.equal(byId(r, 'late-scope').severity, 'info');
});

test('open work close to the date is a risk, and a missed date costs more', () => {
  const issues = [issue('A-1', { done: false }), issue('A-2', { done: false }), issue('A-3')];
  const soon = byId(assessRelease({ release, issues, now: NOW }), 'progress');
  assert.equal(soon.severity, 'risk');
  assert.equal(soon.points, 20);
  const missed = byId(assessRelease({ release: { ...release, releaseDate: '2026-12-10' }, issues, now: NOW }), 'progress');
  assert.match(missed.title, /Release date passed/);
  assert.equal(missed.points, 15);
});

test('an empty release is flagged', () => {
  const r = assessRelease({ release, issues: [], now: NOW });
  assert.equal(byId(r, 'progress').severity, 'risk');
});

test('reopened items are counted', () => {
  const s = byId(assessRelease({ release, issues: [issue('A-1', { reopenCount: 2 })], now: NOW }), 'reopened');
  assert.match(s.detail, /A-1 reopened 2 times/);
});

test('one person holding most open work, and unowned work, are flagged', () => {
  const issues = [
    ...['A-1', 'A-2', 'A-3'].map((k) => issue(k, { done: false, assigneeId: 'x', assigneeName: 'Sam' })),
    issue('A-4', { done: false, assigneeId: null, assigneeName: null }),
  ];
  const s = byId(assessRelease({ release: { ...release, releaseDate: '2027-03-01' }, issues, now: NOW }), 'ownership');
  assert.match(s.detail, /Sam holds 3 of the 4 open items/);
  assert.match(s.detail, /1 open item has no owner/);
  assert.equal(s.points, 11);
});

const history = [
  { name: 'v2.3', releaseDate: '2026-11-20', components: ['Payments', 'Web'], bugs: [
    { key: 'B-1', summary: 'Refund fails', components: ['Payments'] },
    { key: 'B-2', summary: 'Card declined', components: ['Payments'] },
  ] },
  { name: 'v2.2', releaseDate: '2026-10-30', components: ['Payments'], bugs: [
    { key: 'B-3', summary: 'Double charge', components: ['Payments'] },
    { key: 'B-4', summary: 'Login', components: ['Auth'] },
  ] },
  { name: 'v2.1', releaseDate: '2026-10-01', components: ['Web'], bugs: [] },
];

test('component memory counts only bugs in that component after releases that touched it', () => {
  const m = componentMemory(history, 'Payments');
  assert.equal(m.releases.length, 2);
  assert.equal(m.bugCount, 3);
  assert.deepEqual(m.releases[1].bugs.map((b) => b.key), ['B-3']);
  assert.equal(componentMemory(history, 'Web').bugCount, 0);
});

test('regression memory warns about components that broke after past releases', () => {
  const r = assessRelease({ release, issues: [issue('A-1', { components: ['Payments'] }), issue('A-2', { components: ['Web'] })], history, now: NOW });
  const s = byId(r, 'memory');
  assert.equal(s.severity, 'risk');
  assert.equal(s.points, 6);
  assert.match(s.detail, /last 2 releases touching Payments were followed by 3 bugs within 14 days/);
  assert.deepEqual(s.evidence.sort(), ['B-1', 'B-2', 'B-3']);
  assert.equal(r.memory.length, 2);
});

test('regression memory is calm when there is no history', () => {
  assert.equal(byId(assessRelease({ release, issues: [issue('A-1')], history: [], now: NOW }), 'memory').severity, 'info');
});

test('verdict bands: 80+ Go, 60-79 Caution, below 60 Hold', () => {
  const caution = [issue('A-1', { reopenCount: 1 }), issue('A-2', { reopenCount: 1 }), issue('A-3', { reopenCount: 1 }), issue('A-4', { components: ['Payments'] })];
  const r = assessRelease({ release, issues: caution, history, now: NOW });
  assert.equal(r.score, 100 - 15 - 6);
  assert.equal(r.verdict, VERDICT.CAUTION);
});

test('score never drops below zero', () => {
  const issues = Array.from({ length: 8 }, (_, n) => issue(`A-${n}`, { done: false, priority: 'Highest', reopenCount: 2, assigneeId: null, addedAt: NOW, blockedBy: [{ key: 'Z-1', done: false }], components: ['Payments'] }));
  const r = assessRelease({ release: { ...release, releaseDate: '2026-12-01' }, issues, history, now: NOW });
  assert.equal(r.score, 0);
  assert.equal(r.verdict, VERDICT.HOLD);
});

test('accepting a risk changes the effective verdict until the facts change', () => {
  const issues = [issue('A-1', { reopenCount: 1 })];
  const a = assessRelease({ release, issues, now: NOW });
  const d = makeDecision({ kind: 'accept', reason: 'Fix verified by QA on staging', by: 'u1', assessment: { ...a, verdict: VERDICT.CAUTION }, now: NOW });
  const caution = { ...a, verdict: VERDICT.CAUTION };
  assert.equal(withDecision(caution, d).effectiveVerdict, 'ACCEPTED');
  const changed = assessRelease({ release, issues: [...issues, issue('A-2', { reopenCount: 1 })], now: NOW });
  const w = withDecision({ ...changed, verdict: VERDICT.CAUTION }, d);
  assert.equal(w.decision.stale, true);
  assert.equal(w.effectiveVerdict, VERDICT.CAUTION);
});

test('a hold decision overrides a Go', () => {
  const a = assessRelease({ release, issues: [issue('A-1')], now: NOW });
  const d = makeDecision({ kind: 'hold', reason: 'Marketing launch moved to January', by: 'u1', assessment: a, now: NOW });
  assert.equal(withDecision(a, d).effectiveVerdict, VERDICT.HOLD);
});

test('decisions need a real reason and a valid kind', () => {
  const a = assessRelease({ release, issues: [issue('A-1', { done: false, priority: 'Highest' })], now: NOW });
  assert.throws(() => makeDecision({ kind: 'accept', reason: 'ok', assessment: a }), /at least 10/);
  assert.throws(() => makeDecision({ kind: 'ship', reason: 'long enough reason', assessment: a }), /accept/);
  const go = assessRelease({ release, issues: [issue('A-1')], now: NOW });
  assert.throws(() => makeDecision({ kind: 'accept', reason: 'long enough reason', assessment: go }), /already a Go/);
});

test('the fingerprint is stable for the same facts and ignores order', () => {
  const i1 = [issue('A-1', { reopenCount: 1 }), issue('A-2', { reopenCount: 1 })];
  const a = assessRelease({ release, issues: i1, now: NOW });
  const b = assessRelease({ release, issues: [...i1].reverse(), now: NOW + 1000 });
  assert.equal(a.fingerprint, b.fingerprint);
});

test('snapshots keep one score per day, sorted, capped', () => {
  let t = [];
  t = addSnapshot(t, { date: '2026-12-02', score: 50 });
  t = addSnapshot(t, { date: '2026-12-01', score: 40 });
  t = addSnapshot(t, { date: '2026-12-02', score: 70 });
  assert.deepEqual(t, [{ date: '2026-12-01', score: 40 }, { date: '2026-12-02', score: 70 }]);
  assert.equal(addSnapshot(t, { date: '2026-12-03', score: 1 }, 2).length, 2);
});

test('release deadline handles bad dates', () => {
  assert.equal(releaseDeadline('nope'), null);
  assert.equal(releaseDeadline(null), null);
  assert.equal(new Date(releaseDeadline('2026-12-18')).toISOString(), '2026-12-18T23:59:59.999Z');
});

test('each bug is counted against one past release only', () => {
  const releases = [
    { id: '1', name: 'v2.1', releaseDate: '2026-12-02', components: ['Web'] },
    { id: '2', name: 'v2.2', releaseDate: '2026-12-09', components: ['Payments'] },
    { id: '3', name: 'v2.3', releaseDate: '2026-12-13', components: ['Payments'] },
  ];
  const bugs = [
    { key: 'B-1', components: ['Payments'], created: '2026-12-16T10:00:00Z', affects: ['2'] }, // named version wins
    { key: 'B-2', components: ['Payments'], created: '2026-12-16T10:00:00Z', affects: [] }, // newest live release
    { key: 'B-3', components: ['Web'], created: '2026-12-05T10:00:00Z', affects: [] },
    { key: 'B-4', components: ['Web'], created: '2026-11-20T10:00:00Z', affects: [] }, // before any release
    { key: 'B-5', components: ['Web'], created: '2027-01-30T10:00:00Z', affects: [] }, // outside the window
  ];
  const h = attributeBugs(releases, bugs, 14);
  assert.deepEqual(h.map((r) => [r.name, r.bugs.map((b) => b.key)]), [['v2.3', ['B-2']], ['v2.2', ['B-1']], ['v2.1', ['B-3']]]);
  assert.equal(componentMemory(h, 'Payments').bugCount, 2);
});

test("the release's own bugs are not counted again as history", () => {
  const h = [{ name: 'v2.3', releaseDate: '2026-12-13', components: ['Payments'], bugs: [
    { key: 'A-1', components: ['Payments'] }, { key: 'B-1', components: ['Payments'] }, { key: 'B-2', components: ['Payments'] },
  ] }];
  const r = assessRelease({ release, issues: [issue('A-1', { components: ['Payments'] })], history: h, now: NOW });
  assert.deepEqual(r.memory[0].releases[0].bugs.map((b) => b.key), ['B-1', 'B-2']);
});

test('days left counts whole days, and release day is day 0', () => {
  const issues = [issue('A-1', { done: false }), issue('A-2', { done: false }), issue('A-3')];
  const onDay = byId(assessRelease({ release: { ...release, releaseDate: '2026-12-16' }, issues, now: NOW }), 'progress');
  assert.match(onDay.title, /with 0 days left/);
});

test('history marks bugs that are already planned in an upcoming release', () => {
  const h = attributeBugs([{ id: '3', name: 'v2.3', releaseDate: '2026-12-13', components: ['Payments'] }],
    [{ key: 'B-9', components: ['Payments'], created: '2026-12-15T10:00:00Z', affects: [], plannedIn: ['v2.4'] }], 14);
  assert.deepEqual(componentMemory(h, 'Payments').releases[0].bugs, [{ key: 'B-9', summary: undefined, alreadyPlannedIn: ['v2.4'] }]);
});

test('code check: no development data is information only, so the score does not change', () => {
  const issues = [issue('A-1'), issue('A-2')];
  const none = assessRelease({ release, issues, dev: null, now: NOW });
  assert.equal(byId(none, 'code').severity, 'info');
  assert.equal(none.score, 100);
  const empty = assessRelease({ release, issues, dev: { linked: [], openPullRequests: [], failingBuilds: [] }, now: NOW });
  assert.equal(byId(empty, 'code').severity, 'info');
  assert.match(byId(empty, 'code').title, /No code linked/);
  assert.equal(empty.score, 100);
});

test('code check: done work with an open pull request and failing builds are risks', () => {
  const issues = [issue('A-1'), issue('A-2', { done: false, statusName: 'In Review' }), issue('A-3')];
  const dev = { linked: ['A-1', 'A-2', 'A-3'], openPullRequests: ['A-1', 'A-2'], failingBuilds: ['A-3'] };
  const s = byId(assessRelease({ release, issues, dev, now: NOW }), 'code');
  assert.equal(s.severity, 'risk');
  assert.deepEqual(s.evidence, ['A-1', 'A-3'], 'an open pull request on open work is normal and not flagged');
  assert.equal(s.points, 11);
  assert.match(s.title, /1 done item with open pull requests, 1 item with failing builds/);
  assert.match(s.detail, /A-1 is marked done but still has an open pull request/);
});

test('code check: linked code with nothing wrong passes, and keys outside the release are ignored', () => {
  const issues = [issue('A-1'), issue('A-2')];
  const dev = { linked: ['A-1', 'Z-9'], openPullRequests: ['Z-9'], failingBuilds: ['Z-9'] };
  const s = byId(assessRelease({ release, issues, dev, now: NOW }), 'code');
  assert.equal(s.severity, 'ok');
  assert.match(s.detail, /1 of 2 items have linked code/);
});

test('code check points are capped', () => {
  const issues = Array.from({ length: 8 }, (_, n) => issue(`A-${n}`));
  const keys = issues.map((i) => i.key);
  const s = byId(assessRelease({ release, issues, dev: { linked: keys, openPullRequests: keys, failingBuilds: keys }, now: NOW }), 'code');
  assert.equal(s.points, 25);
});

test('a decision goes stale when a pull request is reopened on done work', () => {
  const issues = [issue('A-1'), issue('A-2', { done: false, priority: 'Highest' })];
  const before = assessRelease({ release, issues, dev: { linked: ['A-1'], openPullRequests: [], failingBuilds: [] }, now: NOW });
  const d = makeDecision({ kind: 'hold', reason: 'Waiting for the fix in A-2', by: 'u1', assessment: before, now: NOW });
  const after = assessRelease({ release, issues, dev: { linked: ['A-1'], openPullRequests: ['A-1'], failingBuilds: [] }, now: NOW });
  assert.equal(withDecision(after, d).decision.stale, true);
});
