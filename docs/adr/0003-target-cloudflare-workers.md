# Target Cloudflare Workers

Cloudflare Workers is the sole deployment target for the current port. We can use Cloudflare services such as R2 directly and avoid maintaining a second runtime, storage adapters and a separate deployment test matrix for Node.js.

## Service choices

Introduce each service when the corresponding feature is ported.

| Responsibility | Service |
| --- | --- |
| Relational data | D1 through Drizzle |
| Media, files and themes | R2 |
| Background jobs | Queues |
| Scheduled publishing | Cron Triggers |
| Long-running operations | Workflows |
| Public content caching | Cache API |
| Image transformations | Cloudflare Images |
| Email delivery | External provider, initially |
