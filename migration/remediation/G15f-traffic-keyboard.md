# G15f · Switch traffic metrics by keyboard

2 January 2027 · [#363](https://github.com/lukonik/ghostflare/issues/363) · Phase 8.5 · Requires #37 and #38 · [Open scope](../gaps.md#g15)

The [phone menu update](G15f-traffic-menu.md) now requires one compact selector on both sites. The original results below predate that change. The desktop activation difference remains open.

## What the comparison showed

The Owner opened Web traffic at 390 × 844 and 1280 × 900. Both sites displayed Last 30 days, October 20 through November 18, 2026 UTC. Local guest visits produced three unique visitors and seven views in range. Hovering November 16 gave one visitor or three views. Neither document overflowed horizontally.

| Interaction | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Phone entry | One menu button with three visitors | Two tabs with visitors selected |
| Enter, End, Escape | Total views focused in the menu. Dismissal returned focus to the button, three visitors and point one | No menu or cancellation path |
| Choose views, then visitors | Reopen, End and Enter gave seven and point three. Home and Enter in the reopened menu restored three and point one | The tab fallback reached both totals and points with arrows and Enter |
| Desktop ArrowRight | Focus and selection moved to seven views, point stayed one | Focus and selection moved to seven views, point changed to three |
| Desktop Enter, then ArrowLeft and Enter | Point three, then one | Point three, then one |

Ghost’s tab selection and click handler update different state. The [Worker graph](../../apps/worker/src/admin/analytics/index.tsx) uses tabs at both sizes. The phone fallback starts by focusing the first tab explicitly. It cannot demonstrate menu behavior. The strict comparison reports two differences, the missing phone selector and earlier desktop series change.

The paired initial, views and return states matched on counts and points. Desktop arrow captures showed the different plots. Only Ghost had menu and cancellation frames. Only the Worker used phone arrow navigation. Exact focus came from active-element checks. Spoken output, touch, tab order outside the graph, other reports and live providers remain untested.

## Reproduce

The [comparison](../../packages/parity/test/mobile-traffic-metrics.test.ts) follows [web-kpis.tsx](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx). Use the [workspace prerequisites](../../docs/workspace.md) with Chrome, disposable Ghost 6.85.0 and local D1. Leave ports 28360–28362 free for the scenario. Keep mail, provider traffic and browser access local. Use a sealed reference network, synthetic accounts and a private directory for results. Never publish raw output, captures or credentials.

Run from the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. After the reference sequence, run `pnpm build`, set `PARITY_WORKER=1` and repeat the sequence. Each command starts a fresh fixture. Inspect the expected failures individually.

```sh
pnpm parity test/mobile-traffic-metrics.test.ts --mode strict
pnpm parity test/mobile-traffic-metrics.test.ts --mode changed
pnpm parity test/mobile-traffic-metrics.test.ts --mode changed-chart
pnpm parity test/mobile-traffic-metrics.test.ts
pnpm parity test/publication-analytics.test.ts
```

A copied button count failed the phone control assertion. Replacing the plotted value with nine failed the views check at each width. The strict Worker run continued through Enter and return after reporting the desktop point difference. Strict mode requires the Ghost observations. The restored run separately checks the measured behavior of each site.

## Independent review

Independent review added the missing strict desktop assertion and separate viewport labels. Paired review confirmed the selected total and plotted value can differ. Menu cancellation was reachable only on Ghost. This comparison changes no production behavior and approves no exception.
