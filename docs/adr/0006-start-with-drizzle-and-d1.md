# Use Drizzle with one D1 database per publication

Cloudflare D1 keeps relational storage alongside the Worker and fits the single-publication deployment model. Use Drizzle and keep D1-specific queries and migrations in the database package so we can add PostgreSQL and other databases later. D1 is the only database targeted by this phase.

## Consequences

Keep SQL dialect details behind repository functions from the start. Validate Ghost's transaction requirements, queries and largest post records against D1 before finalizing the schema. Future database support will require testing dialect-specific behavior and migrations.
