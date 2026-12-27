# G15d · Joining a discussion on Source

27 December 2026 · [#132](https://github.com/lukonik/ghostflare/issues/132) · [Shared comparison](../../packages/parity/test/discussion-prompts.test.ts) · [G15](../gaps.md#g15)

**Guests can open signup and sign-in from the keyboard.** Under Paid-members only, a free reader can open the plans screen. On the earlier Worker, Space on the signup link left the reader on the article. Ghost opened signup. The Worker now uses buttons and the Source Portal handler.

## Public article comparison

The Owner published Harbor notes and one related article on each disposable site. Chrome loaded local Comments UI 1.6.0 and Portal 2.72.0 on Ghost 6.85.0 with SQLite. The built Worker ran against local D1. Each site issued its own identifiers and captured one synthetic reader sign-in locally. No payment provider was configured. The post stayed public. The Owner changed **Who can comment on posts?** without restricting who could subscribe.

The Owner selected All members and then Paid-members only. The free reader posted once after the Owner restored All members. Both checks ran again with that comment in place. A guest opened the public article at 1280 × 800 and 390 × 844 under both policies. The signed-in free reader also visited at both widths under Paid-members only. Each visit started from a fresh article load for each action.

| Check | Ghost and corrected Worker |
| --- | --- |
| Start with no comments | **Start the conversation** in 24px type at weight 600. The count reads 0 comments. |
| Read after the first post | **Join the discussion** at weight 700. The count reads 1 comment. The original paragraph and the subscriber’s question remain visible. |
| Guest under All members | “Become a member of Ferry journal to start commenting.” The publication name is semibold. |
| Guest under Paid-members only | “Become a paid member of Ferry journal to start commenting.” Both guest views offer **Sign up now** and **Sign in**. |
| Free subscriber under Paid-members only | The same paid invitation offers **Upgrade now** alone. There is no sign-in prompt or composer. |
| Keyboard | Starting on the primary button, Tab focuses Sign in for guests. Enter opens `#/portal/signin` with Email and Continue. Tab then Shift+Tab returns to the primary button with visible focus. Space opens `#/portal/signup` with Name, Email and Sign up, or `#/portal/account/plans` with Choose a plan and “Sorry, no paid plans are available.” |
| Posting rights | Four guest writes returned 401. Two free reader writes under Paid-members only returned 403. Only the permitted write under All members returned 201. Fresh reads at each step found zero comments or the same single ID and HTML. The guest stayed signed out and the subscriber remained free. |

Each site passed 12 layout checks and 20 keyboard journeys. Guests opened signup eight times and sign-in eight times. The free subscriber opened plans four times. No Portal form was submitted during the journeys.

| Measurement in CSS pixels | 1280 | 390 |
| --- | ---: | ---: |
| Discussion top to invitation heading | 104 | 85 |
| Discussion top to primary button | 200.75 | 206.5 |
| Primary button height | 43 | 43 |
| Guest prompt height | 254.25 | 247 |
| Free reader prompt height | 231.75 | 224.5 |
| Paragraph end to discussion | 48 | 48 |
| Discussion end to Read more | 120 | 120 |

## Sources and review

The [Batch 86 handoff](https://github.com/lukonik/ghostflare/blob/6aa93f9/migration/sessions/phase-8.5.md#resume), [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [stories 15, 17 and 21](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) govern this comparison. Verified #31, #32, #36, #108 and #130 before assignment.

- Pinned [Content](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx) selects a composer, disabled notice or invitation. [CTABox](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx) uses the comment count for the heading, the empty list for its weight and reader status for the actions. See the [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/cta.test.ts).
- On [6aa93f9](https://github.com/lukonik/ghostflare/commit/6aa93f9), signup was a 40px link, the empty heading had weight 700 and the publication name used 16px type at weight 700. The reference uses 16.5px at weight 600 for the name. The [Worker discussion](../../apps/worker/src/source/comments.js) retains the subscriber composer and disabled notice, uses the [Source Portal handler](../../apps/worker/src/source/source.js) and focuses the primary button for existing guest action shortcuts. [Styles](../../apps/worker/src/source/comments.css) follow the width of the article column.
- Independent code review found a 640px cap on the desktop explanation. The new assertion failed against Ghost’s 656px expectation. Removing the cap restored the width. Review also prompted pathname and return checks. The first attempt expected Back to dismiss the Ghost popup. The hash cleared, but the popup body remained visible for ten seconds. The revised comparison checks the separate paths and uses **Close popup** on Ghost after Back. Both sites returned to the article with the original body and discussion. Independent reinspection cleared the changes.

## Review and limits

The visual reviewer compared all 20 focused prompt pairs and four Portal pairs, then six refreshed prompt pairs after the width correction. Wording, wrapping, controls and keyboard focus agreed. The primary button appeared about a pixel higher in some Worker captures. The measured offsets within the discussion agreed. Centering sections of different heights also changed the full-page scroll position.

- **Saved comment.** With one comment the Worker’s discussion was about 11–17px taller. In `paid-free-one-390-upgrade` it measured 432.4375px against Ghost’s 418px. Ghost showed an ellipsis menu where the Worker exposed Edit and Delete inline. Compare [row controls and the author menu](../gaps.md#g15) separately. The subscriber’s [whitespace refusal decision](G15d-first-comment.md#whitespace-refusal) remains open on #131.
- **Portal.** Ghost overlays the article. The Worker opens `/members/portal/` with the same action hash. Back on the Worker returned directly to the article. Ghost needed the extra dismissal described above. The Worker’s no-plans view includes Contact support and its forms differ in field spacing, email label or placeholder. See [Portal](../../apps/worker/src/members/portal.tsx) and [account plans](../../apps/worker/src/members/account.tsx). Keep the modal presentation, navigation and form differences open. The test records the extra support link explicitly.
- **Unverified here.** Reply popups, profile editing, rich text, assistive technology, other browser engines, live policy changes without reloading, custom themes, non-default colors, draft controls, footer spacing, billing and notifications. No new exception.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [prompt comparison](../../packages/parity/README.md#compare-discussion-prompts). Both sites caught the substituted signup destination at the first desktop upgrade. Restored runs passed. From the repository root, repeat the adjacent comparisons and coverage checks with the same local prerequisites.

```powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/source-read-more.test.ts test/comment-access.test.ts test/comment-post.test.ts test/comments-api.test.ts test/comments-browser.test.ts test/first-comment.test.ts test/related-posts.test.ts test/tier-access.test.ts test/preview-readers.test.ts test/restricted.test.ts test/member-preferences.test.ts test/source-api.test.ts test/themes.test.ts test/source-settings.test.ts test/source-design.test.ts test/member-portal.test.ts test/subscription-readers.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Both sites passed 20 shared adjacent cases, covering discussion access and moderation, the subscriber composer, restricted bodies, related cards, subscription policies and Portal. The Worker also passed three cases for stale Portal controls, the newsletter directory and Source design. The final Worker build passed the prompt, Read more, first comment and moderation comparisons again. All 25 content observations agreed.

The pin, reference smoke check, frozen install, build, typecheck, lint, formatting, 188 database tests, 130 Worker tests and 217 migration checks passed. Vite warned about large chunks. The [warm-cache verification](G05f-read-more.md#worker-preview-startup) passed at the default timeout. Inventory covered 10,202 paths in 69 groups. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation now adds 625 operations and 89 files, including three operations and one comparison here. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.
