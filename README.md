# ShipSure: a pre-flight check for every Jira release

Most bad releases give warnings first. A top-priority bug is still open. Work gets added two days before the date. A ticket is reopened twice. The part of the product you are touching broke the last two times you shipped it. The facts are all in Jira, but nobody puts them together until someone is paged at 2am.

**ShipSure** puts them together. It gives every upcoming Jira release a clear **Go, Caution or Hold** and a score from 0 to 100. Every point lost links to the Jira issues behind it and says what to do next.

Built on Atlassian Forge for Codegeist 2026.

## What it checks

| Check | What it looks for |
| --- | --- |
| Top-priority work | Highest, Critical or Blocker items still open (forces a Hold) |
| Blocked work | Open items blocked by unfinished work |
| Progress vs. date | Open work close to the release date, or a date that has passed |
| Late scope | Work added in the last days before release |
| Reopened work | Items that went from done back to open |
| Ownership | Open work with no owner, or one person holding most of it |
| **Release memory** | Bugs filed in the 14 days after past releases that touched the same components |

**Release memory** is ShipSure's own idea. It reads the project's past releases and the bugs that followed them, so the team sees "the last 2 releases touching Payments were followed by 4 bugs" *before* shipping Payments again.

## Team decisions with an audit trail

Teams can **accept a risk** or **hold a release**, with a written reason. ShipSure records who decided, when and at what score. If the facts change after the decision (a new blocker, more late work), the decision is marked out of date and the verdict goes back to what the evidence says.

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
