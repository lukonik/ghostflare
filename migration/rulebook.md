# Porting rulebook

See the [worked examples](examples.md) for publishing, staff sign-in, rendering and pilot regressions. Report missing rules, exceptions and observable differences in the [gap inventory](gaps.md). Follow its status and approval procedure.

## Trace the behavior

1. Verify [Ghost v6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`](../docs/reference.md) with `node reference/checkout.mjs`. Stop on a mismatch. Keep `upstream/ghost` read-only and outside the [workspace](../docs/adr/0008-separate-upstream-from-the-workspace.md).
2. Start from an [inventory path](inventory/README.md#follow-a-result). Trace callers, dependencies, tests and fixtures to the behavior a reader, staff member or integration can observe. Cite the source symbol and test. Distinguish source findings from observed results. The SQLite reference exercises legacy authentication. Other configurations need separate evidence.
3. For each branch, record the actor, initial state, input, permission and validation checks, result, durable changes and side effects in order. Cover denials, failures and what must stay unchanged. Preserve these rules through framework changes ([ADR 0001](../docs/adr/0001-port-ghost-source.md), [ADR 0004](../docs/adr/0004-preserve-ghost-behavior.md)). In the [publish trace](inventory/publish.md), web-only publication makes the post public without creating an email.

## Choose the target

Keep compatible code where it satisfies the ADRs. Identify the smallest operation that needs to change. Match it to the approved service and test the caller's contract at the boundary. Use [one publication](../docs/adr/0002-one-publication-per-deployment.md) per [Worker](../docs/adr/0012-deploy-one-worker.md). Resolve Admin, APIs, membership and media before the public theme fallback.

| Responsibility      | Target and checks                                                                                                                                                                                                                                                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editorial work      | [React and TanStack Start](../docs/adr/0011-port-admin-to-tanstack-start.md) with Query calling the [shared Admin API](../docs/adr/0013-use-the-admin-api-for-editorial-work.md). Compare controls, shortcuts and client errors. Keep [Koenig and Lexical](../docs/adr/0007-retain-koenig-and-lexical.md). Save, reopen and edit cards, then check rendered HTML separately. |
| Identity            | [Separate Better Auth instances](../docs/adr/0010-use-better-auth-for-staff-and-members.md) for staff and members. Keep permissions and entitlements in Ghostflare. Check session verification, same-email isolation and distinct staff and integration token permissions.                                                                                                   |
| Data                | [Drizzle and D1](../docs/adr/0006-start-with-drizzle-and-d1.md) behind repository functions. Check rollback, stale writes, filtered pagination and large post round trips before accepting a schema.                                                                                                                                                                         |
| Files and rendering | [R2 and Cloudflare Images](../docs/adr/0003-target-cloudflare-workers.md) for storage and transformations. Check validation, URLs and fresh reads. Activate [LiquidJS themes](../docs/adr/0009-render-themes-with-liquidjs.md) from R2 without redeploying. Handlebars themes require porting. Compare Source routing, metadata, pagination and access.                      |
| Public caching      | Use the [Cache API](../docs/adr/0003-target-cloudflare-workers.md) only for responses safe to share. Alternate members and anonymous readers in both orders with warm caches. Inspect raw HTML and JSON after tier changes and withdrawal across instances.                                                                                                                  |
| Deferred effects    | Use [Cron Triggers, Queues, Workflows and an external mail provider](../docs/adr/0003-target-cloudflare-workers.md) for schedules, jobs, long operations and delivery respectively. Check overlapping ticks, interrupted sends and retries against isolated providers. Count effects and verify recipients.                                                                  |

### When an operation may be unsupported

Identify where the operation runs. Separate browser and build dependencies from code the Worker executes. Reproduce the precise Worker operation with the workspace compatibility settings. Record the runtime, flags and outcome. The [local probe](inventory/README.md#local-worker-measurements) read and wrote scratch files but failed to create Ghost's image directory. Check R2 durability by reading the upload on a later request.

Use the [risk analysis](inventory/worker-risks.md) to select failure cases. If no approved target fits, a configuration is unavailable or a check cannot demonstrate the required guarantee, [record the gap](gaps.md) and leave that behavior open. Never silently omit an effect, widen access or add a second runtime.

## Classify the module

Start with one pinned path. Split mixed decisions by symbol or operation. Count the path once and account for every responsibility. Apply the first matching row to each unit using its proposed implementation. Confirm the decision against the actual change.

| Decision    | When it applies                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Retire**  | This unit has no target. For each behavior, link its new owner and check or an approved exception. If there is no applicable behavior, show why.       |
| **Reuse**   | Use the upstream implementation or artifact unchanged. Verify compatibility in its target environment.                                                 |
| **Adapt**   | Keep the upstream implementation with changes only to interfaces, types, imports or runtime dependencies. Check translated inputs, outputs and errors. |
| **Port**    | Re-express Ghost's rules or algorithm in new code. Map each upstream branch to a target branch and a check.                                            |
| **Replace** | A different mechanism takes over the operation. Name the substitute, its limits and the checks that establish equivalent behavior.                     |

In the [publish flow](inventory/publish.md#how-the-action-reaches-the-reader), **port** the contributor check in `Post.permissible` and **replace** the Knex configuration in `configure-knex.ts` with D1 binding setup. A caller can have a different classification from its dependencies. If evidence is missing, [flag the undecided unit](gaps.md) and leave its classification open.

## Verify before completion

Follow [ADR 0005](../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and the [testing decisions](../docs/specs/ghostflare-migration.md#testing-decisions).

1. Reuse upstream tests of observable behavior. Translate internal assertions into Vitest HTTP checks or Playwright workflows with matching fixtures, identities and viewports. Run unchanged clients with each publication's own credentials. Compare paths, parameters, filters, pagination, headers, status, bodies and errors. Check layout, interactions and subsequent reads.
2. Run on Ghost first. Explain any normalization of environment-specific values. [Alter a disposable result](../prompts/phase-4.md), confirm the intended failure, restore and rerun. Run the same check against Ghostflare.
3. Record expected and actual results on both sides without secrets. Separate baseline and environment failures from regressions and approved differences. Link evidence and independent review to source, dependencies, classification and target or retirement rationale in the [manifest](manifest.json). Claim [feature parity](../GLOSSARY.md#migration) only when applicable checks pass and every exception has documented approval.

### Preserve edits across transitions

Track the last Admin response, Koenig's initial serialization and the writer's edits separately. Loading a card can normalize its fields. On a status-only change, preserve the saved document. On a published post, save access changes independently and leave pending text for Update.

Before leaving a draft, previewing or publishing, wait for Koenig to put each uploaded URL in its card and save outstanding edits. After each wait, recheck for newer edits and use the latest acknowledged `updated_at`. Preserve local edits on collision, session expiry or failed background refresh. Keep checking permissions on every write. Exercise Back, links and shortcuts during pending work, then compare a fresh Admin read, reopened cards and rendered output. See the [editor regressions](examples.md#keep-the-last-edit-and-image).

Identify what each media URL serves before comparing bytes. Ghost can [optimize an upload](gaps.md#g04) without changing its dimensions. Test originals and processed variants separately.

### Recheck access after a write

Resolve access for each caller before deriving excerpts, metadata or API fields. Apply the same restrictions when the client omits `access`. Test shareable UUID previews separately from public slugs. Keep previews and personalized responses out of shared caches. Make old public entries unreachable when the post or active theme changes.

Before changing visibility or withdrawing a post, prove the old content is present on repeated reads. Revisit the same listing, permalink, Content API browse and slug URLs without clearing caches. Alternate anonymous and member sessions in both orders. Inspect raw bodies and the DOM for protected text and media URLs. Check another instance and distinguish confirmed hits from repeated requests. See the [access regressions](examples.md#change-access-with-warm-caches).

## Change a rule

Reproduce the failure and distinguish a local defect from a shared rule error. For repeated failures follow [ADR 0014 escalation](../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff). Propose the smallest correction with the failing case, governing ADR, affected modules and callers, and a regression check. Route changes to agreed behavior through [gap review](gaps.md). Update the rule and examples together. Have an independent reviewer reapply them. Rerun affected comparisons and refresh evidence. Keep pending rechecks in the [handoff](../prompts/session.md#finish-and-resume).
