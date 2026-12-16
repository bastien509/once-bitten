# ShipSure: a pre-flight check for every Jira release

Most bad releases give warnings first. A top-priority bug is still open. Work gets added two days before the date. A ticket is reopened twice. The part of the product you are touching broke the last two times you shipped it. The facts are all in Jira, but nobody puts them together until someone is paged at 2am.

**ShipSure** puts them together. It gives every upcoming Jira release a clear **Go, Caution or Hold** and a score from 0 to 100. Every point lost links to the Jira issues behind it and says what to do next.

Built on Atlassian Forge for Codegeist 2026.

![ShipSure release check for v2.4 in Jira: Hold, 46 out of 100, with the points lost per check](docs/img/release-check.png)

## What makes it different

- **It remembers.** ShipSure learns from your own past releases: which parts of the product broke in the two weeks after each one. Before Payments ships again, it tells you Payments was followed by four bugs the last two times.
- **Decisions are tied to the facts.** When a team ships despite a risk, ShipSure stores the reason together with a fingerprint of the evidence. When the evidence changes (a new blocker, a reopened pull request), the decision is marked out of date by itself.
- **It reads the work and the code.** Jira issues, links, history and past releases, plus the pull requests and builds that Bitbucket, GitHub or GitLab report to Jira.
- **Every point is explained.** The score comes from plain, tested rules, not from a model. Each lost point links to the Jira issues behind it and the next step.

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
| **Release memory** | Bugs filed in the 14 days after past releases that touched the same components |

**Release memory** is ShipSure's own idea. It reads the project's past releases and the bugs that followed them, so the team sees "the last 2 releases touching Payments were followed by 4 bugs" *before* shipping Payments again.

**Pull requests and builds** come from Jira's development information, the same data behind the Development panel on an issue. A ticket marked done while its pull request is still open usually means the code is not in the release yet.

| Every upcoming release | The evidence behind the verdict | Release memory |
| --- | --- | --- |
| ![Upcoming releases with their verdicts](docs/img/releases.png) | ![Stop and risk findings with their Jira issues](docs/img/evidence.png) | ![Bugs after past releases, by component](docs/img/release-memory.png) |

## Team decisions with an audit trail

Teams can **accept a risk** or **hold a release**, with a written reason. ShipSure records who decided, when and at what score, along with a fingerprint of the findings at that moment. If the facts change after the decision (a new blocker, more late work, a pull request reopened), the fingerprint no longer matches: the decision is marked out of date and the verdict goes back to what the evidence says.

## Ask Rovo in Jira

ShipSure adds a **Rovo agent**. In Rovo chat, ask "Is release v2.4 safe to ship?" and it answers with the verdict, the score and every reason, using the same checks as the ShipSure page. It can explain a component's history and, when someone asks it to, record an accept-risk or hold decision with their reason.

## Ask from your coding agent (Atlassian MCP)

ShipSure exposes its checks as tools on the Atlassian MCP server through the `rovo:mcp` module:

- `list-releases`
- `get-release-readiness`
- `explain-component-history`
- `record-release-decision`

Developers can ask "is v2.4 safe to ship?" from Claude Code, Cursor or any MCP client, right before they deploy. An open-source skill file that teaches an agent when and how to use these tools is in [`skills/shipsure/SKILL.md`](skills/shipsure/SKILL.md).

## How it is built

- **Forge, UI Kit** project page in Jira (`jira:projectPage`)
- **Forge resolvers** read Jira as the signed-in user (`asUser`), so people only see what Jira already shows them
- **Jira development information** (pull requests, builds) read through documented JQL fields, with the same `read:jira-work` scope
- **Forge KVS** stores decisions, the decision log and the daily score trend
- **`rovo:agent`, `rovo:mcp` and `action`** modules: one set of actions serves both the Rovo agent and the MCP tools
- A pure, fully unit-tested scoring engine (`src/engine`)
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
