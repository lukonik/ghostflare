# Ghostflare

When the user sends a migration prompt filename by itself (with or without an `@`), treat it as a request to **execute** that prompt in this checkout. Resolve a bare filename such as `phase-0.md` under [prompts](prompts/README.md). Read the selected file and follow its linked session procedure. If the user asks to review, explain or edit a prompt, do only that.

Only [next.md](prompts/next.md) and the ten numbered phase prompts start migration work. Reading the documentation or encountering a prompt link during other work never starts another phase. Preserve this routing when adding project instructions in Phase 0.

## Working in this checkout

- For a migration session, follow the [session procedure](prompts/session.md). Reconcile the latest [handoff](migration/sessions/), live blockers and evidence on main. Preserve earlier results when updating a report. Use the rulebook and manifest once available.
- Run the [Worker checks](docs/workspace.md) from the repository root. Keep the [Ghost reference](docs/reference.md) independent. Treat `upstream/ghost` as read-only and keep checkout contents, local data, credentials and account details out of commits and evidence.
- Use the roles and escalation path in [ADR 0014](docs/adr/0014-track-and-verify-the-port.md). Assign review to someone who did not implement the change. The read-only reviewer reports findings and unchecked behavior. The orchestrator owns integration and tracker updates.
- Check which roles loaded in the current client. In Codex CLI, inspect the `agent_type` description for `spawn_agent` in `codex debug prompt-input` locally. Compare the models and efforts with ADR 0014. Keep the raw prompt private.
- When named roles are unavailable, start a fresh context with the matching [role instructions](.codex/agents/), model and effort. Report the fallback and any skipped checks in the handoff.
