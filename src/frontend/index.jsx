import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Strong, Lozenge, Button, ButtonGroup, DynamicTable, SectionMessage,
  Spinner, Link, Modal, ModalHeader, ModalTitle, ModalBody, ModalFooter, ModalTransition, TextArea, Label,
  ProgressBar, LineChart, HorizontalBarChart, EmptyState, Tag, TagGroup, xcss, useProductContext, ErrorMessage, HelperMessage,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { SCORING_RULES, VERDICT_BANDS } from '../engine/rules.js';

// ------------------------------------------------------------------ helpers

const VERDICT_UI = {
  GO: { text: 'Go', appearance: 'success', line: 'Ready to ship.' },
  CAUTION: { text: 'Caution', appearance: 'moved', line: 'Can ship, but look at the risks first.' },
  HOLD: { text: 'Hold', appearance: 'removed', line: 'Not ready. Fix the stop items or record a decision.' },
  ACCEPTED: { text: 'Risk accepted', appearance: 'inprogress', line: 'The team chose to ship with known risks.' },
};

const SEVERITY_UI = {
  stop: { text: 'Stop', appearance: 'removed' },
  risk: { text: 'Risk', appearance: 'moved' },
  info: { text: 'Note', appearance: 'default' },
  ok: { text: 'Pass', appearance: 'success' },
};

const CHECK_NAME = {
  blockers: 'Top-priority work',
  blocked: 'Blocked work',
  progress: 'Progress vs. date',
  'late-scope': 'Late scope',
  reopened: 'Reopened work',
  ownership: 'Ownership',
  code: 'Pull requests and builds',
  memory: 'Release memory',
};

async function call(name, payload) {
  const r = await invoke(name, payload);
  if (!r?.ok) throw new Error(r?.error || 'Something went wrong.');
  return r.data;
}

function daysLeft(date) {
  if (!date) return null;
  const end = Date.parse(`${date}T23:59:59Z`);
  return Math.floor((end - Date.now()) / 86400000);
}

function dateLine(date) {
  if (!date) return 'No release date';
  const d = daysLeft(date);
  if (d < 0) return `${date} (${-d} ${-d === 1 ? 'day' : 'days'} late)`;
  if (d === 0) return `${date} (today)`;
  return `${date} (${d} ${d === 1 ? 'day' : 'days'} left)`;
}

