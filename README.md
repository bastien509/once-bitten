# Once Bitten: release memory for Jira

*Once bitten, twice shy. Your releases should be too.*

Most bad releases give warnings first, and the loudest one is history: the part of the product you are about to ship broke the last two times you shipped it. Add a top-priority bug that is still open, work added two days before the date and a ticket reopened twice. The facts are all in Jira, but nobody puts them together until someone is paged at 2am.

**Once Bitten** remembers what broke after your recent releases, then checks the next one. It gives every upcoming Jira release a clear **Go, Caution or Hold** and a score from 0 to 100. Every point lost links to the Jira issues behind it and says what to do next.

Built on Atlassian Forge for Codegeist 2026.

**▶ Watch the demo (2:50):** https://www.youtube.com/watch?v=o1RnSUcLJnw

[![Once Bitten demo video](https://img.youtube.com/vi/o1RnSUcLJnw/hqdefault.jpg)](https://www.youtube.com/watch?v=o1RnSUcLJnw)

![Once Bitten release check for v2.4 in Jira: Hold, 46 out of 100, with the score breakdown per check](docs/img/release-check.png)

## What makes it different

- **It remembers.** Once Bitten learns from your own past releases: which components had bugs filed in the two weeks after each one, compared with the project's own average. Before Payments ships again, it tells you the last two releases that touched Payments were followed by four bugs, twice the usual rate, and names them.
- **Decisions expire when the facts change.** When a team ships despite a risk, Once Bitten stores the reason with a fingerprint of the evidence. When the evidence changes (a new blocker, a reopened pull request), the decision is marked out of date by itself and the verdict goes back to what the facts say.
- **It knows the teams behind the work.** Through **Teamwork Graph**, it names the Atlassian teams holding the open work, the team to talk to on each finding, and the team that handled the bugs after past releases.
- **It reads the work and the code.** Jira issues, links, change history and past releases, plus the pull requests and builds that Bitbucket, GitHub or GitLab report to Jira.
- **Every point is explained.** The score comes from plain, tested rules, not from a model. Each lost point links to the Jira issues behind it and the next step, and the page shows exactly how the score is built. A daily snapshot keeps the score trend for every release, so the team can see it getting better or worse.

## What it checks

| Check | What it looks for |
| --- | --- |
| Top-priority work | Highest, Critical or Blocker items still open (forces a Hold) |
| Blocked work | Open items blocked by unfinished work |
| Progress vs. date | Open work close to the release date, or a date that has passed |
| Late scope | Work added in the last days before release |
| Reopened work | Items that went from done back to open |
| Ownership | Open work with no owner, or one person holding most of it |
| Pull requests and builds | Done work whose pull request is still open, and failing builds, from the code tools connected to Jira |
| **Release memory** | Bugs filed in the 14 days after past releases that touched the same components (or labels), compared with the project average |

**Release memory** is the idea Once Bitten is named after. It reads the project's past releases and the bugs that followed them, so the team sees "the last 2 releases touching Payments were followed by 4 bugs, 2 per release against 0.8 for this project" *before* shipping Payments again. A component only raises a warning when it breaks clearly more often than the rest of the project, so busy components that always have a few bugs do not cry wolf. Teams that do not use components get the same memory from labels, and any Bug or Defect issue type counts.

**Pull requests and builds** come from Jira's development information, the same data behind the Development panel on an issue. A ticket marked done while its pull request is still open usually means the code is not in the release yet.

## Teams from Teamwork Graph

Once Bitten reads **Teamwork Graph** as the signed-in user to find the Atlassian teams behind each release:

- **Teams on open work:** which teams hold the open items in every upcoming release.
- **Talk to:** every finding names the teams that own the work behind it, so the next step has an owner.
- **Handled by:** release memory shows which team handled the bugs after past releases, the people to ask for extra testing and a rollback plan.

It needs no extra permission to install. When Teamwork Graph has no teams for a site, the page simply leaves teams out.

## How the score works

Every release starts at 100 and each check takes off fixed points, so the same facts always give the same score. **Go** at 80 or more, **Caution** from 60 to 79, **Hold** below 60, and an open top-priority item is always a Hold.

| Check | Points taken off |
| --- | --- |
| Top-priority work | 20 for each open Highest, Critical or Blocker item, up to 40 |
| Blocked work | 8 for each open item blocked by unfinished work, up to 16 |
| Progress vs. date | up to 20 when more than 20% is open with 3 days or less to go; 15 when the date has passed |
| Late scope | 5 for each item added in the 3 days before release, up to 15 |
| Reopened work | 5 for each item that went from done back to open, up to 15 |
| Ownership | 8 when one person holds most of the open work; 3 for each unowned item, up to 9 |
| Pull requests and builds | 6 for each done item with an open pull request, 5 for each failing build, up to 25 |
| Release memory | 6 for each component that breaks more than usual (10 with 4 or more bugs), up to 18 |

The same table is on the release page, next to the points this release lost, so nobody has to guess why a release scored 46.

| Every upcoming release | The evidence behind the verdict | Release memory |
| --- | --- | --- |
| ![Upcoming releases with their verdicts](docs/img/releases.png) | ![Stop and risk findings with their Jira issues](docs/img/evidence.png) | ![Bugs after past releases, by component](docs/img/release-memory.png) |

## Team decisions with an audit trail

Teams can **accept a risk** or **hold a release**, with a written reason. Once Bitten records who decided, when and at what score, along with a fingerprint of the findings at that moment. If the facts change after the decision (a new blocker, more late work, a pull request reopened), the fingerprint no longer matches: the decision is marked out of date and the verdict goes back to what the evidence says.

![A team decision to accept the risk, marked out of date after a new critical bug joined the release: the verdict is back to Hold](docs/img/decision-out-of-date.png)

## Ask Rovo in Jira

Once Bitten adds a **Rovo agent**. In Rovo chat, ask "Is release v2.4 safe to ship?" and it answers with the verdict, the score and every reason, using the same checks as the Once Bitten page. It can explain a component's history and, when someone asks it to, record an accept-risk or hold decision with their reason.

![The Once Bitten Rovo agent answering whether release v2.4 is safe to ship, next to the release page](docs/img/rovo-agent.png)

## Try it on an empty project

A new project with no releases shows **See a sample check**: a sample release scored by the same engine, clearly labelled as sample data, so anyone can see a full check before setting up their own releases.

## Ask from your coding agent (Atlassian MCP)

Once Bitten exposes its checks as tools on the Atlassian MCP server through the `rovo:mcp` module:

- `list-releases`
- `get-release-readiness`
- `explain-component-history`
- `record-release-decision`

Developers can ask "is v2.4 safe to ship?" from Claude Code, Cursor or any MCP client, right before they deploy. An open-source skill file that teaches an agent when and how to use these tools is in [`skills/once-bitten/SKILL.md`](skills/once-bitten/SKILL.md).

## How it is built

- **Forge, UI Kit** project page in Jira (`jira:projectPage`)
- **Forge resolvers** read Jira as the signed-in user (`asUser`), so people only see what Jira already shows them
- **Teamwork Graph** (`requestTeamworkGraph`, as the user) for the Atlassian teams behind the work
- **Jira development information** (pull requests, builds) read through documented JQL fields, with the same `read:jira-work` scope
- **Batched reads:** one search for all upcoming work, one for development data, one for past releases and one for the bugs after them, whatever the number of releases
- **`scheduledTrigger`** takes a daily score snapshot of every upcoming release, so the trend has no gaps
- **Forge KVS** stores decisions, the decision log and the daily score trend
- **`rovo:agent`, `rovo:mcp` and `action`** modules: one set of actions serves both the Rovo agent and the MCP tools
- A pure, fully unit-tested scoring engine (`src/engine`, 48 tests)
- No outside servers and no data leaves Atlassian

## Develop

```powershell
npm install
npm test
.\scripts\forge.ps1 deploy
.\scripts\forge.ps1 install --product jira --site <your-site>.atlassian.net
```

## Privacy and terms

[Privacy policy](PRIVACY.md) · [Terms of use](TERMS.md)

## License

MIT, see [LICENSE](LICENSE).
