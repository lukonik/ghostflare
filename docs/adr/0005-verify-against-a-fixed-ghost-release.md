# Verify each feature against a fixed Ghost release

Use [Ghost v6.85.0](https://github.com/TryGhost/Ghost/releases/tag/v6.85.0) at commit `a52d8d396e3f39618fc704244f0bf5e925f25dd5` as the baseline. Pinning one release keeps upstream changes from shifting the expected results mid-migration. Evaluate later releases separately.

## Consequences

Build a Codex workflow for Ghostflare that runs equivalent scenarios against both applications. Reuse upstream tests where possible, use Vitest for automated logic and API checks, and use Playwright for browser interactions and visual comparisons. A feature is complete when its checks pass and every intentional difference is documented.

The first pilot follows a staff member signing in, drafting a post in Koenig, uploading an image to R2, publishing and unpublishing. Compare the Content API and rendered site at each stage. Repeat with a members-only post and alternate member and anonymous requests to catch leaks through cached responses.
