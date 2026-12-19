# Port Ghost from its source code

We want Ghost's full feature set over time. We will migrate the upstream implementation and use its behavior to evaluate the port. Starting from a feature list alone would make it easy to miss rules and edge cases that Ghost already handles.

Keep unrelated features and product redesigns out of the port so reviewers can distinguish regressions from deliberate changes. Record agreed exceptions such as the [change of theme engine](0009-render-themes-with-liquidjs.md). Importing an existing publication is a separate project outside the current scope.
