# Once Bitten: release memory for Jira

*Once bitten, twice shy. Your releases should be too.*

Most bad releases give warnings first, and the loudest one is history: the part of the product you are about to ship broke the last two times you shipped it. Add a top-priority bug that is still open, work added two days before the date and a ticket reopened twice. The facts are all in Jira, but nobody puts them together until someone is paged at 2am.

**Once Bitten** remembers what broke after your recent releases, then checks the next one. It gives every upcoming Jira release a clear **Go, Caution or Hold** and a score from 0 to 100. Every point lost links to the Jira issues behind it and says what to do next.

Built on Atlassian Forge for Codegeist 2026.

**▶ Watch the demo (2:50):** https://www.youtube.com/watch?v=6eCWb7g4_Ls

[![Once Bitten demo video](https://img.youtube.com/vi/6eCWb7g4_Ls/hqdefault.jpg)](https://www.youtube.com/watch?v=6eCWb7g4_Ls)

![Once Bitten release check for v2.4 in Jira: Hold, 46 out of 100, with the score breakdown per check](docs/img/release-check.png)

## What makes it different

- **It remembers.** Once Bitten learns from your own past releases: which components had bugs filed in the two weeks after each one. Before Payments ships again, it tells you the last two releases that touched Payments were followed by four bugs, and names them.
- **Decisions expire when the facts change.** When a team ships despite a risk, Once Bitten stores the reason with a fingerprint of the evidence. When the evidence changes (a new blocker, a reopened pull request), the decision is marked out of date by itself and the verdict goes back to what the facts say.
- **It reads the work and the code.** Jira issues, links, change history and past releases, plus the pull requests and builds that Bitbucket, GitHub or GitLab report to Jira.
- **Every point is explained.** The score comes from plain, tested rules, not from a model. Each lost point links to the Jira issues behind it and the next step, and it keeps the score for each day a release is checked, so the team can see it getting better or worse.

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

**Release memory** is the idea Once Bitten is named after. It reads the project's past releases and the bugs that followed them, so the team sees "the last 2 releases touching Payments were followed by 4 bugs" *before* shipping Payments again.

**Pull requests and builds** come from Jira's development information, the same data behind the Development panel on an issue. A ticket marked done while its pull request is still open usually means the code is not in the release yet.

| Every upcoming release | The evidence behind the verdict | Release memory |
| --- | --- | --- |
| ![Upcoming releases with their verdicts](docs/img/releases.png) | ![Stop and risk findings with their Jira issues](docs/img/evidence.png) | ![Bugs after past releases, by component](docs/img/release-memory.png) |

## Team decisions with an audit trail

Teams can **accept a risk** or **hold a release**, with a written reason. Once Bitten records who decided, when and at what score, along with a fingerprint of the findings at that moment. If the facts change after the decision (a new blocker, more late work, a pull request reopened), the fingerprint no longer matches: the decision is marked out of date and the verdict goes back to what the evidence says.

![A team decision to accept the risk, marked out of date after a new critical bug joined the release: the verdict is back to Hold](docs/img/decision-out-of-date.png)

## Ask Rovo in Jira

Once Bitten adds a **Rovo agent**. In Rovo chat, ask "Is release v2.4 safe to ship?" and it answers with the verdict, the score and every reason, using the same checks as the Once Bitten page. It can explain a component's history and, when someone asks it to, record an accept-risk or hold decision with their reason.

![The Once Bitten Rovo agent answering whether release v2.4 is safe to ship, next to the release page](docs/img/rovo-agent.png)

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
