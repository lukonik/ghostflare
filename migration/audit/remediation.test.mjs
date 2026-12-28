import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { checkRemediation, laterAssignments } from "./remediation.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const saved = JSON.parse(read("../manifest.json"));
const published = new Set(
  [...read("evidence.md").matchAll(/parity\/test\/([\w-]+\.test\.ts)\)/g)].map((m) => m[1]),
);
const files = readdirSync(new URL("../../packages/parity/test/", import.meta.url)).filter((f) =>
  f.endsWith(".test.ts"),
);
const laterFindings = new Set([
  "G12j #47",
  "G12k #48",
  "G12k #106",
  "G15h #105",
  "G15h #108",
  "G15h #109",
  "G15h #110",
  "G15h #111",
  "G15h #112",
  "G15h #113",
  "G15h #114",
  "G15h #115",
  "G15h #116",
  "G15h #117",
  "G15h #118",
  "G15h #119",
  "G15i #107",
]);
const check = (modules = saved.modules, tests = files, later = laterFindings) =>
  checkRemediation(
    modules,
    tests,
    published,
    new Set([
      "G12g",
      "G01a",
      "G01b",
      "G03b",
      "G03d",
      "G03e",
      "G04d",
      "G05b",
      "G05f",
      "G06b",
      "G06c",
      "G08b",
      "G08f",
      "G12a",
      "G12b",
      "G12c",
      "G12d",
      "G15d",
      "G15e",
    ]),
    later,
  );

