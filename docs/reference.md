# Run the Ghost reference

Use Git, Node.js 24 or 26, and a running Docker engine with Linux containers and Compose v2.17+ or v5. Run these commands from the Ghostflare repository root with port 2368 free. The initial setup needs access to GitHub and Docker Hub. No pnpm installation is needed for the reference.

## Verify and check out the release

```sh
node reference/checkout.mjs
```

The script checks that GitHub's `v6.85.0` tag resolves to `a52d8d396e3f39618fc704244f0bf5e925f25dd5` per [ADR 0005](adr/0005-verify-against-a-fixed-ghost-release.md). It verifies the downloaded tag and HEAD before checking out the commit. On a repeat run it checks the existing tree without changing it. Stop on a mismatch and report both revisions.

The shallow clone at `upstream/ghost` is for inspecting source and tests. Git ignores it and pnpm only discovers packages under `apps/` and `packages/` per [ADR 0008](adr/0008-separate-upstream-from-the-workspace.md). The running publication uses the official Ghost 6.85.0 image pinned by digest in [compose.yaml](../reference/compose.yaml). Edits to the checkout have no effect on the container.

## Start and seed

```sh
docker compose -f reference/compose.yaml up -d --wait
```

On first start Ghost creates its development SQLite database, activates the bundled Source 1.7.7 theme and seeds a public post named **Coming soon**. The `ghostflare-reference_content` Docker volume keeps these files across restarts. The host port binds to loopback only. SMTP points at an unused port inside the container. Keep this publication for local tests with synthetic data.

## Smoke check

1. Open [Admin](http://127.0.0.1:2368/ghost/). A fresh volume shows the setup form. Leave it unsubmitted. No owner account is required.
2. Open [Coming soon](http://127.0.0.1:2368/coming-soon/). Check that the article begins “This is a brand new site”.
3. Run the HTTP check.

```sh
node reference/smoke.mjs
```

Expect HTTP 200 for Admin, the Source article and `/ghost/api/content/posts/slug/coming-soon/`. The script reads the publication's public Content API key from the article in memory. It checks the URL, slug, public visibility, heading and complete rendered post body. Success prints `Source and Content API agree` and the article URL.

## Stop and restart

```sh
docker compose -f reference/compose.yaml down
```

Repeat the start and smoke commands to reuse the same publication. For a separate clean run, stop the original first and add `-p ghostflare-reference-fresh` immediately after `docker compose` in both the start and stop commands. Choose a new project name each time you need an empty volume. This preserves earlier test data.
