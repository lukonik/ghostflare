# Lexical paragraphs and cards in the host suite

[Phase 8.5 · #260](https://github.com/lukonik/ghostflare/issues/260) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The [host tests](../../packages/parity/host/test/lexical.test.ts) port the selected [paragraph and card cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L59-L78). The [local builder](../../packages/parity/host/lexical.ts) accepts controlled paragraph text in place of random output. This keeps the [publication fixture](../../packages/database/test/content.ts) and its extended text nodes independent.

## Reproduce

Verify the [workspace](../../docs/workspace.md) and [pin](../../docs/reference.md) first. On Node 26.15.0 read the pinned [Lexical builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/lexical.ts) into memory. Remove the import lines and export keywords, apply stripTypeScriptTypes and evaluate in a fresh Node vm context. Return buildLexicalParagraph and buildLexical from that context. Pass a counting function as faker.lorem.paragraphs and a separate copy to the local builder. Return First., Second. and Third. separated by blank lines. Compare the JSON strings before parsing and compare error messages for no-such-card. Use fresh inputs for a second pass and change the last line of the supplied text.

~~~powershell
try {
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  $env:TEST_WORKERS_COUNT = '1'
  foreach ($mode in 'changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
  }
  foreach ($count in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $count
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT, Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

Both direct comparisons agreed on serialized key order, values, call counts and errors. The restored tests compare complete parsed documents.

| Input | Pinned and local result |
| --- | --- |
| Hello | One left-to-right paragraph with one normal text child. Root, paragraph and text versions are 1. Detail and format are zero on the text node and style is empty. |
| No cards | One generator call with 3. One paragraph keeps the returned string including both blank lines. |
| Header or red transistor | Full header version 2 or transistor version 1 with accent #FF0000 between Before and After paragraphs. |
| Header, transistor with visibility override, default transistor | Nine children. The override replaces visibility, removing the earlier email segment. The next default and a fresh document retain the original web and email values. |
| Unknown name as a string or object key | Both raise the same registration error without a generator call. |

Changing Before transistor to Changed in a copy fails just the marker test. The original stays intact. Each of the five earlier controls also produces one failure with 39 passes. All 40 tests across six files pass at both restored limits. With 16 CPUs, 32 GiB total and 3 GiB constrained in the [host discovery probe](G18c-tag-builder.md), full and half shares followed by explicit counts 1 and 2.9 give limits 4, 2, 1 and 2. Publication discovery remains serial and separate.

## Review and limits

Independent review restored first-entry destructuring from the pin. The separate reference probe needed an array copy across vm contexts. Neither change masks a serialized difference. Keep malformed inputs, other cards, Faker distribution, post generation, the editor, persistence, conversion and rendering open. No runtime dependency on the pin or new package.