function when(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

const VerdictLozenge = ({ verdict, large }) => {
  const v = VERDICT_UI[verdict] || VERDICT_UI.HOLD;
  return <Lozenge appearance={v.appearance} isBold maxWidth={large ? 240 : 160}>{v.text}</Lozenge>;
};

// siteUrl null means sample data: show the key without a link.
const IssueLink = ({ k, siteUrl }) => (siteUrl === null ? <Text>{k}</Text> : <Link href={`${siteUrl || ''}/browse/${k}`} openNewTab>{k}</Link>);

const teamLine = (teams, max = 3) => teams.slice(0, max).map((t) => `${t.team} (${t.open})`).join(' · ') + (teams.length > max ? ` and ${teams.length - max} more` : '');

const SampleBanner = () => (
  <SectionMessage appearance="discovery" title="Sample data">
    <Text>This project has no upcoming releases yet, so this is a sample release scored by the real engine. Create a release in Jira and Once Bitten checks your own work.</Text>
  </SectionMessage>
);

const cardStyle = xcss({
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius',
  backgroundColor: 'elevation.surface',
});

const scoreBox = xcss({ minWidth: '140px' });

// ------------------------------------------------------------------ list of releases

function ReleaseList({ data, onOpen, onRefresh, refreshing, onSample }) {
  if (!data.releases.length) {
    return (
      <EmptyState
        header="No upcoming releases"
        description="Once Bitten checks the fix versions in this project that are not released yet. Create a release in Jira, add the work you plan to ship, then come back here. Want to see what a check looks like first? Open the sample."
        primaryAction={<Button appearance="primary" onClick={onSample}>See a sample check</Button>}
        secondaryAction={<Button onClick={onRefresh} isDisabled={refreshing}>Check again</Button>}
      />
    );
  }
  const head = {
    cells: [
      { key: 'release', content: 'Release', isSortable: true },
      { key: 'date', content: 'Release date', isSortable: true },
      { key: 'verdict', content: 'Verdict' },
      { key: 'score', content: 'Score', isSortable: true },
      { key: 'reason', content: 'Top reason' },
      ...(data.teamsAvailable ? [{ key: 'teams', content: 'Teams on open work' }] : []),
      { key: 'open', content: '' },
    ],
  };
  const rows = data.releases.map((r) => {
    const top = r.signals.find((s) => s.severity === 'stop' || s.severity === 'risk');
    return {
      key: r.release.id,
      cells: [
        { key: r.release.name, content: <Strong>{r.release.name}</Strong> },
        { key: r.release.releaseDate || '9999', content: dateLine(r.release.releaseDate) },
        { key: 'v', content: <VerdictLozenge verdict={r.effectiveVerdict} /> },
        { key: r.score, content: <Text>{r.score} / 100</Text> },
        { key: 'r', content: top ? top.title : 'All checks passed' },
        ...(data.teamsAvailable ? [{ key: 't', content: r.teams?.length ? teamLine(r.teams, 2) : '—' }] : []),
        { key: 'o', content: <Button onClick={() => onOpen(r.release.id)}>Open check</Button> },
      ],
    };
  });
  const holds = data.releases.filter((r) => r.effectiveVerdict === 'HOLD').length;
  return (
    <Stack space="space.200">
      {data.sample ? <SampleBanner /> : null}
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Text>
          {data.releases.length} upcoming {data.releases.length === 1 ? 'release' : 'releases'}
          {holds ? `, ${holds} on hold` : ''}. Learning from {data.history.length} past {data.history.length === 1 ? 'release' : 'releases'}.
        </Text>
        <Button onClick={onRefresh} isDisabled={refreshing}>{refreshing ? 'Checking…' : 'Check again'}</Button>
      </Inline>
      <DynamicTable head={head} rows={rows} />
      {data.teamsAvailable && !data.sample ? <Text size="small" color="color.text.subtlest">Teams come from Teamwork Graph: the Atlassian teams of the people holding the open work.</Text> : null}
      {data.more ? <HelperMessage>{data.more} more upcoming releases are not shown. Once Bitten checks the next 6.</HelperMessage> : null}
    </Stack>
  );
}

// ------------------------------------------------------------------ one release

function SignalRow({ s, siteUrl }) {
  const fromGraph = siteUrl === null ? '' : ' (from Teamwork Graph)';
  const sev = SEVERITY_UI[s.severity];
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={sev.appearance}>{sev.text}</Lozenge>
            <Strong>{s.title}</Strong>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <Text size="small" color="color.text.subtlest">{CHECK_NAME[s.id] || s.id}</Text>
            {s.points ? <Strong>−{s.points}</Strong> : null}
          </Inline>
        </Inline>
        <Text>{s.detail}</Text>
        {s.evidence?.length ? (
          <Inline space="space.100" shouldWrap>
            {s.evidence.slice(0, 12).map((k) => <IssueLink key={k} k={k} siteUrl={siteUrl} />)}
            {s.evidence.length > 12 ? <Text>and {s.evidence.length - 12} more</Text> : null}
          </Inline>
        ) : null}
        {s.action && s.severity !== 'ok' ? <Text><Strong>Next step:</Strong> {s.action}</Text> : null}
        {s.owners?.length ? <Text><Strong>Talk to:</Strong> {s.owners.join(', ')}{fromGraph}</Text> : null}
      </Stack>
    </Box>
  );
}

/** Where the lost points went, one bar per check that cost points. */
function Breakdown({ signals }) {
  const lost = signals.filter((s) => s.points > 0);
  if (!lost.length) return null;
  // The chart draws the first row at the bottom, so reverse to put the biggest loss on top.
  const data = lost.map((s) => ({ check: CHECK_NAME[s.id] || s.id, points: s.points, kind: SEVERITY_UI[s.severity].text })).reverse();
  // Colours follow the order in which each kind first appears in the data.
  const palette = [...new Set(data.map((d) => d.kind))].map((k) => (k === 'Stop' ? '#C9372C' : '#E2B203'));
  return (
    <Stack space="space.100">
      <Heading size="medium">Score breakdown</Heading>
      <HorizontalBarChart
        data={data}
        xAccessor="check"
        yAccessor="points"
        colorAccessor="kind"
        colorPalette={palette}
        plotMarginRight={24}
        height={Math.max(160, 64 + lost.length * 44)}
        showBorder={false}
        hideMenu
      />
    </Stack>
  );
}

