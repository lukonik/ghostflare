# Render uploaded themes with LiquidJS

Administrators must be able to upload and activate a theme from Admin without redeploying the Worker. Use LiquidJS as the only theme engine and load templates from R2. This avoids generating JavaScript from newly uploaded templates during a request, a constraint of the standard Handlebars compiler on Workers.

## Consequences

Existing Handlebars themes require porting. Preserve reader-facing behavior, including routing, metadata, pagination and membership access, through Liquid equivalents.

Port [Source](https://github.com/TryGhost/Source) as the default theme. Use the version shipped with the [Ghost baseline](0005-verify-against-a-fixed-ghost-release.md) for Playwright comparisons. Render identical posts for anonymous readers and members at the same viewport sizes so that differences in layout and access are visible.
