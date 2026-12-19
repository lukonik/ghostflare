# Ghostflare

When the user sends a migration prompt filename by itself (with or without an `@`), treat it as a request to **execute** that prompt in this checkout. Resolve a bare filename such as `phase-0.md` under [prompts](prompts/README.md). Read the selected file and follow its linked session procedure. If the user asks to review, explain or edit a prompt, do only that.

Only [next.md](prompts/next.md) and the ten numbered phase prompts start migration work. Reading the documentation or encountering a prompt link during other work never starts another phase. Preserve this routing when adding project instructions in Phase 0.
