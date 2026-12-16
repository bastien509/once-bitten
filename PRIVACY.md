# ShipSure privacy policy

Last updated: 2026-12-16

ShipSure is an Atlassian Forge app for Jira. It runs entirely on Atlassian's Forge platform (Runs on Atlassian). It has no servers of its own and sends no data outside Atlassian.

## What ShipSure reads

ShipSure reads Jira data **as the signed-in person**, so it only ever sees what that person can already see in Jira:

- The project's releases (fix versions) and their dates.
- The issues in those releases: summary, type, status, priority, assignee, components, links and change history.
- Bugs filed in the project after past releases, to build the release memory.
- Which issues in a release have pull requests, open pull requests or failing builds, from the development information that connected code tools (such as Bitbucket, GitHub or GitLab) already show in Jira. ShipSure reads only these counts per issue, never code.

ShipSure does not change any Jira data.

## What ShipSure stores

Only this, in Forge storage inside your site's app storage:

- **Release decisions**: when someone accepts a risk or holds a release, the decision, the written reason, the time, the score at that moment, and the Atlassian account ID and display name of the person who made it. This is the release's audit log.
- **Score history**: one readiness score per release per day, to draw the score trend.

ShipSure does not copy issue descriptions, comments or attachments.

## AI clients (MCP)

If a site admin turns on ShipSure's tools for the Atlassian MCP server, an AI client the person connects can call those tools. The tools return the same information the person sees in Jira and can record a decision only on the person's behalf. Admins can turn the tools off at any time in Atlassian Administration.

## Retention and deletion

Data stays in your site's Forge storage while the app is installed. Uninstalling ShipSure removes its storage, in line with Atlassian's Forge data retention rules.

## Contact

Questions or requests: open an issue at https://github.com/bastien509/shipsure/issues
