# Deploy one Worker per publication

Keep Admin, the Admin and Content APIs, membership routes, media delivery and LiquidJS rendering in one deployable Worker. A single deployment simplifies self-hosting and local development at the cost of releasing those modules together. Keep the modules separate internally so a measured platform limit can justify splitting them later.

## Consequences

Route API, Admin, membership and media requests before falling back to the public theme. The single Worker still uses the [managed services](0003-target-cloudflare-workers.md) needed by each feature.
