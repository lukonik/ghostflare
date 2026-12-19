# Port Ghost to Cloudflare Workers

**Project** Ghostflare · **Type** Parent specification · **Triage** `ready-for-agent`

**Stage** Design complete. Phase 0 is the first implementation milestone.

## Problem Statement

A publisher wants to run a single Ghost publication in their own Cloudflare account. Staff need to keep their editorial workflows. Readers need the same public pages, member access and subscription behavior. Integrations need to keep using their existing Ghost clients.

Moving only the public site leaves the publisher operating a separate Ghost backend. Rebuilding from a feature checklist risks losing behavior that is visible only in the source, tests or running application. The migration needs to account for both the code it replaces and the behavior it preserves.

## Solution

Port [Ghost v6.85.0](https://github.com/TryGhost/Ghost/releases/tag/v6.85.0) to an open-source application that a publisher can deploy as one Cloudflare Worker. Use the pinned Ghost release as an executable reference throughout the port. Preserve the Admin experience and API contracts while changing the implementation behind them.

The principal deliberate change for publishers is the theme format. Ghostflare will ship a LiquidJS port of Source and let administrators activate uploaded Liquid themes without redeploying. Existing Handlebars themes will need porting.

**The first proof of the design is a publishing pilot.** A staff member signs in, creates a draft, adds an image, publishes the post, checks it as a reader and unpublishes it. Repeat with a members-only post. Compare both implementations at every step. Completing this pilot establishes that the approach works for that workflow. Full feature parity requires accounting for the rest of Ghost.

## User Stories

### Running a publication

1. As a publisher, I want to deploy one publication in my own Cloudflare account, so that I can operate it without a separate Ghost server.
2. As a publisher, I want each deployment to have its own database and publication settings, so that publications remain independent.
3. As an administrator, I want to manage staff roles, so that each staff member can perform the same editorial actions they can in Ghost.
4. As an administrator, I want to upload and activate a theme from Admin, so that I can change the site without a code deployment.
5. As a theme author, I want Liquid equivalents for Ghost's content queries, templates, pagination and membership behavior, so that I can port a theme while preserving the reader experience.

### Creating and distributing content

6. As a staff member, I want familiar Admin navigation, controls and shortcuts, so that I can continue my usual publishing workflow.
7. As an author, I want to save and reopen Koenig drafts with their cards and formatting intact, so that I can keep editing without losing content.
8. As an author, I want to upload and preview images and other media, so that I can check the complete post before publication.
9. As an editor, I want to manage posts, pages, tags and authors, so that readers can find the right material and attribution.
10. As an editor, I want to preview a draft privately, so that I can review it before readers see it.
11. As an editor, I want to publish, schedule and unpublish posts, so that their availability follows my editorial decisions.
12. As an editor, I want to choose who can read a post, so that public, members-only and paid content reach the intended readers.
13. As a newsletter editor, I want Ghost's audience selection and delivery behavior, so that subscribers receive the intended edition.
14. As a publisher, I want the baseline's analytics and reporting workflows, so that I can evaluate publication performance.

### Reading and membership

15. As a reader, I want posts, pages, archives and navigation to behave like the reference site, so that I can browse on desktop or mobile.
16. As a reader, I want links, previews and metadata to describe the right content, so that sharing a post works as expected.
17. As a member, I want to sign in and manage my subscriptions, so that my access follows my membership.
18. As a paying member, I want my tier to determine which posts I can read, so that I receive the access I purchased.
19. As a reader without access, I want to see the appropriate preview and sign-up prompt, so that I understand how to unlock the post.
20. As a staff member who also subscribes, I want separate sessions for the same email address, so that signing in as a reader never grants editorial privileges.
21. As a member, I want to participate in comments under the publication's rules, so that discussions work as they do in Ghost.

### Integrations and maintenance

22. As an integration developer, I want my existing Content API client to work with the new publication's URL and credentials, so that I can keep my queries and response handling.
23. As an integration developer, I want the Admin API to preserve authentication, permissions, errors and write behavior, so that existing automation keeps working.
24. As an integration developer, I want equivalent webhook events, so that downstream systems respond to the same publication changes.
25. As a migration contributor, I want every upstream module linked to a decision and evidence, so that I can identify omissions and resume work in another session.
26. As a reviewer, I want to reproduce a difference against the pinned release, so that I can distinguish a regression from an approved change or baseline behavior.

## Implementation Decisions

### Upstream and scope · ADRs 0001, 0002, 0004, 0005, 0008

- Pin the Ghost baseline to commit `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Verify the release and commit together during Phase 0. Keep the checkout reproducible and independent of the port's build tools. Evaluate newer releases separately.
- Follow upstream source and tests when identifying business rules. Preserve external behavior while allowing internal modules to change. Describe each intentional difference and its impact on users or clients.
- Use a pnpm workspace with strict TypeScript, Vite, Oxlint and Oxfmt. Let dependency analysis inform package boundaries. Keep the upstream checkout outside workspace package discovery.

### Runtime and data · ADRs 0003, 0006, 0012

- Deploy Admin, both APIs, membership routes, media delivery and theme rendering together. Resolve these dedicated routes before the public theme fallback.
- Use Drizzle with one D1 database per publication. Isolate dialect-specific queries and migrations behind repository functions. Check transaction requirements, representative queries and large post records against D1 before finalizing the schema.
- Store media, files and themes in R2. Introduce Cloudflare Images for transformations, Queues for background jobs, Cron Triggers for scheduled publishing and Workflows for long operations as those features are ported. Use an external mail provider initially.
- Use the Cache API for public content. A response served to one reader must never disclose protected content to another. Publishing and unpublishing must be observable through both the site and the Content API.

### Admin, identity and clients · ADRs 0007, 0010, 0011, 0013

- Build Admin with React and TanStack Start. Use TanStack Router, Query, Form and Table with Zod. Use shadcn/ui components on UI SDK primitives, Tailwind CSS and Lucide. Preserve Ghost's visual design and interactions, reusing compatible upstream components.
- Retain Koenig and Lexical. Preserve the editable document across saves, API reads and subsequent edits. Verify rendered cards independently of the editor.
- Use separate Better Auth instances for staff and members. Ghostflare owns editorial authorization, tier entitlements and integration permissions. Preserve Ghost's staff session and verification flows, staff tokens and integration tokens through compatibility routes and middleware.
- Admin uses TanStack Query against the same Admin API exposed to integrations. Reserve server functions for framework-specific needs. Preserve paths, request formats, filters, pagination, status codes, response shapes and errors. Staff and integration permissions remain distinct.

### Themes · ADR 0009

- Render LiquidJS templates loaded from R2. Port the Source theme shipped with the baseline. Preserve routing, layouts, content queries, metadata, pagination and membership behavior. Compare equivalent pages rendered from each engine using the same content and viewer identity.

### Migration workflow · ADR 0014

- Generate a dependency map, a migration rulebook, an inventory of cases the rules cannot cover and a machine-readable migration manifest. For every upstream module record dependencies, classification, target or retirement rationale, status and verification evidence.
- Classify work as **port**, **reuse**, **adapt**, **replace** or **retire**. When retiring an implementation, explain what preserves its behavior or identify the agreed exception.
- Use reusable Codex instructions and scripts. Run independent modules in parallel and assign review to someone other than the implementer. Use ADR 0014 for the approved per-session model, agent assignments and escalation policy. When failures recur across agents, revisit the shared rule and add a regression check.
- Resume from the latest handoff, manifest and rulebook as they become available. End each session with completed work, evidence, unresolved failures and the next unblocked task. Compare pilot verification results, elapsed time and available usage measurements before expanding to larger batches.

## Testing Decisions

Exercise **one running publication through its browser and HTTP interfaces**. Use equivalent fixtures against Ghost and Ghostflare. Playwright covers staff and reader workflows and visual comparisons. Vitest covers API contracts and observable business rules. Avoid assertions about internal component trees, ORM calls or table layouts.

Start with upstream Ghost tests and fixtures during analysis. Reuse tests that exercise external behavior. For tests tied to replaced internals, express the same expectations through the browser or HTTP where possible. Record any uncovered behavior. Run shared checks against Ghost first and demonstrate that they detect a deliberately introduced difference before trusting them.

### Publishing pilot

| Scenario | Evidence required |
| --- | --- |
| Staff sign-in | Admin permits the expected actions. A member session at the same email cannot perform them. |
| Draft and media | Save and reopen a Lexical post with an image. Verify the content, preview and image. Anonymous page requests and the Content API do not expose the draft. |
| Publish | Read the post through the Content API and the public site. Compare the URL, content, image, attribution, metadata and Source layout at matching desktop and mobile viewport sizes. |
| Restricted post | Alternate anonymous and authorized member requests in both orders. Compare previews and full content with Ghost. Inspect response bodies as well as visible text, including after the cache is warm. |
| Unpublish | Revisit the direct URL, listing and Content API after prior successful reads. Verify that the withdrawn post is no longer publicly available and staff can still edit it. |
| Theme activation | Upload and activate the Liquid port from Admin. Verify the site uses the activated theme without redeploying the Worker. |

### Full migration acceptance

- Run the same API clients with credentials issued by each publication. Cover allowed and denied actions, session verification, token types, filtering, pagination, validation errors and response bodies.
- Extend comparisons to scheduling, membership tiers, billing behavior, newsletters, comments, analytics, webhooks and the remaining behavior discovered during inventory. Record the observed result on both systems for each difference.
- Distinguish baseline failures, environment failures, approved differences and regressions. Keep unresolved checks visible. A feature is complete when the applicable checks pass and deliberate differences are documented. A release review also requires every upstream module to be accounted for.

## Out of Scope

- Importing an existing publication, including its data, files or credentials.
- Running unchanged Handlebars themes or automatically converting them.
- Managed hosting, shared multi-publication deployments and a second application runtime.
- PostgreSQL and other database implementations in this phase.
- Following a moving upstream release, unrelated product features and discretionary redesigns.

## Further Notes

### Delivery sequence

| Phase | Evidence for the next session |
| --- | --- |
| 0 · Foundation | Reproducible workspace and upstream checkout, verified release and commit, running Ghost instance, project instructions, agent configuration, progress tracking and first handoff. Stop before porting features. |
| 1 · Upstream analysis | Inventory of source modules, tests, externally observable behavior and runtime dependencies. |
| 2 · Rulebook | Agreed replacements, business rules to preserve and instructions for recording exceptions. |
| 3 · Mapping | Dependency order, gaps and migration manifest reconciled against upstream. |
| 4 · Verification | Shared checks that pass on the reference application and detect a known difference. |
| 5 · Pilot | Browser and API evidence for the publishing scenarios above, including failures and resource measurements. |
| 6 · Refinement | Updated rules and regression checks for problems found in the pilot. |
| 7 · Migration batches | Reviewed, dependency-ordered changes with evidence attached to each manifest entry. |
| 8 · Parity audit | Reconciled module coverage and an explanation for every remaining difference. |
| 9 · Release review | Reviewed parity results, approved exceptions and outstanding blockers, if any. |

The [migration article](https://claude.com/resources/articles/ai-code-migration) and [migration kit](https://github.com/anthropics/code-migration-kit-with-claude-code) inform the workflow. Ghostflare uses its own Codex tooling. The pilot must establish feasibility on Workers. The design record alone does not demonstrate runtime compatibility.
