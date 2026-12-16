---
name: once-bitten
description: Check whether a Jira release is safe to ship before you deploy, using the Once Bitten tools on the Atlassian MCP server. Use when someone asks "can we ship", "is the release ready", "what is blocking v2.4", or before tagging, merging to main or deploying.
---

# Once Bitten release check

Once Bitten is a Forge app for Jira. It gives every upcoming release (Jira fix version) a verdict, **Go**, **Caution** or **Hold**, and a score from 0 to 100, with the Jira issues behind every point. Its tools are on the Atlassian MCP server (`rovo:mcp`), so any MCP client connected to Atlassian can call them.

## Tools

| Tool | Use it to |
| --- | --- |
| `list-releases` (`projectKey`) | See every upcoming release in a project with its verdict and top reason. |
| `get-release-readiness` (`projectKey`, `release`) | Get the full check for one release: verdict, score, each reason with evidence and next step, component history, and the team's recorded decision. |
| `explain-component-history` (`projectKey`, `component`) | See which bugs followed past releases that touched a component. |
| `record-release-decision` (`projectKey`, `release`, `decision`, `reason`) | Record `accept` (ship despite risks) or `hold`, with a reason. Only after the person explicitly asks. |

## How to use it

1. Before a deploy, tag or release branch merge, call `get-release-readiness` for the release being shipped. If you do not know the release name, call `list-releases` first.
2. Report the verdict and score in one line, then the `stop` and `risk` reasons in order, each with its issue keys and next step. Quote the evidence; do not invent reasons.
3. If the verdict is **Hold**, do not deploy. Tell the person what blocks it.
4. If the verdict is **Caution**, ask the person whether to go ahead. If they decide to ship anyway, offer to record it with `record-release-decision` and `decision: accept`, using their own words as the reason.
5. When a reason mentions release memory (bugs after past releases), call `explain-component-history` for that component and suggest specific tests or a rollback plan.
6. Never record a decision the person did not make. A recorded decision goes stale automatically when the facts change.

## Example

> **You:** Can we ship v2.4 of PAY today?
>
> **Agent:** Once Bitten says **Hold, 48/100**. Stop: PAY-12 (Highest, In Progress) is not done. Risk: PAY-31 was added yesterday; the last 2 releases touching Payments were followed by 4 bugs within 14 days (PAY-40, PAY-41, …). Next step: finish PAY-12 or move it to v2.5, and plan a rollback for Payments.