test("the register keeps both G12k assignments and rejects duplicate or unexpected tickets", () => {
  const register = read("../gaps.md");
  const parse = (text) => laterAssignments(text, new Set(["G12g"]));
  assert.deepEqual(parse(register), laterFindings);
  const entry = (n) => `\n**G12k · [#${n}](https://github.com/lukonik/ghostflare/issues/${n})`;
  assert.throws(() => parse(register + entry(48)), /G12k #48/);
  assert.throws(() => check(undefined, files, parse(register + entry(999))), /later assignments/);
  assert.throws(() => parse(entry(46).replace("G12k", "G12g")), /G12g #46/);
});

test("pending publication preserves the original scenarios, operations and files", () => {
  const modules = check();
  assert.equal(published.size, 66);
  assert.equal(modules.flatMap(({ work }) => work.operations ?? []).length, 359);
  assert.ok(modules.every(({ work }) => work.issues.every((n) => n >= 7 && n <= 43)));
});

test("an unassigned issue or misattributed operation fails independently", () => {
  const modules = structuredClone(saved.modules);
  const { work } = modules.find((m) => m.id === "ghost");
  work.issues = work.issues.filter((n) => n !== 46);
  assert.throws(() => check(modules), /assignment #46/);
  work.issues.push(46);
  const op = work.operations.find((o) => o.issues?.includes(46));
  op.issues = [19];
  assert.throws(() => check(modules), /Save private settings/);
  op.issues = [46];
  op.path = "ghost/package.json";
  assert.throws(() => check(modules), /Save private settings/);
});

test("the new comparison cannot replace a published test or hide another file", () => {
  const without = (name) => files.filter((file) => file !== name);
  assert.throws(() => check(undefined, without("private-site.test.ts")), /private-site/);
  assert.throws(() => check(undefined, without("settings-api.test.ts")), /published comparison/);
  assert.throws(() => check(undefined, [...files, "unassigned.test.ts"]), /published comparison/);
});

for (const [finding, issue, group, comparisons, count = 2] of [
  ["G12j", 47, "clients/admin", ["private-settings.test.ts", "private-preview.test.ts"]],
  ["G12k", 48, "ghost", ["private-reader.test.ts", "private-signup.test.ts"]],
  ["G01a", 49, "ghost", ["large-draft.test.ts"]],
  [
    "G01b",
    50,
    "ghost",
    ["editor-race.test.ts", "stale-relations.test.ts", "newsletter-rollback.test.ts"],
  ],
  ["G03d", 51, "koenig/kg-default-nodes", [], 1],
  ["G03d", 51, "koenig/kg-lexical-html-renderer", ["heading-api.test.ts"]],
  ["G03d", 51, "koenig/kg-utils", [], 1],
  ["G03d", 51, "koenig/koenig-lexical", ["heading-editor.test.ts"], 1],
  ["G03d", 51, "ghost", []],
  ["G05b", 52, "ghost", ["uploaded-archives.test.ts"], 3],
  ["G12a", 53, "ghost", ["content-protocol.test.ts"], 3],
  ["G12a", 53, "packages/api-framework", [], 1],
  ["G12a", 53, "packages/mw-error-handler", [], 1],
  ["G12b", 54, "ghost", ["content-search-index.test.ts", "search-index-limit.test.ts"], 3],
  ["G12b", 55, "ghost", ["content-newsletters.test.ts", "newsletter-limit.test.ts"], 3],
  ["G12b", 56, "ghost", ["content-recommendations.test.ts"], 5],
  ["G12b", 56, "packages/api-framework", [], 1],
  ["G12c", 57, "ghost", ["listing-options.test.ts"], 6],
  ["G12c", 57, "packages/api-framework", [], 2],
  ["G12c", 57, "clients/admin", [], 1],
  ["G12b", 58, "ghost", ["content-offers.test.ts"], 5],
  ["G04d", 59, "ghost", ["file-card-layout.test.ts"]],
  ["G04d", 60, "clients/admin-x-framework", []],
  ["G04d", 60, "koenig/koenig-lexical", ["media-cancellation.test.ts"]],
  ["G04d", 61, "clients/admin", [], 1],
  ["G04d", 61, "clients/admin-x-framework", [], 1],
  ["G04d", 61, "koenig/koenig-lexical", ["media-selection.test.ts"], 3],
  ["G06c", 62, "ghost", ["page-uuid.test.ts"], 3],
  ["G06c", 62, "packages/api-framework", [], 1],
  ["G06c", 63, "ghost", ["comment-post.test.ts"], 3],
  ["G06c", 63, "packages/api-framework", [], 1],
  ["G06c", 64, "ghost", ["report-uuid.test.ts"], 3],
  ["G12c", 65, "ghost", ["page-relations.test.ts"], 5],
  ["G12c", 65, "packages/api-framework", [], 2],
  ["G03d", 66, "koenig/kg-default-transforms", [], 1],
  ["G03d", 66, "koenig/koenig-lexical", ["list-editor.test.ts"], 1],
  ["G03d", 66, "koenig/kg-lexical-html-renderer", ["list-api.test.ts"]],
  ["G03d", 66, "ghost", [], 3],
  ["G03d", 67, "koenig/kg-default-transforms", [], 1],
  ["G03d", 67, "koenig/kg-default-nodes", [], 1],
  ["G03d", 67, "koenig/koenig-lexical", ["alignment-editor.test.ts"], 1],
  ["G03d", 67, "koenig/kg-lexical-html-renderer", ["alignment-api.test.ts"], 1],
  ["G03d", 67, "ghost", [], 5],
  ["G03d", 68, "koenig/kg-default-transforms", [], 1],
  ["G03d", 68, "koenig/koenig-lexical", ["paragraph-editor.test.ts"], 1],
  ["G03d", 68, "koenig/kg-lexical-html-renderer", ["paragraph-api.test.ts"], 2],
  ["G03d", 68, "ghost", [], 4],
  ["G03d", 69, "koenig/koenig-lexical", ["nested-list-editor.test.ts"], 1],
  ["G03d", 69, "koenig/kg-lexical-html-renderer", ["nested-list-api.test.ts"], 2],
  ["G03d", 69, "ghost", [], 3],
  ["G03b", 70, "clients/admin", ["stored-rendering-editor.test.ts"], 1],
  ["G03b", 70, "ghost", ["stored-rendering.test.ts"], 4],
  ["G03b", 71, "koenig/kg-converters", ["mobiledoc.test.ts"], 1],
  ["G03b", 71, "packages/admin-api-schema", [], 2],
  ["G03b", 71, "ghost", [], 4],
  ["G03b", 71, "koenig/kg-lexical-html-renderer", [], 1],
  ["G03b", 71, "clients/admin", ["mobiledoc-editor.test.ts"], 1],
  ["G03b", 71, "koenig/koenig-lexical", [], 1],
  ["G03b", 72, "koenig/kg-converters", ["mobiledoc-cards.test.ts"], 1],
  ["G03b", 72, "koenig/kg-default-nodes", [], 3],
  ["G03b", 72, "ghost", [], 2],
  ["G03b", 72, "clients/admin", ["mobiledoc-cards-editor.test.ts"], 1],
  ["G03b", 72, "koenig/koenig-lexical", [], 2],
  ["G01b", 73, "ghost", ["unchanged-draft.test.ts"], 4],
  ["G03b", 74, "koenig/kg-converters", ["mobiledoc-images.test.ts"], 1],
  ["G03b", 74, "koenig/kg-default-nodes", [], 3],
  ["G03b", 74, "ghost", [], 3],
  ["G03b", 74, "clients/admin", ["mobiledoc-images-editor.test.ts"], 1],
  ["G03b", 74, "koenig/koenig-lexical", [], 1],
  ["G03b", 75, "koenig/kg-converters", ["mobiledoc-callouts.test.ts"], 1],
  ["G03b", 75, "koenig/kg-default-nodes", [], 2],
  ["G03b", 75, "ghost", [], 3],
  ["G03b", 75, "clients/admin", ["mobiledoc-callouts-editor.test.ts"], 1],
  ["G03b", 75, "koenig/koenig-lexical", [], 1],
  ["G03b", 76, "koenig/kg-converters", ["mobiledoc-buttons.test.ts"], 1],
  ["G03b", 76, "koenig/kg-default-nodes", [], 3],
  ["G03b", 76, "ghost", [], 3],
  ["G03b", 76, "clients/admin", ["mobiledoc-buttons-editor.test.ts"], 1],
  ["G03b", 76, "koenig/koenig-lexical", [], 1],
  ["G03b", 77, "koenig/kg-converters", ["mobiledoc-files.test.ts"], 1],
  ["G03b", 77, "koenig/kg-default-nodes", [], 3],
  ["G03b", 77, "ghost", [], 3],
  ["G03b", 77, "clients/admin", ["mobiledoc-files-editor.test.ts"], 1],
  ["G03b", 77, "koenig/koenig-lexical", [], 1],
  ["G03b", 78, "koenig/kg-converters", ["mobiledoc-audio.test.ts"], 1],
  ["G03b", 78, "koenig/kg-default-nodes", [], 3],
  ["G03b", 78, "ghost", [], 4],
  ["G03b", 78, "clients/admin", ["mobiledoc-audio-editor.test.ts"], 1],
  ["G03b", 78, "koenig/koenig-lexical", [], 1],
  ["G03b", 79, "koenig/kg-converters", ["mobiledoc-video.test.ts"], 1],
  ["G03b", 79, "koenig/kg-default-nodes", [], 3],
  ["G03b", 79, "ghost", [], 4],
  ["G03b", 79, "clients/admin", ["mobiledoc-video-editor.test.ts"], 1],
  ["G03b", 79, "koenig/koenig-lexical", [], 1],
  ["G03b", 80, "koenig/kg-converters", ["mobiledoc-email.test.ts"], 1],
  ["G03b", 80, "koenig/kg-default-nodes", [], 3],
  ["G03b", 80, "ghost", [], 3],
  ["G03b", 80, "clients/admin", ["mobiledoc-email-editor.test.ts"], 1],
  ["G03b", 80, "koenig/koenig-lexical", [], 1],
  ["G03b", 81, "koenig/kg-converters", ["mobiledoc-email-cta.test.ts"], 1],
  ["G03b", 81, "koenig/kg-default-nodes", [], 4],
  ["G03b", 81, "ghost", [], 3],
  ["G03b", 81, "clients/admin", ["mobiledoc-email-cta-editor.test.ts"], 1],
  ["G03b", 81, "koenig/koenig-lexical", [], 1],
  [
    "G08b",
    82,
    "ghost",
    ["newsletter-preheaders.test.ts", "newsletter-preheader-delivery.test.ts"],
    3,
  ],
  ["G08b", 82, "koenig/kg-default-nodes", []],
  ["G03e", 83, "koenig/kg-default-nodes", ["newsletter-button-visibility.test.ts"], 4],
  ["G03e", 83, "ghost", [], 3],
  ["G08b", 84, "ghost", ["newsletter-paragraph-helpers.test.ts"], 4],
  ["G03e", 85, "koenig/kg-default-nodes", [], 1],
  ["G03e", 85, "ghost", ["preview-dividers.test.ts", "newsletter-dividers.test.ts"], 7],
  ["G03e", 86, "koenig/kg-default-nodes", [], 2],
  ["G06b", 86, "ghost", ["web-button-visibility.test.ts"], 10],
  ["G03e", 87, "koenig/kg-default-nodes", [], 2],
  ["G06b", 87, "ghost", [], 10],
  ["G03e", 88, "koenig/kg-default-nodes", [], 2],
  ["G06b", 88, "ghost", [], 11],
  ["G03e", 89, "koenig/kg-default-nodes", [], 2],
  ["G06b", 89, "ghost", [], 11],
  ["G03e", 90, "koenig/kg-default-nodes", [], 2],
  ["G06b", 90, "ghost", [], 11],
  ["G03e", 91, "koenig/kg-default-nodes", [], 3],
  ["G06b", 91, "ghost", [], 6],
  ["G03e", 92, "koenig/kg-default-nodes", [], 3],
  ["G06b", 92, "ghost", [], 12],
  ["G03e", 93, "koenig/kg-default-nodes", [], 3],
  ["G06b", 93, "ghost", [], 10],
  ["G03e", 94, "koenig/kg-default-nodes", [], 3],
  ["G06b", 94, "ghost", [], 10],
  ["G03e", 95, "koenig/kg-default-nodes", [], 3],
  ["G06b", 95, "ghost", [], 10],
  ["G03e", 96, "koenig/kg-default-nodes", [], 3],
  ["G06b", 96, "ghost", [], 10],
  ["G03e", 97, "koenig/kg-default-nodes", [], 3],
  ["G06b", 97, "ghost", [], 12],
  ["G03e", 98, "koenig/kg-default-nodes", [], 3],
  ["G06b", 98, "ghost", [], 11],
  ["G03e", 99, "koenig/kg-default-nodes", [], 3],
  ["G06b", 99, "ghost", [], 11],
  ["G03e", 100, "koenig/kg-default-nodes", [], 3],
  ["G06b", 100, "ghost", [], 11],
  ["G03e", 101, "koenig/kg-default-nodes", [], 2],
  ["G06b", 101, "ghost", [], 11],
  ["G12d", 102, "ghost", ["draft-slugs.test.ts"], 4],
  ["G12d", 103, "clients/admin", ["editor-draft-slugs.test.ts"], 2],
  ["G12d", 103, "clients/admin-x-framework", [], 1],
  ["G12d", 103, "ghost", ["title-only-drafts.test.ts"], 5],
  ["G03e", 104, "koenig/kg-default-nodes", [], 2],
  ["G06b", 104, "ghost", [], 7],
  ["G15h", 105, "clients/admin", ["subscription-access.test.ts"], 1],
  ["G15h", 105, "ghost", ["subscription-policy.test.ts"], 8],
  ["G12k", 106, "ghost", ["private-restricted.test.ts"], 2],
  ["G15i", 107, "clients/admin", ["default-access.test.ts", "default-drafts.test.ts"], 3],
  ["G15i", 107, "ghost", ["default-readers.test.ts"], 8],
  ["G15h", 108, "ghost", ["subscription-readers.test.ts"], 3],
  ["G15h", 108, "clients/portal", [], 5],
  ["G15h", 109, "ghost", [], 5],
  ["G15h", 110, "clients/admin", ["subscription-controls.test.ts"], 4],
  ["G15h", 110, "clients/portal", [], 1],
  ["G15h", 110, "ghost", ["subscription-controls-api.test.ts"], 4],
  ["G15h", 111, "clients/admin", [], 7],
  ["G15h", 111, "clients/admin-x-framework", [], 1],
  ["G15h", 111, "ghost", [], 1],
  ["G15h", 112, "clients/admin", ["newsletter-directory.test.ts"], 6],
  ["G15h", 112, "clients/admin-x-framework", [], 3],
  ["G15h", 112, "ghost", [], 1],
  ["G15h", 113, "clients/admin", [], 5],
  ["G15h", 114, "ghost", [], 4],
  ["G15h", 115, "ghost", [], 6],
  ["G15h", 116, "ghost", [], 4],
  ["G15h", 117, "ghost", [], 6],
  ["G15h", 118, "ghost", [], 6],
  ["G15h", 119, "ghost", [], 4],
  ["G08f", 120, "ghost", ["newsletter-test-send.test.ts"], 7],
  ["G15e", 121, "clients/admin", ["newsletter-editor-test.test.ts"], 4],
  ["G15e", 121, "clients/admin-x-framework", [], 1],
  ["G15e", 122, "clients/admin", ["newsletter-editor-subject.test.ts"], 5],
  ["G15e", 122, "clients/admin-x-framework", [], 1],
  ["G15e", 123, "clients/admin", ["newsletter-editor-refusals.test.ts"], 5],
  ["G15e", 123, "packages/admin-api-schema", [], 1],
  ["G15e", 123, "ghost", [], 1],
  ["G15e", 124, "clients/admin", ["newsletter-editor-test-refusals.test.ts"], 1],
  ["G15e", 124, "clients/admin-x-framework", [], 2],
  ["G15e", 124, "ghost", [], 1],
  ["G15e", 125, "clients/admin", ["newsletter-editor-test-audiences.test.ts"], 3],
  ["G15e", 125, "clients/admin-x-framework", [], 1],
  ["G15e", 125, "ghost", [], 2],
  ["G15e", 126, "clients/admin", [], 1],
  ["G15e", 126, "clients/admin-x-framework", [], 2],
  ["G15e", 126, "ghost", [], 1],
  ["G15e", 127, "clients/admin", ["newsletter-editor-share.test.ts"], 2],
  ["G15e", 128, "clients/admin", [], 3],
  ["G06b", 129, "ghost", ["preview-readers.test.ts"], 4],
  ["G05f", 130, "ghost", ["source-read-more.test.ts"], 3],
  ["G15d", 131, "clients/comments-ui", ["first-comment.test.ts"], 4],
  ["G15d", 132, "clients/comments-ui", ["discussion-prompts.test.ts"], 3],
  ["G15d", 133, "clients/comments-ui", ["saved-comment.test.ts"], 6],
  ["G15d", 134, "clients/comments-ui", ["edit-comment.test.ts"], 4],
  ["G15d", 135, "clients/comments-ui", ["comment-sorting.test.ts"], 5],
  ["G15d", 136, "clients/comments-ui", ["first-reply.test.ts"], 6],
  ["G15d", 137, "clients/comments-ui", ["nested-reply.test.ts"], 7],
  ["G15d", 138, "clients/comments-ui", ["permalink-reply.test.ts"], 6],
  ["G15d", 139, "clients/comments-ui", ["unavailable-comment.test.ts"], 6],
  ["G15d", 140, "clients/comments-ui", ["parent-link.test.ts"], 7],
  ["G15d", 141, "ghost", ["middle-reply.test.ts"], 4],
  ["G15d", 141, "clients/comments-ui", [], 4],
  ["G15d", 142, "clients/comments-ui", ["answer-fragment.test.ts"], 5],
  ["G15d", 143, "ghost", ["staff-replies.test.ts"], 5],
  ["G15d", 144, "clients/comments-ui", ["edit-answer.test.ts"], 4],
  ["G15d", 145, "clients/comments-ui", ["paged-answer.test.ts"], 5],
  ["G15d", 146, "clients/comments-ui", ["paged-question.test.ts"], 5],
  ["G15d", 147, "clients/comments-ui", ["linked-sorting.test.ts"], 4],
  ["G15d", 148, "clients/comments-ui", ["unloaded-fragment.test.ts"], 4],
  ["G15d", 149, "clients/comments-ui", [], 4],
  ["G15d", 150, "clients/comments-ui", ["linked-submission.test.ts"], 4],
  ["G15d", 151, "clients/comments-ui", ["unavailable-submission.test.ts"], 4],
  ["G15d", 152, "clients/comments-ui", ["submission-pagination.test.ts"], 5],
  ["G15d", 153, "clients/comments-ui", [], 5],
  ["G15d", 154, "clients/comments-ui", ["repeated-pagination.test.ts"], 4],
  ["G15d", 155, "clients/comments-ui", ["pending-sort.test.ts"], 5],
  ["G15d", 156, "clients/comments-ui", ["reply-reads.test.ts"], 5],
  ["G15d", 157, "clients/comments-ui", [], 5],
  ["G15d", 158, "clients/comments-ui", ["deep-replies.test.ts"], 7],
  ["G15d", 159, "clients/comments-ui", [], 5],
  ["G15d", 160, "clients/comments-ui", [], 7],
  ["G15d", 161, "clients/comments-ui", [], 6],
  ["G15d", 162, "clients/comments-ui", [], 6],
  ["G15d", 163, "clients/comments-ui", [], 6],
  ["G15d", 164, "clients/comments-ui", [], 6],
  ["G15d", 165, "clients/comments-ui", [], 5],
  ["G15d", 166, "clients/comments-ui", [], 6],
  ["G15d", 167, "clients/comments-ui", [], 5],
  ["G15d", 168, "clients/comments-ui", [], 6],
  ["G15d", 169, "clients/comments-ui", [], 5],
  ["G15d", 170, "clients/comments-ui", [], 5],
  ["G15d", 171, "clients/comments-ui", [], 5],
  ["G15d", 172, "clients/comments-ui", [], 5],
  ["G15d", 173, "clients/comments-ui", [], 6],
  ["G15d", 174, "clients/comments-ui", [], 5],
  ["G15d", 175, "clients/comments-ui", [], 5],
  ["G15d", 176, "clients/comments-ui", ["report-comment.test.ts"], 6],
  ["G15d", 177, "clients/comments-ui", ["suspended-report.test.ts"], 6],
  ["G15d", 178, "clients/admin", ["reported-answer.test.ts"], 6],
  ["G15d", 179, "clients/admin", ["report-details.test.ts"], 4],
  ["G15d", 179, "clients/admin-x-framework", [], 2],
  ["G15d", 179, "clients/shade", [], 2],
  ["G15d", 179, "ghost", [], 7],
  ["G15d", 180, "clients/admin", ["admin-thread.test.ts"], 7],
  ["G15d", 180, "clients/admin-x-framework", [], 3],
  ["G15d", 180, "clients/shade", [], 2],
  ["G15d", 180, "ghost", [], 4],
  ["G15d", 181, "clients/admin", ["admin-context.test.ts"], 6],
  ["G15d", 181, "clients/admin-x-framework", [], 3],
  ["G15d", 181, "clients/shade", [], 1],
  ["G15d", 181, "ghost", [], 4],
  ["G15d", 182, "clients/admin", ["admin-panel.test.ts"], 5],
  ["G15d", 182, "clients/admin-x-framework", [], 2],
  ["G15d", 182, "clients/shade", [], 1],
  ["G15d", 182, "ghost", [], 4],
  ["G15d", 183, "clients/admin", ["view-on-post.test.ts"], 3],
  ["G15d", 183, "clients/shade", [], 2],
  ["G15d", 183, "clients/comments-ui", [], 6],
  ["G15d", 183, "ghost", [], 3],
  ["G15d", 184, "clients/admin", [], 2],
  ["G15d", 184, "clients/comments-ui", ["source-moderation.test.ts"], 6],
  ["G15d", 184, "ghost", [], 6],
  ["G15d", 185, "clients/admin", [], 2],
  ["G15d", 185, "clients/comments-ui", [], 5],
  ["G15d", 185, "ghost", [], 5],
  ["G15d", 186, "clients/admin", ["view-in-admin.test.ts"], 6],
  ["G15d", 186, "clients/admin-x-framework", [], 2],
  ["G15d", 186, "clients/comments-ui", [], 1],
  ["G15d", 186, "clients/shade", [], 1],
  ["G15d", 186, "ghost", [], 5],
  ["G15d", 187, "clients/admin", [], 5],
  ["G15d", 187, "clients/admin-x-framework", [], 2],
  ["G15d", 187, "clients/comments-ui", [], 2],
  ["G15d", 187, "clients/shade", [], 1],
  ["G15d", 187, "ghost", [], 4],
  ["G15d", 188, "clients/admin", [], 7],
  ["G15d", 188, "clients/admin-x-framework", [], 2],
  ["G15d", 188, "clients/comments-ui", [], 2],
  ["G15d", 188, "clients/shade", [], 2],
  ["G15d", 188, "ghost", [], 4],
  ["G15d", 189, "clients/admin", [], 5],
  ["G15d", 189, "clients/admin-x-framework", [], 3],
  ["G15d", 189, "clients/comments-ui", [], 5],
  ["G15d", 189, "clients/shade", [], 1],
  ["G15d", 189, "ghost", [], 4],
  ["G15d", 190, "clients/admin", [], 2],
  ["G15d", 190, "clients/admin-x-framework", [], 2],
  ["G15d", 190, "clients/comments-ui", [], 6],
  ["G15d", 190, "ghost", [], 5],
  ["G15d", 191, "clients/comments-ui", [], 7],
  ["G15d", 191, "ghost", [], 5],
  ["G15d", 192, "clients/comments-ui", [], 5],
  ["G15d", 192, "ghost", [], 5],
  ["G15d", 193, "clients/comments-ui", [], 7],
  ["G15d", 193, "ghost", [], 5],
  ["G15d", 194, "clients/comments-ui", ["hidden-questions.test.ts"], 6],
  ["G15d", 194, "ghost", [], 5],
  ["G15d", 195, "clients/comments-ui", ["pin-question.test.ts"], 6],
  ["G15d", 195, "ghost", [], 6],
  ["G15d", 196, "clients/comments-ui", [], 6],
  ["G15d", 196, "ghost", [], 6],
  ["G15d", 197, "clients/comments-ui", [], 6],
  ["G15d", 197, "ghost", [], 6],
  ["G15d", 198, "clients/comments-ui", [], 6],
  ["G15d", 198, "ghost", [], 6],
  ["G15d", 199, "clients/comments-ui", [], 7],
  ["G15d", 199, "ghost", [], 5],
  ["G15d", 200, "clients/comments-ui", [], 6],
  ["G15d", 200, "ghost", [], 6],
  ["G15d", 201, "clients/comments-ui", [], 7],
  ["G15d", 201, "ghost", [], 6],
  ["G15d", 202, "clients/comments-ui", [], 8],
  ["G15d", 202, "ghost", [], 7],
  ["G15d", 203, "clients/comments-ui", ["hidden-only-answer.test.ts"], 7],
  ["G15d", 203, "ghost", [], 7],
]) {
  test(`${finding} checks the assignment, operations and comparison files for ${group} #${issue}`, () => {
    const pair = finding + " #" + issue;
    if (laterFindings.has(pair)) {
      const later = new Set(laterFindings);
      later.delete(pair);
      assert.throws(() => check(undefined, files, later), new RegExp("Missing assignment " + pair));
      later.add(finding + " #46");
      assert.throws(() => check(undefined, files, later), new RegExp("Missing assignment " + pair));
    }
    const modules = structuredClone(saved.modules);
    const { work } = modules.find((m) => m.id === group);
    work.issues = work.issues.filter((n) => n !== issue);
    assert.throws(() => check(modules), new RegExp("assignment #" + issue));
    work.issues.push(issue);
    const operations = work.operations.filter((op) => op.issues?.includes(issue));
    assert.equal(operations.length, count);
    for (const op of operations) {
      const { path } = op;
      op.issues = [46];
      assert.throws(() => check(modules), new RegExp(RegExp.escape(op.operation)));
      op.issues = [issue];
      op.path = group + "/package.json";
      assert.throws(() => check(modules), new RegExp(RegExp.escape(op.operation)));
      op.path = path;
    }
    for (const name of comparisons) {
      assert.throws(
        () =>
          check(
            modules,
            files.filter((file) => file !== name),
          ),
        new RegExp(name),
      );
    }
  });
}