function CheckSummary({ signals }) {
  const n = (sev) => signals.filter((s) => s.severity === sev).length;
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      {n('stop') ? <Lozenge appearance="removed">{n('stop')} stop</Lozenge> : null}
      {n('risk') ? <Lozenge appearance="moved">{n('risk')} {n('risk') === 1 ? 'risk' : 'risks'}</Lozenge> : null}
      <Lozenge appearance="success">{n('ok')} passed</Lozenge>
      {n('info') ? <Lozenge>{n('info')} {n('info') === 1 ? 'note' : 'notes'}</Lozenge> : null}
      <Text size="small" color="color.text.subtlest">{signals.length} checks</Text>
    </Inline>
  );
}

function Memory({ memory, siteUrl }) {
  const teamsHead = siteUrl === null ? 'Handled by' : 'Handled by (Teamwork Graph)';
  const rows = memory.filter((m) => m.releases.length);
  const withTeams = rows.some((m) => m.teams?.length);
  if (!rows.length) {
    return <Text>None of the components in this release shipped in the last few releases, so there is no history to compare yet.</Text>;
  }
  return (
    <DynamicTable
      head={{ cells: [{ key: 'c', content: 'Component or label' }, { key: 'r', content: 'Past releases' }, { key: 'b', content: 'Bugs filed within 14 days after' }, ...(withTeams ? [{ key: 't', content: teamsHead }] : [])] }}
      rows={rows.map((m) => ({
        key: m.component,
        cells: [
          { key: 'c', content: <Strong>{m.component}</Strong> },
          { key: 'r', content: m.releases.map((r) => r.release).join(', ') },
          {
            key: 'b',
            content: m.bugCount ? (
              <Inline space="space.100" shouldWrap>
                <Lozenge appearance={m.hot ? 'moved' : 'default'}>{m.bugCount} {m.bugCount === 1 ? 'bug' : 'bugs'}</Lozenge>
                {m.releases.flatMap((r) => r.bugs).slice(0, 8).map((b) => <IssueLink key={b.key} k={b.key} siteUrl={siteUrl} />)}
              </Inline>
            ) : <Lozenge appearance="success">No bugs</Lozenge>,
          },
          ...(withTeams ? [{ key: 't', content: m.teams?.join(', ') || '—' }] : []),
        ],
      }))}
    />
  );
}

