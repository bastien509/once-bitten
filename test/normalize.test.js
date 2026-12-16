import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIssue, splitVersions, findVersion, checkProjectKey, addDays } from '../src/engine/normalize.js';

const raw = {
  key: 'PAY-7',
  fields: {
    summary: 'Refund API',
    issuetype: { name: 'Story' },
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    priority: { name: 'High' },
    assignee: { accountId: 'u-1', displayName: 'Ana Ruiz' },
    components: [{ name: 'Payments' }],
    created: '2026-12-01T10:00:00.000+0000',
    issuelinks: [
      { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'PAY-3', fields: { summary: 'Ledger', status: { name: 'To Do', statusCategory: { key: 'new' } } } } },
      { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: 'PAY-9', fields: { status: { statusCategory: { key: 'new' } } } } },
      { type: { name: 'Relates', inward: 'relates to', outward: 'relates to' }, inwardIssue: { key: 'PAY-1', fields: { status: { statusCategory: { key: 'new' } } } } },
    ],
  },
  changelog: {
    histories: [
      { created: '2026-12-15T09:00:00.000+0000', items: [{ field: 'status', from: '3', to: '10001' }] },
      { created: '2026-12-10T09:00:00.000+0000', items: [{ field: 'Fix Version', fieldId: 'fixVersions', to: '100', toString: 'v2.4' }] },
      { created: '2026-12-12T09:00:00.000+0000', items: [{ field: 'status', from: '10001', to: '3' }] },
    ],
  },
};

test('normalizes a Jira issue with links and changelog', () => {
  const n = normalizeIssue(raw, { versionId: '100', doneStatusIds: new Set(['3']) });
  assert.equal(n.done, false);
  assert.equal(n.assigneeName, 'Ana Ruiz');
  assert.deepEqual(n.components, ['Payments']);
  assert.equal(n.addedAt, Date.parse('2026-12-10T09:00:00.000+0000'));
  assert.equal(n.reopenCount, 1, 'only done -> not done counts');
  assert.deepEqual(n.blockedBy, [{ key: 'PAY-3', summary: 'Ledger', statusName: 'To Do', done: false }]);
});

test('an issue created straight into the release joined it at creation', () => {
  const n = normalizeIssue({ ...raw, changelog: { histories: [] } }, { versionId: '100' });
  assert.equal(n.addedAt, Date.parse('2026-12-01T10:00:00.000+0000'));
});

test('missing fields do not crash', () => {
  const n = normalizeIssue({ key: 'X-1', fields: {} });
  assert.equal(n.done, false);
  assert.deepEqual(n.blockedBy, []);
  assert.equal(n.assigneeId, null);
});

test('splits versions into upcoming (soonest first) and past (newest first)', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const { upcoming, past } = splitVersions([
    { id: '1', name: 'v2.1', released: true, releaseDate: '2026-10-01' },
    { id: '2', name: 'v2.3', released: true, releaseDate: '2026-11-20' },
    { id: '3', name: 'v3.0', released: false },
    { id: '4', name: 'v2.4', released: false, releaseDate: '2026-12-18' },
    { id: '5', name: 'old', released: false, archived: true },
  ], now);
  assert.deepEqual(upcoming.map((v) => v.name), ['v2.4', 'v3.0']);
  assert.deepEqual(past.map((v) => v.name), ['v2.3', 'v2.1']);
});

test('finds a version by id or by name', () => {
  const vs = [{ id: '10', name: 'v2.4' }];
  assert.equal(findVersion(vs, '10').name, 'v2.4');
  assert.equal(findVersion(vs, 'V2.4').id, '10');
  assert.equal(findVersion(vs, 'v9'), null);
  assert.equal(findVersion(vs, ''), null);
});

test('validates project keys', () => {
  assert.equal(checkProjectKey(' pay '), 'PAY');
  assert.throws(() => checkProjectKey('PAY" OR 1=1'), /not a valid/);
});

test('adds days to a date', () => {
  assert.equal(addDays('2026-12-30', 14), '2027-01-13');
});
