# Web traffic on a phone

2 January 2027 · [#377](https://github.com/lukonik/ghostflare/issues/377) · [G15f](../gaps.md#g15) · Requires [#363](G15f-traffic-keyboard.md) through #37 and #38

**A phone user can now switch metrics, cancel a choice and return to the same trigger by keyboard.** The [original Worker](G15f-traffic-keyboard.md) offered two tabs on the phone. Both the original and current desktop tabs update the chart on an arrow key.

The [pinned WebKPIs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx) keeps the chart metric in component state. The desktop tab list also has its own selection. Its click handler changes the series. The [Worker graph](../../apps/worker/src/admin/analytics/index.tsx) shares a selection between the tabs, the [phone menu](../../apps/worker/src/admin/analytics/traffic-metric-menu.tsx) and the plot. Only the publication uses the menu below 640 pixels. The post report keeps tabs.

## Observations

The [paired check](../../packages/parity/test/mobile-traffic-metrics.test.ts) used an Owner with three unique visitors and seven views in Last 30 days, October 20 to November 18, 2026 UTC. November 16 had one visitor and three views. The provider saw the same date range. The tooltip supplied the point independently of the label and total.

| Interaction | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Enter at 390 × 844, End, Escape | Total views focused in the menu. Back on the collapsed trigger with three visitors and point one | Same |
| Reopen, End, Enter | Seven views and point three, trigger focused | Same |
| Resize to 639 pixels | One trigger with seven views and point three | Same |
| Resize to 640, then 1280 × 900 | Two tabs. Unique visitors selected with total three while the plot still showed three views | Two tabs. Total views stayed selected with seven and point three |
| Return to 390, open, Home, Enter | Seven views before the choice, then three visitors and point one. Focus returned | Same |
| ArrowRight on fresh desktop tabs | Selection moved to views, point one until Enter | Selection moved to views, point three immediately |
| Enter, ArrowLeft and Enter | Point three, then one | Same |

Both menus opened below the trigger with the trailing edges aligned. The test checks both item labels, active element on keyboard transitions, dismissal, date control and absence of document overflow. A viewport change alone makes no focus assertion.

## Reproduce

Use the [workspace](../../docs/workspace.md), a sealed Ghost 6.85.0 network with a local mailbox and analytics collector, Chrome and disposable Worker bindings. Reserve 28360–28362 and the four reporting fixtures starting at 2570, 2574, 2578 and 2582. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Set `PARITY_CAPTURE` to a private folder. Run each step on Ghost, run `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/mobile-traffic-metrics.test.ts --mode strict
pnpm parity test/mobile-traffic-metrics.test.ts --mode changed
pnpm parity test/mobile-traffic-metrics.test.ts --mode changed-chart
pnpm parity test/mobile-traffic-metrics.test.ts
pnpm parity test/publication-analytics.test.ts
~~~

The changed button count failed the phone control check. The changed views point failed once on the phone and once on desktop. The restored comparison and all four reporting controls covered the range and post views, access limits, outages, empty periods and missing configuration.

## Review and limits

Independent review added explicit strict comparisons for the selected desktop tab at 640 and 1280. Both sites require the same phone behavior in both modes. Strict Worker results retain the two resize differences and the original ArrowRight point difference. Ordinary mode checks the measured states and requires the Worker label and plot to agree. Neither desktop difference has an approved exception.

Independent visual review compared thirteen paired scenes. The phone trigger, menu position, counts, plotted points and return states agreed. The Worker showed a heavier focus outline after cancellation and selection. At 640 and 1280 only Ghost underlined visitors while still plotting views. The desktop arrow pair also showed the different daily points. Filter controls, date presentation, online indicator, tooltip and spacing differed. Keyboard focus was verified in the browser.

Spoken output, touch, other reports and live collection remain outside this check.