function DecisionModal({ kind, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const title = kind === 'accept' ? 'Accept the risk and ship' : 'Hold this release';
  const submit = async () => {
    if (reason.trim().length < 10) {
      setError('Write a reason of at least 10 characters, so the team knows why.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(reason.trim());
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose}>
      <ModalHeader>
        <ModalTitle appearance={kind === 'hold' ? 'danger' : 'warning'}>{title}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.100">
          <Text>
            {kind === 'accept'
              ? 'Your name, the reason and the current score go into the release log. If the facts change, the decision is marked out of date.'
              : 'The release shows as Hold for everyone until the decision is withdrawn.'}
          </Text>
          <Label labelFor="reason">Reason</Label>
          <TextArea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'accept' ? 'For example: the reopened bug was verified on staging and we have a rollback plan.' : 'For example: payments regressions last two releases, waiting for the load test.'} />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <ButtonGroup>
          <Button appearance="subtle" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button appearance={kind === 'hold' ? 'danger' : 'warning'} onClick={submit} isDisabled={busy}>{busy ? 'Saving…' : kind === 'accept' ? 'Accept risk' : 'Hold release'}</Button>
        </ButtonGroup>
      </ModalFooter>
    </Modal>
  );
}

function ReleaseDetail({ versionId, onBack, siteUrl: site, sample }) {
  const siteUrl = sample ? null : site;
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setR(await call(sample ? 'sampleRelease' : 'getRelease', { versionId }));
    } catch (e) {
      setError(e.message);
    }
  }, [versionId, sample]);

  useEffect(() => { load(); }, [load]);

  const submitDecision = async (reason) => {
    const next = await call('decide', { versionId, kind: modal, reason });
    setR(next);
    setModal(null);
  };

  const withdrawDecision = async () => {
    setBusy(true);
    try {
      setR(await call('withdraw', { versionId }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !r) {
    return (
      <Stack space="space.200">
        <Button appearance="subtle" onClick={onBack}>← All releases</Button>
        <SectionMessage appearance="error" title="Once Bitten could not check this release">
          <Text>{error}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      </Stack>
    );
  }
  if (!r) return <Inline space="space.100" alignBlock="center"><Spinner label="Checking the release" /><Text>Checking the release and its history…</Text></Inline>;

  const v = VERDICT_UI[r.effectiveVerdict] || VERDICT_UI.HOLD;
  const problems = r.signals.filter((s) => s.severity === 'stop' || s.severity === 'risk');
  const rest = r.signals.filter((s) => s.severity === 'info' || s.severity === 'ok');
  const d = r.decision;

  return (
    <Stack space="space.300">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Button appearance="subtle" onClick={onBack}>← All releases</Button>
        <Button onClick={() => { setR(null); load(); }}>Check again</Button>
      </Inline>
      {sample ? <SampleBanner /> : null}

      <Box xcss={cardStyle}>
        <Inline space="space.400" alignBlock="center" shouldWrap>
          <Box xcss={scoreBox}>
            <Stack space="space.050">
              <Heading size="xxlarge">{String(r.score)}</Heading>
              <Text>out of 100</Text>
            </Stack>
          </Box>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center">
              <Heading size="large">{r.release.name}</Heading>
              <VerdictLozenge verdict={r.effectiveVerdict} large />
            </Inline>
            <Text>{v.line}</Text>
            <Text>{dateLine(r.release.releaseDate)} · {r.stats.done} of {r.stats.total} items done</Text>
            <Box xcss={xcss({ width: '320px' })}>
              <ProgressBar value={r.stats.total ? r.stats.done / r.stats.total : 0} appearance={r.stats.open ? 'default' : 'success'} ariaLabel="Work done" />
            </Box>
            <CheckSummary signals={r.signals} />
            {r.teams?.length ? <Text><Strong>Open work held by:</Strong> {teamLine(r.teams)}{sample ? '' : ' · from Teamwork Graph'}</Text> : null}
          </Stack>
        </Inline>
      </Box>

      {d ? (
        <SectionMessage
          appearance={d.stale ? 'warning' : d.kind === 'hold' ? 'error' : 'information'}
          title={d.stale ? 'The team decision is out of date' : d.kind === 'hold' ? 'The team put this release on hold' : 'The team accepted the risk'}
        >
          <Text>“{d.reason}” · {d.byName || 'Someone'}, {when(d.at)}, at a score of {d.score}.</Text>
          {d.stale ? <Text>The facts changed after this decision, so the verdict is back to {VERDICT_UI[r.verdict].text}. Review the new findings and decide again.</Text> : null}
          <Button appearance="subtle" onClick={withdrawDecision} isDisabled={busy}>Withdraw decision</Button>
        </SectionMessage>
      ) : null}

      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}

      {sample ? null : (
      <Inline space="space.100">
        {r.verdict !== 'GO' && (!d || d.stale || d.kind !== 'accept') ? <Button appearance="warning" onClick={() => setModal('accept')}>Accept risk…</Button> : null}
        {!d || d.stale || d.kind !== 'hold' ? <Button appearance="subtle" onClick={() => setModal('hold')}>Hold release…</Button> : null}
      </Inline>
      )}

      <Breakdown signals={r.signals} />

      <Stack space="space.150">
        <Heading size="medium">{problems.length ? `What needs attention (${problems.length})` : 'Nothing needs attention'}</Heading>
        {problems.length ? problems.map((s) => <SignalRow key={s.id} s={s} siteUrl={siteUrl} />) : <Text>Every check passed. Ship it.</Text>}
      </Stack>

      <Stack space="space.150">
        <Heading size="medium">Release memory</Heading>
        <Text>What happened after past releases that touched the same parts of the product.</Text>
        <Memory memory={r.memory} siteUrl={siteUrl} />
        {r.historyTruncated ? <HelperMessage>This project has many bugs, so release memory used the first 500 bugs after these releases.</HelperMessage> : null}
      </Stack>

      <Stack space="space.150">
        <Heading size="medium">{rest.some((s) => s.severity === 'info') ? 'Other checks' : 'Checks that passed'}</Heading>
        {rest.map((s) => <SignalRow key={s.id} s={s} siteUrl={siteUrl} />)}
      </Stack>

      {r.trend?.length >= 2 ? (
        <Stack space="space.150">
          <Heading size="medium">Score over time</Heading>
          <LineChart data={r.trend.map((t) => ({ ...t, series: 'Score' }))} xAccessor="date" yAccessor="score" colorAccessor="series" height={220} />
        </Stack>
      ) : null}

      {sample ? null : (
      <Stack space="space.150">
        <Heading size="medium">Decision log</Heading>
        {r.log?.length ? (
          <DynamicTable
            head={{ cells: [{ key: 'w', content: 'When' }, { key: 'a', content: 'Decision' }, { key: 'b', content: 'By' }, { key: 's', content: 'Score then' }, { key: 'r', content: 'Reason' }] }}
            rows={r.log.slice(0, 6).map((e, i) => ({
              key: `${e.at}-${i}`,
              cells: [
                { key: 'w', content: when(e.at) },
                { key: 'a', content: <Lozenge appearance={e.action === 'hold' ? 'removed' : e.action === 'accept' ? 'inprogress' : 'default'}>{e.action === 'accept' ? 'Accepted risk' : e.action === 'hold' ? 'Hold' : 'Withdrawn'}</Lozenge> },
                { key: 'b', content: e.byName || 'Someone' },
                { key: 's', content: String(e.score) },
                { key: 'r', content: e.reason },
              ],
            }))}
          />
        ) : <Text>No decisions yet. When someone accepts a risk or holds the release, it is recorded here with their reason.</Text>}
        {r.log?.length > 6 ? <HelperMessage>Showing the latest 6 of {r.log.length} entries.</HelperMessage> : null}
      </Stack>
      )}

      <Stack space="space.150">
        <Heading size="medium">How the score works</Heading>
        <Text>Every release starts at 100 and each check takes off fixed points. {VERDICT_BANDS}</Text>
        <DynamicTable
          head={{ cells: [{ key: 'c', content: 'Check' }, { key: 'r', content: 'Points taken off' }, { key: 'n', content: 'This release' }] }}
          rows={SCORING_RULES.map((x) => {
            const sig = r.signals.find((sg) => (CHECK_NAME[sg.id] || sg.id) === x.check);
            return { key: x.check, cells: [{ key: 'c', content: <Strong>{x.check}</Strong> }, { key: 'r', content: x.rule }, { key: 'n', content: sig?.points ? `−${sig.points}` : '0' }] };
          })}
        />
      </Stack>

      <Stack space="space.100">
        <Heading size="small">Work in this release</Heading>
        <TagGroup>
          {(r.issues || []).slice(0, 40).map((i) => <Tag key={i.key} text={`${i.key} · ${i.statusName}`} color={i.done ? 'green' : 'standard'} {...(siteUrl === null ? {} : { href: `${siteUrl || ''}/browse/${i.key}` })} />)}
        </TagGroup>
      </Stack>

      <ModalTransition>
        {modal ? <DecisionModal kind={modal} onClose={() => setModal(null)} onSubmit={submitDecision} /> : null}
      </ModalTransition>
    </Stack>
  );
}

// ------------------------------------------------------------------ app

function App() {
  const context = useProductContext();
  const siteUrl = context?.siteUrl || '';
  const projectName = context?.extension?.project?.key || '';
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(null);
  const [sample, setSample] = useState(false);

  const showSample = useCallback(async () => {
    setError(null);
    try {
      setData(await call('sampleReleases'));
      setSample(true);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      setData(await call('listReleases'));
      setSample(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Text>Release memory for {projectName || 'this project'}: what broke after past releases, and whether the next one is safe to ship. Go, Caution or Hold, with the evidence behind it.</Text>
      </Stack>
      {open ? (
        <ReleaseDetail versionId={open} siteUrl={siteUrl} sample={sample} onBack={() => { setOpen(null); if (!sample) load(); }} />
      ) : error ? (
        <SectionMessage appearance="error" title="Once Bitten could not load the releases">
          <Text>{error}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      ) : !data ? (
        <Inline space="space.100" alignBlock="center"><Spinner label="Loading releases" /><Text>Checking upcoming releases…</Text></Inline>
      ) : (
        <ReleaseList data={data} onOpen={setOpen} onRefresh={load} refreshing={refreshing} onSample={showSample} />
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
