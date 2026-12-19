# Phase 7 — Migration batches

**Scope** Issues #18–43, listed below.

Execute one dependency-ready batch. Follow the [session procedure](session.md). Reuse this prompt for subsequent batches.

1. Reconcile the latest batch handoff and manifest with the live issue states. Select the lowest-numbered eligible issue first. Include additional eligible issues only where changes and fixtures are independent and the batch can be reviewed together.
2. For each selected issue, trace the upstream behavior, port it through the affected layers and verify its acceptance criteria on equivalent fixtures. Use controlled test providers for mail, billing and webhooks.
3. Review the integrated batch. Record changed modules, classification, differences and proof in the manifest. Preserve evidence from prior batches and report work still blocked by dependencies.

**Batch complete when** each selected ticket has a verified result or a precise outstanding blocker. End the session after this batch. Return `@prompts/phase-7.md` while any assigned issue remains unfinished. Return `@prompts/phase-8.md` only when all 26 are verified.

## Batch backlog

- [#18](https://github.com/lukonik/ghostflare/issues/18) Manage editorial roles
- [#19](https://github.com/lukonik/ghostflare/issues/19) Manage publication settings and navigation
- [#20](https://github.com/lukonik/ghostflare/issues/20) Publish a standalone page
- [#21](https://github.com/lukonik/ghostflare/issues/21) Organize posts by tag
- [#22](https://github.com/lukonik/ghostflare/issues/22) Publish author profiles and bylines
- [#23](https://github.com/lukonik/ghostflare/issues/23) Schedule and cancel a publication
- [#24](https://github.com/lukonik/ghostflare/issues/24) Round-trip rich editor cards
- [#25](https://github.com/lukonik/ghostflare/issues/25) Deliver responsive images
- [#26](https://github.com/lukonik/ghostflare/issues/26) Publish downloadable files and embedded media
- [#27](https://github.com/lukonik/ghostflare/issues/27) Browse paginated Source archives
- [#28](https://github.com/lukonik/ghostflare/issues/28) Use Liquid data queries and reusable layouts
- [#29](https://github.com/lukonik/ghostflare/issues/29) Complete Source settings and metadata
- [#30](https://github.com/lukonik/ghostflare/issues/30) Check Admin interaction parity
- [#31](https://github.com/lukonik/ghostflare/issues/31) Manage a member profile and subscriptions
- [#32](https://github.com/lukonik/ghostflare/issues/32) Manage paid tiers and access
- [#33](https://github.com/lukonik/ghostflare/issues/33) Reflect billing changes in membership
- [#34](https://github.com/lukonik/ghostflare/issues/34) Select and preview a newsletter audience
- [#35](https://github.com/lukonik/ghostflare/issues/35) Deliver a newsletter through a controlled provider
- [#36](https://github.com/lukonik/ghostflare/issues/36) Participate in and moderate comments
- [#37](https://github.com/lukonik/ghostflare/issues/37) Compare publication analytics
- [#38](https://github.com/lukonik/ghostflare/issues/38) Report newsletter performance
- [#39](https://github.com/lukonik/ghostflare/issues/39) Query content with an unchanged Ghost client
- [#40](https://github.com/lukonik/ghostflare/issues/40) Authenticate integrations and staff tokens
- [#41](https://github.com/lukonik/ghostflare/issues/41) Edit posts with an unchanged Admin API client
- [#42](https://github.com/lukonik/ghostflare/issues/42) Deliver publication webhooks
- [#43](https://github.com/lukonik/ghostflare/issues/43) Rehearse a self-hosted installation
