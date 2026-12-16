# Once Bitten privacy policy

Last updated: 2026-12-16

Once Bitten is an Atlassian Forge app for Jira. It runs entirely on Atlassian's Forge platform (Runs on Atlassian). It has no servers of its own and sends no data outside Atlassian.

## What Once Bitten reads

Once Bitten reads Jira data **as the signed-in person**, so it only ever sees what that person can already see in Jira:

- The project's releases (fix versions) and their dates.
- The issues in those releases: summary, type, status, priority, assignee, components, links and change history.
- Bugs filed in the project after past releases, to build the release memory.
- Which issues in a release have pull requests, open pull requests or failing builds, from the development information that connected code tools (such as Bitbucket, GitHub or GitLab) already show in Jira. Once Bitten reads only these counts per issue, never code.
- From **Teamwork Graph**, the names of the Atlassian teams that the people holding the work belong to. Team names are shown on the page and not stored.

Once Bitten does not change any Jira data.

## What Once Bitten stores

Only this, in Forge storage inside your site's app storage:

- **Release decisions**: when someone accepts a risk or holds a release, the decision, the written reason, the time, the score at that moment, and the Atlassian account ID and display name of the person who made it. This is the release's audit log.
- **Score history**: one readiness score per release per day, to draw the score trend. A daily scheduled job scores the upcoming releases of projects where Once Bitten has been opened; for that it keeps the list of those project keys.

Once Bitten does not copy issue descriptions, comments or attachments.

## AI clients (MCP)

If a site admin turns on Once Bitten's tools for the Atlassian MCP server, an AI client the person connects can call those tools. The tools return the same information the person sees in Jira and can record a decision only on the person's behalf. Admins can turn the tools off at any time in Atlassian Administration.

## Retention and deletion

Data stays in your site's Forge storage while the app is installed. Uninstalling Once Bitten removes its storage, in line with Atlassian's Forge data retention rules.

## Contact

Questions or requests: open an issue at https://github.com/bastien509/once-bitten/issues
