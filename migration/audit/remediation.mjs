import assert from "node:assert/strict";

// New assignments have no work SHA or completion comment until publication.
// Keep them separate from the 37 published scenarios in evidence.md.
const assignments = [
  {
    issue: 46,
    finding: "G12g",
    group: "ghost",
    tests: ["private-site.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Save private settings and regenerate the site access code",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Store private settings and the publication feed identifier",
      ],
      [
        "ghost/core/shared/private-site-access/index.js",
        "Grant and verify private publication access",
      ],
      [
        "ghost/core/frontend/apps/private-blogging/lib/middleware.js",
        "Gate navigation and private feeds",
      ],
      [
        "ghost/core/server/web/comments/routes.js",
        "Authorize private discussion reads and set count cache policy",
      ],
    ],
  },
  {
    issue: 47,
    finding: "G12j",
    group: "clients/admin",
    tests: ["private-settings.test.ts", "private-preview.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/membership/access.tsx",
        "Set site visibility, manage the access code and link the private feed",
      ],
      [
        "clients/admin/src/hooks/use-private-site-login.ts",
        "Sign staff into the private frontend once per Admin load",
      ],
    ],
  },
  {
    issue: 48,
    finding: "G12k",
    group: "ghost",
    tests: ["private-reader.test.ts", "private-signup.test.ts"],
    operations: [
      [
        "ghost/core/frontend/apps/private-blogging/lib/views/private.hbs",
        "Choose the private reader form when self-signup is enabled",
      ],
      [
        "ghost/core/frontend/public/private.js",
        "Handle private signup feedback and access dialog interactions",
      ],
    ],
  },
  {
    issue: 49,
    finding: "G01a",
    group: "ghost",
    tests: ["large-draft.test.ts"],
    operations: [
      ["ghost/core/server/data/schema/schema.ts", "Store and reopen large Lexical and HTML pairs"],
      [
        "ghost/core/server/services/posts/posts-service.js",
        "Roll back a large edit and its tag assignment",
      ],
    ],
  },
  {
    issue: 50,
    finding: "G01b",
    group: "ghost",
    tests: ["editor-race.test.ts", "stale-relations.test.ts", "newsletter-rollback.test.ts"],
    operations: [
      [
        "ghost/core/server/models/base/bookshelf.js",
        "Guard concurrent post edits and recognize unchanged tag and author assignments",
      ],
      [
        "ghost/core/server/services/posts/posts-service.js",
        "Roll back the publication when creating its email fails",
      ],
    ],
  },
  {
    issue: 51,
    finding: "G03d",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/ExtendedHeadingNode.ts",
        "Reopen and serialize extended headings in Koenig",
      ],
    ],
  },
  {
    issue: 51,
    finding: "G03d",
    group: "koenig/kg-lexical-html-renderer",
    tests: ["heading-api.test.ts"],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/transformers/element/heading.ts",
        "Render standard and extended heading tags and inline labels",
      ],
      [
        "koenig/kg-lexical-html-renderer/src/utils/generate-id.ts",
        "Number repeated heading anchors within one document",
      ],
    ],
  },
  {
    issue: 51,
    finding: "G03d",
    group: "koenig/kg-utils",
    tests: [],
    operations: [["koenig/kg-utils/src/slugify.ts", "Generate current Lexical heading slugs"]],
  },
  {
    issue: 51,
    finding: "G03d",
    group: "koenig/koenig-lexical",
    tests: ["heading-editor.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx",
        "Convert a typed paragraph to H2 with the keyboard",
      ],
    ],
  },
  {
    issue: 51,
    finding: "G03d",
    group: "ghost",
    tests: [],
    operations: [
      ["ghost/content/themes/source", "Style article headings across Source viewports"],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Separate a heading from the next paragraph in newsletter plaintext",
      ],
    ],
  },
  {
    issue: 52,
    finding: "G05b",
    group: "ghost",
    tests: ["uploaded-archives.test.ts"],
    operations: [
      [
        "ghost/core/frontend/services/routing/controllers/collection.js",
        "Paginate the index of an uploaded theme",
      ],
      [
        "ghost/core/frontend/services/routing/controllers/channel.js",
        "Apply the active tag or author to uploaded archive pages and counts",
      ],
      [
        "ghost/core/frontend/services/rendering/format-response.js",
        "Expose the current collection and pagination to an uploaded theme",
      ],
    ],
  },
  {
    issue: 53,
    finding: "G12a",
    group: "ghost",
    tests: ["content-protocol.test.ts"],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/content/routes.js",
        "Apply cross-origin preflight and HEAD across Content routes",
      ],
      [
        "ghost/core/server/web/api/endpoints/content/middleware.js",
        "Authenticate Content reads before canonical redirects",
      ],
      [
        "ghost/core/server/web/api/endpoints/content/app.js",
        "Revalidate public Content responses after access changes",
      ],
    ],
  },
  {
    issue: 53,
    finding: "G12a",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/validators/input/all.ts",
        "Validate keyed record identifiers after format options",
      ],
    ],
  },
  {
    issue: 53,
    finding: "G12a",
    group: "packages/mw-error-handler",
    tests: [],
    operations: [
      [
        "packages/mw-error-handler/lib/mw-error-handler.js",
        "Choose the Content error cache policy by method and viewer",
      ],
    ],
  },
  {
    issue: 54,
    finding: "G12b",
    group: "ghost",
    tests: ["content-search-index.test.ts", "search-index-limit.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Select the latest published posts for Content search",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Index credited authors and public tags for Content search",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/search-index.js",
        "Project post, author and tag search results for the keyed reader",
      ],
    ],
  },
  {
    issue: 55,
    finding: "G12b",
    group: "ghost",
    tests: ["content-newsletters.test.ts", "newsletter-limit.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/newsletters-public.js",
        "Browse the active newsletter directory with the publication key",
      ],
      [
        "ghost/core/server/api/endpoints/utils/api-filter-utils.ts",
        "Restrict Content newsletter filters and ordering to public fields",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/newsletters.js",
        "Project public newsletter fields for Content clients",
      ],
    ],
  },
  {
    issue: 56,
    finding: "G12b",
    group: "ghost",
    tests: ["content-recommendations.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/recommendations-public.js",
        "Browse public recommendations with the publication key",
      ],
      [
        "ghost/core/server/services/recommendations/service/recommendation-controller.ts",
        "Validate recommendation options and paginate against the full directory",
      ],
      [
        "ghost/core/server/services/recommendations/service/bookshelf-recommendation-repository.ts",
        "Filter and order recommendations with optional event counts",
      ],
      [
        "ghost/core/server/services/recommendations/service/recommendation.ts",
        "Normalize public recommendation fields and skip invalid entries after paging",
      ],
      [
        "ghost/core/server/api/endpoints/utils/prepare-filter.ts",
        "Parse repeated directory filters before combining their conditions",
      ],
    ],
  },
  {
    issue: 56,
    finding: "G12b",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/shared-options.ts",
        "Distinguish scalar and repeated filters on Content directories",
      ],
    ],
  },
  {
    issue: 57,
    finding: "G12c",
    group: "ghost",
    tests: ["listing-options.test.ts"],
    operations: [
      [
        "ghost/core/shared/max-limit-cap.ts",
        "Cap post and page browse limits before option validation",
      ],
      [
        "ghost/core/server/api/endpoints/posts.js",
        "Browse Admin posts by status and editorial relations",
      ],
      [
        "ghost/core/server/api/endpoints/pages.js",
        "Browse Admin pages with page-specific projections",
      ],
      [
        "ghost/core/server/api/endpoints/pages-public.js",
        "Browse published pages with restricted filters and caller-selected ordering",
      ],
      [
        "ghost/core/server/models/post.js",
        "Order and filter paged post and page rows together with their relations",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/extra-attrs.js",
        "Distinguish blank bodies and protected previews in listing projections",
      ],
    ],
  },
  {
    issue: 57,
    finding: "G12c",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/validators/input/all.ts",
        "Validate post and page browse limits, pages, order and formats",
      ],
      [
        "packages/api-framework/src/serializers/input/all.ts",
        "Combine selected post and page fields with explicit formats and relations",
      ],
    ],
  },
  {
    issue: 57,
    finding: "G12c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/posts/list/post-query-params.ts",
        "Request list relations for primary tags and emailed post actions",
      ],
    ],
  },
  {
    issue: 58,
    finding: "G12b",
    group: "ghost",
    tests: ["content-offers.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/offers-public.js",
        "Read an offer by ID with the publication key",
      ],
      [
        "ghost/core/server/services/offers/offer-bookshelf-repository.js",
        "Load an offer with its optional tier",
      ],
      [
        "ghost/core/server/services/offers/domain/models/offer.js",
        "Validate signup and retention offers before returning their details",
      ],
      [
        "ghost/core/server/services/offers/application/offer-mapper.ts",
        "Map discount amounts, currency and duration for offer reads",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/offers.js",
        "Project public offer fields and tier identity for Content clients",
      ],
    ],
  },
  {
    issue: 59,
    finding: "G04d",
    group: "ghost",
    tests: ["file-card-layout.test.ts"],
    operations: [
      [
        "ghost/core/frontend/src/cards/css/file.css",
        "Size the file title, wrapped caption and download metadata",
      ],
      [
        "ghost/content/themes/source",
        "Apply Source spacing to file cards in articles, pages and previews",
      ],
    ],
  },
  {
    issue: 60,
    finding: "G04d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/hooks/use-koenig-file-upload.ts",
        "Submit supported audio before reading its duration",
      ],
      [
        "clients/admin-x-framework/src/utils/errors.ts",
        "Report the unsupported media error after a rejected thumbnail",
      ],
    ],
  },
  {
    issue: 60,
    finding: "G04d",
    group: "koenig/koenig-lexical",
    tests: ["media-cancellation.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/utils/audioUploadHandler.ts",
        "Populate the audio card only after reading duration",
      ],
      [
        "koenig/koenig-lexical/src/nodes/VideoNodeComponent.tsx",
        "Keep the uploaded video source when the generated thumbnail fails",
      ],
    ],
  },
  {
    issue: 61,
    finding: "G04d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/card-config.ts",
        "Choose media card visibility controls for posts and pages without Stripe",
      ],
    ],
  },
  {
    issue: 61,
    finding: "G04d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/utils/api/handle-response.ts",
        "Present the unsupported file message after a 415 on a file card",
      ],
    ],
  },
  {
    issue: 61,
    finding: "G04d",
    group: "koenig/koenig-lexical",
    tests: ["media-selection.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/components/KoenigCardWrapper.tsx",
        "Select and edit media cards as the file chooser opens",
      ],
      [
        "koenig/koenig-lexical/src/components/ui/CardWrapper.tsx",
        "Show the selection outline on media cards and clear it on deselection",
      ],
      [
        "koenig/koenig-lexical/src/hooks/useCardVisibilitySettings.tsx",
        "Display the media visibility panel during editing and upload recovery",
      ],
    ],
  },
  {
    issue: 62,
    finding: "G06c",
    group: "ghost",
    tests: ["page-uuid.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/pages-public.js",
        "Read published page identifiers under anonymous access",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/content/pages.ts",
        "Select the page UUID without private source or email fields",
      ],
      [
        "ghost/core/frontend/services/routing/controllers/previews.js",
        "Resolve saved previews after withdrawing a published page or post",
      ],
    ],
  },
  {
    issue: 62,
    finding: "G06c",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/utils/options.ts",
        "Normalize scalar and array field selections for published page identifiers",
      ],
    ],
  },
  {
    issue: 63,
    finding: "G06c",
    group: "ghost",
    tests: ["comment-post.test.ts"],
    operations: [
      [
        "ghost/core/server/models/comment.js",
        "Load the published post identifier with a comment or reply",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return included post UUIDs without reader excerpts",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/url.js",
        "Link withdrawn posts to the current preview in moderation",
      ],
    ],
  },
  {
    issue: 63,
    finding: "G06c",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/utils/options.ts",
        "Normalize comment relation includes and projected post fields",
      ],
    ],
  },
  {
    issue: 64,
    finding: "G06c",
    group: "ghost",
    tests: ["report-uuid.test.ts"],
    operations: [
      [
        "ghost/core/frontend/helpers/ghost_head.js",
        "Identify post and page visits without tracking saved previews",
      ],
      [
        "ghost/core/server/services/stats/content-stats-service.js",
        "Return the Admin UUID for identified traffic history rows",
      ],
      [
        "ghost/core/server/services/stats/posts-stats-service.js",
        "Keep historical visitor counts keyed by Admin UUID after withdrawal",
      ],
    ],
  },
  {
    issue: 65,
    finding: "G12c",
    group: "ghost",
    tests: ["page-relations.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/pages-public.js",
        "Project requested tag and author relations for published pages",
      ],
      [
        "ghost/core/server/models/base/plugins/crud.js",
        "Distinguish loaded page relations from an implicit ID or slug",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/url.js",
        "Load page relations for URL selection without adding the implicit ID",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/url.js",
        "Project nested author and tag URLs on Content page reads",
      ],
      [
        "ghost/core/server/web/api/middleware/parse-query-booleans.ts",
        "Interpret literal boolean fields and includes on Content pages",
      ],
    ],
  },
  {
    issue: 65,
    finding: "G12c",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/validators/input/all.ts",
        "Filter scalar and array include options before projecting page relations",
      ],
      [
        "packages/api-framework/src/utils/options.ts",
        "Validate field selection types before serializing page relations",
      ],
    ],
  },
  {
    issue: 66,
    finding: "G03d",
    group: "koenig/kg-default-transforms",
    tests: [],
    operations: [
      [
        "koenig/kg-default-transforms/src/transforms/merge-list-nodes.ts",
        "Merge adjacent lists of the same type in the editor",
      ],
    ],
  },
  {
    issue: 66,
    finding: "G03d",
    group: "koenig/koenig-lexical",
    tests: ["list-editor.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx",
        "Edit adjacent bullet and numbered lists across reloads",
      ],
    ],
  },
  {
    issue: 66,
    finding: "G03d",
    group: "koenig/kg-lexical-html-renderer",
    tests: ["list-api.test.ts"],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/transformers/element/list.ts",
        "Render flat list items in document order with their original list boundaries",
      ],
      [
        "koenig/kg-lexical-html-renderer/src/utils/TextContent.ts",
        "Keep shared inline formats open across adjacent list text nodes",
      ],
    ],
  },
  {
    issue: 66,
    finding: "G03d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve flat lists in post and page HTML and plaintext",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Preserve list markers and item boundaries in email previews",
      ],
      ["ghost/content/themes/source", "Style adjacent lists on desktop and mobile Source articles"],
    ],
  },
  {
    issue: 67,
    finding: "G03d",
    group: "koenig/kg-default-transforms",
    tests: [],
    operations: [
      [
        "koenig/kg-default-transforms/src/transforms/remove-alignment.ts",
        "Clear pasted paragraph and heading alignment in Koenig",
      ],
    ],
  },
  {
    issue: 67,
    finding: "G03d",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/ExtendedQuoteNode.ts",
        "Import a pasted blockquote as an editable extended quote",
      ],
    ],
  },
  {
    issue: 67,
    finding: "G03d",
    group: "koenig/koenig-lexical",
    tests: ["alignment-editor.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx",
        "Paste aligned blocks and revise a heading after reopening",
      ],
    ],
  },
  {
    issue: 67,
    finding: "G03d",
    group: "koenig/kg-lexical-html-renderer",
    tests: ["alignment-api.test.ts"],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/transformers/element/blockquote.ts",
        "Render flat quote and extended quote nodes on the web and in email",
      ],
    ],
  },
  {
    issue: 67,
    finding: "G03d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve aligned post and page Lexical and derive plaintext for flat blocks",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/extra-attrs.js",
        "Project quote boundaries and empty excerpts on published posts and pages",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Generate free preview quote markers and handle an empty quotation",
      ],
      [
        "ghost/core/server/services/email-service/email-templates/partials/styles.hbs",
        "Size the default newsletter quote inset on desktop and mobile",
      ],
      [
        "ghost/content/themes/source",
        "Match Source spacing around pasted paragraphs and blockquotes",
      ],
    ],
  },
  {
    issue: 68,
    finding: "G03d",
    group: "koenig/kg-default-transforms",
    tests: [],
    operations: [
      [
        "koenig/kg-default-transforms/src/transforms/denest.ts",
        "Lift a pasted paragraph and preserve inline text on either side",
      ],
    ],
  },
  {
    issue: 68,
    finding: "G03d",
    group: "koenig/koenig-lexical",
    tests: ["paragraph-editor.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx",
        "Edit and reopen paragraphs after a nested clipboard paste",
      ],
    ],
  },
  {
    issue: 68,
    finding: "G03d",
    group: "koenig/kg-lexical-html-renderer",
    tests: ["paragraph-api.test.ts"],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/convert-to-html-string.ts",
        "Omit one trailing blank paragraph after validating its descendants",
      ],
      [
        "koenig/kg-lexical-html-renderer/src/transformers/element/paragraph.ts",
        "Render nested paragraph text inside one outer paragraph on direct writes",
      ],
    ],
  },
  {
    issue: 68,
    finding: "G03d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Keep original paragraph trees and derive text with blank block boundaries",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/extra-attrs.js",
        "Project empty and spaced paragraph output for posts and pages",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Preserve paragraph breaks and the empty article fallback in free previews",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Keep blank public paragraph previews separate from the members-only text",
      ],
    ],
  },
  {
    issue: 69,
    finding: "G03d",
    group: "koenig/koenig-lexical",
    tests: ["nested-list-editor.test.ts"],
    operations: [
      [
        "koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx",
        "Indent a list item and outdent it after reopening a draft",
      ],
    ],
  },
  {
    issue: 69,
    finding: "G03d",
    group: "koenig/kg-lexical-html-renderer",
    tests: ["nested-list-api.test.ts"],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/transformers/element/list.ts",
        "Render nested list wrappers without inserting a marker or consuming a number",
      ],
      [
        "koenig/kg-lexical-html-renderer/src/convert-to-html-string.ts",
        "Render inline content around a list embedded after an item label",
      ],
    ],
  },
  {
    issue: 69,
    finding: "G03d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve original nested lists and align plaintext markers at each depth",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Keep nested markup and independent list numbering in free preview text and preheader",
      ],
      [
        "ghost/content/themes/source",
        "Match nested list spacing and ordered marker styles on Source articles",
      ],
    ],
  },
  {
    issue: 70,
    finding: "G03b",
    group: "clients/admin",
    tests: ["stored-rendering-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Reopen a saved paragraph and publish a title edit before updating the body",
      ],
    ],
  },
  {
    issue: 70,
    finding: "G03b",
    group: "ghost",
    tests: ["stored-rendering.test.ts"],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Keep stored post and page HTML until Lexical changes or a render is requested",
      ],
      [
        "ghost/core/server/web/api/middleware/parse-query-booleans.ts",
        "Interpret the force_rerender option for Admin post and page edits",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Render free email previews from the saved Lexical independently of earlier web markup",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Apply reader access to earlier post and page HTML after visibility changes",
      ],
    ],
  },
  {
    issue: 71,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Convert Mobiledoc text sections and markers to Lexical on Admin writes",
      ],
    ],
  },
  {
    issue: 71,
    finding: "G03b",
    group: "packages/admin-api-schema",
    tests: [],
    operations: [
      [
        "packages/admin-api-schema/src/schemas/pages.json",
        "Validate the type and JSON format of page Mobiledoc before conversion",
      ],
      [
        "packages/admin-api-schema/src/schemas/posts.json",
        "Validate post Mobiledoc before resolving the editable format",
      ],
    ],
  },
  {
    issue: 71,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Resolve incoming Mobiledoc and generated HTML before checking the stored Lexical revision",
      ],
      [
        "ghost/core/server/api/endpoints/utils/validators/input/pages.js",
        "Reject conflicting editable sources on page creation and replacement",
      ],
      [
        "ghost/core/server/api/endpoints/utils/validators/input/posts.js",
        "Reject conflicting editable sources on post creation and replacement",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Render a converted marked paragraph in a free post email preview",
      ],
    ],
  },
  {
    issue: 71,
    finding: "G03b",
    group: "koenig/kg-lexical-html-renderer",
    tests: [],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/utils/TextContent.ts",
        "Render subscript and superscript text formats emitted by the Mobiledoc converter",
      ],
    ],
  },
  {
    issue: 71,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save a new sentence without losing the emphasis from a converted draft",
      ],
    ],
  },
  {
    issue: 71,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/components/KoenigComposer.tsx",
        "Open the converted text nodes as an editable Koenig paragraph",
      ],
    ],
  },
  {
    issue: 72,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-cards.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Map legacy code and hr sections to codeblock and horizontalrule on direct Admin writes",
      ],
    ],
  },
  {
    issue: 72,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/codeblock/codeblock-renderer.ts",
        "Omit empty samples and render converted code with optional language and caption",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/horizontalrule/horizontalrule-renderer.ts",
        "Distinguish a web divider from the bordered email table for a converted hr card",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/codeblock/CodeBlockNode.ts",
        "Resolve publication-relative links in code captions without rewriting the sample",
      ],
    ],
  },
  {
    issue: 72,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve converted code samples across metadata edits and keep preformatted text in API excerpts",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Render email code captions as divs and keep sample indentation and divider text in the free preview",
      ],
    ],
  },
  {
    issue: 72,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-cards-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save and reopen an edited code sample without dropping the converted caption or divider",
      ],
    ],
  },
  {
    issue: 72,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/CodeBlockNode.tsx",
        "Reopen and edit a converted code card in Koenig with the saved language and caption",
      ],
      [
        "koenig/koenig-lexical/src/nodes/HorizontalRuleNode.tsx",
        "Keep the converted divider visible when an adjacent code card changes",
      ],
    ],
  },
  {
    issue: 73,
    finding: "G01b",
    group: "ghost",
    tests: ["unchanged-draft.test.ts"],
    operations: [
      [
        "ghost/core/server/models/base/plugins/events.js",
        "Keep the current draft timestamp when the submitted document and editorial fields are unchanged",
      ],
      [
        "ghost/core/server/models/post.js",
        "Distinguish an unchanged draft from a changed caption link and suppress redundant edit notifications",
      ],
      [
        "ghost/core/server/services/posts/posts-service.js",
        "Invalidate all draft preview variants on an unchanged post or page save",
      ],
      [
        "ghost/core/server/lib/post-revisions.ts",
        "Back up an earlier draft change when an unchanged save crosses the recovery interval",
      ],
    ],
  },
  {
    issue: 74,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-images.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Preserve legacy image fields and ignore a conflicting payload type on direct writes",
      ],
    ],
  },
  {
    issue: 74,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/image/ImageNode.ts",
        "Expand root-relative sources, image links and caption anchors after checking the revision",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/image/image-renderer.ts",
        "Omit blank sources and render linked images with rich captions and optional dimensions",
      ],
      [
        "koenig/kg-default-nodes/src/utils/get-available-image-widths.ts",
        "Select the first eligible local image at double the newsletter display width or larger",
      ],
    ],
  },
  {
    issue: 74,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Keep the converted image across renames and refuse stale or malformed replacements",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Present the linked image and its caption as divs in free newsletter previews",
      ],
      [
        "ghost/content/themes/source",
        "Center the published image caption and preserve spacing before the next paragraph",
      ],
    ],
  },
  {
    issue: 74,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-images-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save an edited image caption and reopen the converted post before publication",
      ],
    ],
  },
  {
    issue: 74,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/ImageNode.tsx",
        "Edit the converted image caption while keeping its upload and alternate text",
      ],
    ],
  },
  {
    issue: 75,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-callouts.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Convert a legacy translucent callout to white while preserving inline markup and absent fields",
      ],
    ],
  },
  {
    issue: 75,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/callout/CalloutNode.ts",
        "Render null callout fields with the default lightbulb and blue background without changing saved fields",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/callout/callout-renderer.ts",
        "Unwrap nested callout blocks and retain formatting on converted web and newsletter cards",
      ],
    ],
  },
  {
    issue: 75,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve the converted callout across renames and rejected edits and expand links in web HTML",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Keep callout emoji and text together and resolve preview links after deriving the free preheader",
      ],
      [
        "ghost/core/server/lib/email-rendering/partials/card-styles.hbs",
        "Apply the default newsletter callout palette and the border on the white card",
      ],
    ],
  },
  {
    issue: 75,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-callouts-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save the revised callout text and reopen the converted post before publishing",
      ],
    ],
  },
  {
    issue: 75,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/CalloutNode.tsx",
        "Reopen the converted white callout and keep the bold text when editing its nested content",
      ],
    ],
  },
  {
    issue: 76,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-buttons.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Convert standalone and adjacent legacy buttons without adding missing display fields",
      ],
    ],
  },
  {
    issue: 76,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/ButtonNode.ts",
        "Resolve site paths in buttonUrl without filling in missing text or alignment in the saved document",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Omit blank converted buttons and render fallback labels and separate web and email wrappers",
      ],
      [
        "koenig/kg-default-nodes/src/utils/render-helpers/email-button.ts",
        "Place the button link in a newsletter table with the saved alignment",
      ],
    ],
  },
  {
    issue: 76,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Expand root-relative button paths on post and page writes and preserve the winner on stale and invalid edits",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Use saved button links in the free preheader before resolving document-relative destinations against the post",
      ],
      [
        "ghost/core/server/lib/email-rendering/partials/card-styles.hbs",
        "Apply the default newsletter button fill, text color, padding and radius",
      ],
    ],
  },
  {
    issue: 76,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-buttons-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save the changed label and alignment of a converted button and publish the reopened document",
      ],
    ],
  },
  {
    issue: 76,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/ButtonNodeComponent.tsx",
        "Keep the converted button destination through label and alignment changes in Koenig",
      ],
    ],
  },
  {
    issue: 77,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-files.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Preserve optional fields and adjacent file sections in legacy post and page writes",
      ],
    ],
  },
  {
    issue: 77,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/file/FileNode.ts",
        "Expand the file source while keeping missing and null fields in the saved document",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/file/file-renderer.ts",
        "Omit blank file sources and render optional newsletter labels, metadata and a sized icon",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Point unrestricted newsletter file links at the draft preview or published article",
      ],
    ],
  },
  {
    issue: 77,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Save changed legacy files on posts and pages and retain the winning revision after stale and malformed replacements",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Keep the file table links and spacing in the filtered free preheader and newsletter plaintext",
      ],
      [
        "ghost/core/server/services/email-service/email-templates/partials/styles.hbs",
        "Apply the default file table border, label styles and newsletter thumbnail color",
      ],
    ],
  },
  {
    issue: 77,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-files-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save edits to a converted file and publish the reopened document without replacing the asset",
      ],
    ],
  },
  {
    issue: 77,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/FileNodeComponent.tsx",
        "Edit a converted file title and caption while retaining the upload and surrounding paragraphs",
      ],
    ],
  },
  {
    issue: 78,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-audio.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Keep legacy audio metadata and adjacent blank audio sections on direct post and page writes",
      ],
    ],
  },
  {
    issue: 78,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/audio/AudioNode.ts",
        "Expand the audio source and retain the submitted artwork path and null fields in Lexical",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/audio/audio-renderer.ts",
        "Omit blank recordings and display the web player or newsletter artwork and formatted duration",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Select the draft or public article for each unrestricted newsletter audio link",
      ],
    ],
  },
  {
    issue: 78,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve converted recordings on renames and rejected post and page writes and replace them on a valid integration edit",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Keep audio destinations and table line breaks in free newsletter preheaders and plain text",
      ],
      [
        "ghost/core/server/services/email-service/email-templates/partials/styles.hbs",
        "Display the audio table, thumbnail or placeholder, title, play control and duration in the default newsletter",
      ],
      [
        "ghost/core/frontend/src/cards/js/audio.js",
        "Control the volume and play and pause a recording published from a legacy draft",
      ],
    ],
  },
  {
    issue: 78,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-audio-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save and publish an edited recording after reopening the converted post in Admin",
      ],
    ],
  },
  {
    issue: 78,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/AudioNodeComponent.tsx",
        "Edit the converted audio title in Koenig and retain its source and neighboring paragraphs",
      ],
    ],
  },
  {
    issue: 79,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-video.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Convert local video cards including a blank source followed by a playable clip on new Admin writes",
      ],
    ],
  },
  {
    issue: 79,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/video/VideoNode.ts",
        "Resolve all three local video URLs and root-relative caption links while preserving null metadata in saved Lexical",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/video/video-renderer.ts",
        "Omit blank video cards and select the thumbnail, width, duration, ratio, loop controls and caption for each view",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Link unrestricted video posters to the draft preview or published post in a free newsletter",
      ],
    ],
  },
  {
    issue: 79,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Keep converted video through renames and refusals and replace the post or page body on a valid integration edit",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Keep the video poster destination, caption links and table breaks in the free preheader and message text",
      ],
      [
        "ghost/core/server/lib/email-rendering/partials/card-styles.hbs",
        "Display the linked video poster and play button with the default newsletter styles",
      ],
      [
        "ghost/core/frontend/src/cards/js/video.js",
        "Play and pause a video published from a converted draft with an edited caption",
      ],
    ],
  },
  {
    issue: 79,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-video-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save and publish a reopened converted video after an edit in the caption editor",
      ],
    ],
  },
  {
    issue: 79,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/VideoNodeComponent.tsx",
        "Edit the formatted caption of a converted video without dropping the uploaded poster, clip or adjacent text",
      ],
    ],
  },
  {
    issue: 80,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-email.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Convert email sections between public paragraphs and carry the HTML field into editable nodes",
      ],
    ],
  },
  {
    issue: 80,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/email/EmailNode.ts",
        "Expand site anchors in email HTML while retaining the original editable markup and null values",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/email/email-renderer.ts",
        "Omit email content from web views and render the cleaned paragraphs for the newsletter",
      ],
      [
        "koenig/kg-default-nodes/src/utils/replacement-strings.ts",
        "Normalize spaces, unwrap helper code and retain delimiters for unknown tokens",
      ],
    ],
  },
  {
    issue: 80,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain the converted email sections and adjacent public text after renames, conflicts and invalid edits",
      ],
      [
        "ghost/core/server/lib/lexical.js",
        "Resolve the site link in a public paragraph beside an email-only card on an Admin write",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Use the title when web text is empty and truncate the free newsletter template before resolving helpers and document links",
      ],
    ],
  },
  {
    issue: 80,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-email-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save and publish a converted post after an edit to its email-only card",
      ],
    ],
  },
  {
    issue: 80,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/EmailNode.tsx",
        "Keep editable formatting, destination and surrounding paragraphs through a nested email editor change",
      ],
    ],
  },
  {
    issue: 81,
    finding: "G03b",
    group: "koenig/kg-converters",
    tests: ["mobiledoc-email-cta.test.ts"],
    operations: [
      [
        "koenig/kg-converters/src/mobiledoc-to-lexical.ts",
        "Convert legacy email CTA fields between two public paragraphs without adding missing defaults",
      ],
    ],
  },
  {
    issue: 81,
    finding: "G03b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/email-cta/EmailCtaNode.ts",
        "Resolve quoted site anchors and the separate email CTA button destination on Admin writes",
      ],
      [
        "koenig/kg-default-nodes/src/generate-decorator-node.ts",
        "Apply free status and alignment defaults to blank CTA strings and preserve explicit false flags",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/email-cta/email-cta-renderer.ts",
        "Render CTA rules, aligned button table and spacer only in the selected newsletter",
      ],
      [
        "koenig/kg-default-nodes/src/utils/escape-html.ts",
        "Decode complete CTA button entities once before escaping link text and validating the destination",
      ],
    ],
  },
  {
    issue: 81,
    finding: "G03b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain email CTA fields through metadata edits and publication and preserve the winning document on refused writes",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Filter default and blank-segment calls to action before computing free, paid and unfiltered newsletter previews",
      ],
      [
        "ghost/core/server/lib/lexical.js",
        "Keep the CTA button URL independent of anchor expansion in the editable HTML field",
      ],
    ],
  },
  {
    issue: 81,
    finding: "G03b",
    group: "clients/admin",
    tests: ["mobiledoc-email-cta-editor.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Save and publish a converted post after editing the newsletter CTA message and button label",
      ],
    ],
  },
  {
    issue: 81,
    finding: "G03b",
    group: "koenig/koenig-lexical",
    tests: [],
    operations: [
      [
        "koenig/koenig-lexical/src/nodes/EmailCtaNode.tsx",
        "Reopen converted email CTA content with the nested editor, button and free subscriber label intact",
      ],
    ],
  },
  {
    issue: 82,
    finding: "G08b",
    group: "ghost",
    tests: ["newsletter-preheaders.test.ts", "newsletter-preheader-delivery.test.ts"],
    operations: [
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Choose the custom excerpt, stored web text, filtered email text or title for the newsletter preheader",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Distinguish a shared newsletter preheader from the free and paid variants for individual deliveries",
      ],
      [
        "ghost/core/server/models/post.js",
        "Use the saved web rendering for a full-access preheader after a metadata-only edit",
      ],
    ],
  },
  {
    issue: 82,
    finding: "G08b",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Check the saved node tree for card restrictions before selecting newsletter preheader text",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/email-cta/email-cta-renderer.ts",
        "Recognize a nonempty free or paid email CTA before choosing the delivery preheader",
      ],
    ],
  },
  {
    issue: 83,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: ["newsletter-button-visibility.test.ts"],
    operations: [
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Resolve mixed legacy flags and segments before testing a card's email audience",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Apply the resolved email audience to button links and labels independently of saved web HTML",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/codeblock/codeblock-renderer.ts",
        "Render a code sample with card metadata for readers with post access",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/horizontalrule/horizontalrule-renderer.ts",
        "Render the horizontal rule independently of button visibility while honoring the post gate",
      ],
    ],
  },
  {
    issue: 83,
    finding: "G03e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain the submitted button visibility fields while storing a public web button and omitting the email note",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Apply the preview audience and post access to mixed-format buttons before deriving the preheader",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Select the shared or filtered preheader and button for each free and complimentary delivery",
      ],
    ],
  },
  {
    issue: 84,
    finding: "G08b",
    group: "ghost",
    tests: ["newsletter-paragraph-helpers.test.ts"],
    operations: [
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Recognize marked helpers in ordinary newsletter paragraphs and retain literal braces and unknown names",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Expand the preview identity once in visible paragraph text for free, paid and unfiltered email",
      ],
      [
        "ghost/core/server/services/email-service/sending-service.js",
        "Resolve subscriber names, fallback text, email and membership status for each delivered greeting",
      ],
      [
        "ghost/core/server/lib/mailgun/mailgun-recipient-variables.ts",
        "Keep subscriber data escaped in paragraph HTML and literal in the plaintext message",
      ],
    ],
  },
  {
    issue: 85,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/paywall/paywall-renderer.ts",
        "Keep both public preview markers in order, including a marker at the start of the post",
      ],
    ],
  },
  {
    issue: 85,
    finding: "G03e",
    group: "ghost",
    tests: ["preview-dividers.test.ts", "newsletter-dividers.test.ts"],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve both dividers and the complete article through publication and an audience change",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Apply simulated anonymous, free and paid tier access to a draft with two dividers",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Limit the article and derived text to the first divider after a change in visibility or entitlement",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Protect the middle and final paragraphs when a Content API projection omits HTML and access",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Retain the feed item with only the allowed preview when two dividers precede protected text",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Apply only the first of two dividers before composing the newsletter article, plaintext and preheader",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Select the free and complimentary email variants for public and paid editions with repeated dividers",
      ],
    ],
  },
  {
    issue: 86,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Save a complete free-member web audience on a top-level Lexical button in a post or page",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Wrap the web button in a free-member block independently of its newsletter segment",
      ],
    ],
  },
  {
    issue: 86,
    finding: "G06b",
    group: "ghost",
    tests: ["web-button-visibility.test.ts"],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain a free-only button and its full stored text through post and page edits and publication",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Reevaluate a free-only button after a grant or revocation without changing access to the article",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Filter the free web button for anonymous, free and paid draft preview readers",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Remove the free button from public keyed post and page HTML before deriving plaintext and excerpts",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Derive a projected excerpt without exposing a hidden free button when the caller omits HTML",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Derive live sharing and Article descriptions from the filtered free-button body",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Keep the public feed item while omitting the free-only web button",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Check a free-only button label in the anonymous post search excerpt",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Render a free web button in previews for the combined and paid email segments",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver the free web button according to each subscriber’s email eligibility",
      ],
    ],
  },
  {
    issue: 87,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Save a complete paid-member web audience on a top-level Lexical button in a post or page",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Wrap the web button in a paid-member block independently of its newsletter segment",
      ],
    ],
  },
  {
    issue: 87,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain a paid-only button and its full stored text through post and page edits and publication",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Reevaluate a paid-only button after a grant or revocation without changing access to the article",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Filter the paid web button for anonymous, free and paid draft preview readers",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Remove the paid button from public keyed post and page HTML before deriving plaintext and excerpts",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Derive a projected excerpt without exposing a hidden paid button when the caller omits HTML",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Derive live sharing and Article descriptions from the filtered paid-button body",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Keep the public feed item while omitting the paid-only web button",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Check a paid-only button label in the anonymous post search excerpt",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Render a paid web button in previews for the combined and free email segments",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver the paid web button according to each subscriber’s email eligibility",
      ],
    ],
  },
  {
    issue: 88,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Save adjacent members-only and guest-only buttons on a public post or page",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Mark the two complementary web audiences independently of the email audience",
      ],
    ],
  },
  {
    issue: 88,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve both buttons and their full staff text through editing and publication",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Select only the guest button for visitors and only the member button before, during and after a grant",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate guest, free and paid draft views of adjacent guest and member buttons",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Keep the guest button and omit the member button in keyed post and page bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project public text and excerpts for the guest button without returning the HTML field",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Select live sharing and Article descriptions for complementary web buttons",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include the guest button and omit the member button from the public feed item",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare both labels in search excerpts for complementary web buttons with and without a member cookie",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Show the member button in free email previews, the guest button in paid previews and neither in unfiltered previews",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit the two different links to local subscribers according to the email audience of each button",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js",
        "Apply outbound attribution to the guest button in the RSS item after removing the member button",
      ],
    ],
  },
  {
    issue: 89,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Save adjacent buttons shared with guests and one member group on posts and pages",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Mark buttons shared with guests and one member group independently of email selection",
      ],
    ],
  },
  {
    issue: 89,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve both shared buttons and full staff text through post and page edits",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Select both buttons for guests and the matching button for each member through a grant",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate anonymous, free and paid draft views of buttons shared with guests",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Keep both buttons shared with guests in keyed post and page bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project text and excerpts for both shared buttons without the HTML field",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Select live sharing and Article descriptions for buttons shared with guests",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include both guest-visible links in the public feed item",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare both guest-visible labels in search excerpts with and without a member cookie",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select independent email segments for buttons visible to guests and one member group",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit buttons shared with guests to local subscribers by their email settings",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js",
        "Apply outbound attribution to both guest-visible RSS links",
      ],
    ],
  },
  {
    issue: 90,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Save a newsletter button hidden from all web readers on posts and pages",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Omit the web button entirely when neither guests nor members can see it",
      ],
    ],
  },
  {
    issue: 90,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain a hidden web button in the editable document while deriving staff text from web output",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep the hidden web button out of every reader view across grant changes",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Omit the hidden web button from anonymous, free and paid draft previews",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Omit the hidden web button from keyed post and page bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Derive text and excerpts without the hidden web button when HTML is omitted",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Exclude hidden web button labels from live sharing and Article descriptions",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Exclude the hidden web button from public feed items",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare search excerpts for a button omitted from all web output",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select hidden web buttons independently for free and paid email previews",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit hidden web buttons to local subscribers by their email settings",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js",
        "Keep hidden web button destinations out of public output",
      ],
    ],
  },
  {
    issue: 91,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/generate-decorator-node.ts",
        "Import the two legacy newsletter-only button formats for rendering",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Convert emailOnly and showOnWeb flags to independent button audiences",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Omit legacy newsletter-only buttons after validating their destinations",
      ],
    ],
  },
  {
    issue: 91,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain legacy button flags and derive post and page text without newsletter links",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep legacy newsletter-only links off the web through a grant and revocation",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Omit both legacy newsletter links from guest, free and paid draft bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Keep keyed text projections empty after replacing a sole public button with legacy flags",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Apply legacy subscriber segments before deriving newsletter links and preheaders",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver separate legacy newsletter buttons to free and complimentary subscribers",
      ],
    ],
  },
  {
    issue: 92,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/generate-decorator-node.ts",
        "Import legacy public button flags for independent web and email rendering",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Convert legacy public button flags with free, paid and disabled email audiences",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Render legacy public button links for all web readers",
      ],
    ],
  },
  {
    issue: 92,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve legacy public button flags and derive text for post and page edits",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep legacy public buttons visible through a complimentary grant and revocation",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Render legacy public buttons in anonymous, free and paid draft views",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Keep legacy public button links in keyed post and page bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project legacy public button text and excerpts without the HTML field",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Derive live descriptions from legacy public button labels",
      ],
      [
        "ghost/core/frontend/meta/description.js",
        "Preserve paragraph breaks around public buttons in automatic social descriptions",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include attributed legacy public button links in feed items",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare public search excerpts for legacy public button labels",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select legacy public buttons by email audience before deriving preheaders",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver legacy public buttons to local subscribers by email audience",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js",
        "Apply outbound attribution to legacy public button links",
      ],
    ],
  },
  {
    issue: 93,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/generate-decorator-node.ts",
        "Import a legacy web flag without adding an email flag to stored Lexical",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Default legacy buttons to all newsletter recipients when both email flags are absent",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Honor showOnWeb independently of the omitted email flag",
      ],
    ],
  },
  {
    issue: 93,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Save and reread post and page buttons with showOnWeb alone or with a paid segment",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep the same one of two legacy links visible across a complimentary grant and revocation",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Show only the public button without an email flag in all three simulated draft bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Exclude hidden buttons with omitted email flags from keyed post and page HTML",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project public text and excerpts for legacy buttons with no email flag",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Use only the public label in live descriptions when neither button sets showOnEmail",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include only the public attributed link in a feed item when email flags are absent",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Keep hidden legacy labels out of search when both buttons omit the email flag",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Compare default legacy newsletter audiences and preheaders with explicit button flags",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver shared buttons without email flags alongside explicit free and paid links",
      ],
    ],
  },
  {
    issue: 94,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/generate-decorator-node.ts",
        "Import showOnEmail alone without inserting a web flag in saved Lexical",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Default legacy buttons to public web access when only the email flag is set",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Render public links without markers even when the sole flag disables email",
      ],
    ],
  },
  {
    issue: 94,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve both showOnEmail values with no web flag across post and page edits",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep four links with omitted web flags visible through a grant and revocation",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Render buttons without web flags for all three simulated draft audiences",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Return attributed post and page links without web flags in keyed HTML",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project labels without URLs for buttons missing the web flag",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Keep all four labels without web flags in live article descriptions",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include attributed links in RSS when the only legacy flag controls email",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Include labels of public buttons without web flags in the search excerpt",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Filter newsletter links and preheaders independently of the omitted web flag",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit newsletters with legacy email flags but no web flags to local subscribers",
      ],
    ],
  },
  {
    issue: 95,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/generate-decorator-node.ts",
        "Preserve empty and segment-only button visibility on Lexical import",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Default both button audiences when the only legacy field is an optional segment",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Render buttons with neither flag as ordinary public links",
      ],
    ],
  },
  {
    issue: 95,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Keep seven legacy settings with neither flag intact on post and page edits",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep buttons with empty and segment-only visibility public through a grant and revocation",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Show both buttons without legacy flags to each simulated draft viewer",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Return attributed public links for empty and segment-only settings on posts and pages",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project edited labels when no legacy flags are present",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Keep labels from empty and segment-only settings in sharing descriptions",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include both links in RSS when neither button has a legacy flag",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Return both public labels without legacy flags in search excerpts",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Include buttons with only a legacy segment in every newsletter preview",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Send links with no legacy flags alongside explicitly segmented controls",
      ],
    ],
  },
  {
    issue: 96,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/callout/CalloutNode.ts",
        "Retain complete web and email selections on the saved callout",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Apply seven current restrictions to the web callout independently of email",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/callout/callout-renderer.ts",
        "Keep the entire validated callout within its web gate",
      ],
    ],
  },
  {
    issue: 96,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Change a public callout to members only on posts and pages",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Filter formatted callouts independently for two signed-in readers as one grant changes",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate guest, free and paid views of restricted callouts in a draft",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Omit restricted callout links from keyed post and page HTML",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Derive projected plaintext and excerpts after removing members-only callouts",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Match live article descriptions to the visible callouts for each reader",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include only guest-visible callout destinations in the public feed",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare search excerpts for callouts hidden from guests",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select callout links and preheaders for free, paid and unfiltered email previews",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver only the subscriber’s selected callout links and track the destinations",
      ],
    ],
  },
  {
    issue: 97,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/image/ImageNode.ts",
        "Retain the original web and email audiences on an editable image",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/image/image-renderer.ts",
        "Keep the full responsive figure and caption inside the web gate",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Select newsletter images independently of members-only, paid-only or hidden web output",
      ],
    ],
  },
  {
    issue: 97,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Restrict a previously public image on a published post and page",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Show two image cards independently as one of two readers gains and loses a grant",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate guest, free and paid draft views of adjacent images",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Remove restricted image sources, labels and destinations from public post and page HTML",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project plaintext and excerpts after an image visibility edit",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Keep image captions out of live sharing descriptions for each reader",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Keep member and paid images out of a public article in RSS",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare search excerpts for adjacent images restricted to members",
      ],
      [
        "ghost/content/themes/source",
        "Match Source spacing before and between two visible captioned images",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select newsletter images for free, paid and unfiltered previews",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Keep adjacent image links and inline captions together in preheaders and plaintext",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit each subscriber’s selected images with tracked links to the local provider",
      ],
    ],
  },
  {
    issue: 98,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/file/FileNode.ts",
        "Retain the complete web and email audiences on an editable file",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/file/file-renderer.ts",
        "Gate the entire validated file card and render its download links",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Select file links and email visibility independently of web access",
      ],
    ],
  },
  {
    issue: 98,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/cards/css/file.css",
        "Fade the download link and icon background when a reader hovers over a visible file",
      ],
      [
        "ghost/core/server/models/post.js",
        "Restrict a previously public file on a published post and page",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Resolve file visibility for guests and two members through a grant change",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate guest, free and paid views of restricted file cards",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Omit restricted file details and destinations from keyed post and page HTML",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project file plaintext and excerpts after a visibility edit",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Match live descriptions to the visible file cards for each reader",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Omit restricted file destinations from the public feed",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare search excerpts for file cards hidden from guests",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select file links and preheaders for free, paid and unfiltered email previews",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver selected file links and track each subscriber’s destinations",
      ],
    ],
  },
  {
    issue: 99,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/audio/AudioNode.ts",
        "Retain the complete web and email audiences on an editable audio card",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/audio/audio-renderer.ts",
        "Gate the audio player and render its newsletter links",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Select audio links and email visibility independently of web access",
      ],
    ],
  },
  {
    issue: 99,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/cards/js/audio.js",
        "Play and pause the recording on a visible audio card",
      ],
      [
        "ghost/core/server/models/post.js",
        "Restrict a previously public audio card on a published post and page",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Resolve audio visibility for guests and two members through a grant change",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate guest, free and paid views of restricted audio cards",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Omit restricted audio details and destinations from keyed post and page HTML",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project audio plaintext and excerpts after a visibility edit",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Match live descriptions to the visible audio cards for each reader",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Omit restricted audio destinations from the public feed",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare search excerpts for audio cards hidden from guests",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select audio links and preheaders for free, paid and unfiltered email previews",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver selected audio links and track each subscriber’s destinations",
      ],
    ],
  },
  {
    issue: 100,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/video/VideoNode.ts",
        "Retain the web and newsletter audiences on editable video cards",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/video/video-renderer.ts",
        "Gate the whole video player and render the linked newsletter poster and caption",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Choose the video file or article for newsletter recipients independently of web access",
      ],
    ],
  },
  {
    issue: 100,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/cards/js/video.js",
        "Play and pause a video after the reader receives access",
      ],
      [
        "ghost/core/server/models/post.js",
        "Restrict a previously public video on a published post and page",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Resolve video access for a guest and two members before and after grant changes",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Simulate guest, free and paid views of a restricted video",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Exclude a paid video and its posters and caption from keyed post and page reads",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project plaintext and excerpts after restricting a video",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Derive live article descriptions after filtering a video for the reader",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Exclude a paid video and caption from RSS",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Compare public search text for a video hidden from guests",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select posters, video links and preheaders for free, paid and unfiltered previews",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver selected videos and track poster and caption links separately",
      ],
    ],
  },
  {
    issue: 101,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Preserve an unrecognized web segment on an editable button with complete email settings",
      ],
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Hide a button with an unknown segment even when the guest flag is true",
      ],
    ],
  },
  {
    issue: 101,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Remove previously public button output on post and page edits to an unknown segment",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Keep buttons with unrecognized web segments hidden through grant changes",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Omit buttons with unrecognized web segments from three simulated draft audiences",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Exclude buttons with unknown web segments from keyed post and page bodies",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts",
        "Project plaintext and excerpts after omitting buttons with unknown segments",
      ],
      [
        "ghost/core/frontend/meta/excerpt.js",
        "Derive live descriptions without the labels of buttons with unknown segments",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Exclude buttons with unknown web segments from RSS",
      ],
      [
        "ghost/core/server/api/endpoints/search-index-public.js",
        "Check search text after omitting buttons with unrecognized web segments",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select newsletter buttons and preheaders independently of unknown web segments",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver and track the selected newsletter links despite unknown web segments",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js",
        "Omit destinations of buttons with unknown web segments from public projections",
      ],
    ],
  },
  {
    issue: 102,
    finding: "G12d",
    group: "ghost",
    tests: ["draft-slugs.test.ts"],
    operations: [
      [
        "ghost/core/server/models/base/plugins/generate-slug.js",
        "Generate the first available slug for repeated post and page titles",
      ],
      [
        "ghost/core/server/models/post.js",
        "Resolve duplicate slugs when saving post and page drafts",
      ],
      [
        "ghost/core/server/api/endpoints/posts.js",
        "Create and edit posts with conflicting generated or explicit slugs",
      ],
      [
        "ghost/core/server/api/endpoints/pages.js",
        "Create and edit pages in the shared slug namespace",
      ],
    ],
  },
  {
    issue: 103,
    finding: "G12d",
    group: "clients/admin",
    tests: ["editor-draft-slugs.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/engine/slug-machine.ts",
        "Infer draft slug ownership on load and preserve it across title edits",
      ],
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Send the editor’s chosen address when saving a changed draft title",
      ],
    ],
  },
  {
    issue: 103,
    finding: "G12d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/slugs.ts",
        "Request an available post or page address for a draft title",
      ],
    ],
  },
  {
    issue: 103,
    finding: "G12d",
    group: "ghost",
    tests: ["title-only-drafts.test.ts"],
    operations: [
      ["ghost/core/server/api/endpoints/pages.js", "Retain a draft page URL on a title-only edit"],
      [
        "ghost/core/server/models/post.js",
        "Distinguish title-only draft writes from explicit editor slug changes",
      ],
      [
        "ghost/core/server/api/endpoints/slugs.js",
        "Suggest post and page slugs to staff with an optional current record ID",
      ],
      [
        "ghost/core/server/models/base/plugins/generate-slug.js",
        "Ignore only the requested record when finding the next draft address",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/slugs.ts",
        "Return the suggested draft slug in its Admin response envelope",
      ],
    ],
  },
  {
    issue: 104,
    finding: "G03e",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/utils/visibility.ts",
        "Interpret a button web audience without an email object or legacy flags",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/button/button-renderer.ts",
        "Render the saved button after an edit removes the email object",
      ],
    ],
  },
  {
    issue: 104,
    finding: "G06b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Persist or reject a post or page button edit that omits email settings",
      ],
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Preview the saved draft after removing a paid button’s email object",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Apply reader grants to the accepted button revision after an incomplete edit",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Return keyed post and page bodies after a button edit omits the email object",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Include only the saved public button output in RSS after an incomplete edit",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Select newsletter button links and preheaders after omitting the email object",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Deliver the accepted button revision after an attempt to remove its email object",
      ],
    ],
  },
  {
    issue: 105,
    finding: "G15h",
    group: "clients/admin",
    tests: ["subscription-access.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/membership/access.tsx",
        "Choose and save the subscription policy independently of site visibility",
      ],
    ],
  },
  {
    issue: 105,
    finding: "G15h",
    group: "ghost",
    tests: ["subscription-policy.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Default free signup to Public and validate the four subscription settings",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Authorize subscription policy edits and report invalid values to staff",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Persist the subscription policy and invalidate earlier public settings",
      ],
      [
        "ghost/core/server/services/settings/settings-service.js",
        "Return the calculated membership flags in the Admin members group",
      ],
      [
        "ghost/core/server/services/settings-helpers/settings-helpers.js",
        "Derive membership, invitation and free signup eligibility from subscription access",
      ],
      [
        "ghost/core/shared/settings-cache/public.js",
        "Expose the subscription policy and derived flags to keyed settings readers",
      ],
      [
        "ghost/core/server/services/members/members-api/controllers/router-controller.js",
        "Refuse restricted free signup and subscribe requests before account lookup",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Honor a pending free signup link after the subscription policy changes",
      ],
    ],
  },
  {
    issue: 106,
    finding: "G12k",
    group: "ghost",
    tests: ["private-restricted.test.ts"],
    operations: [
      [
        "ghost/core/frontend/apps/private-blogging/lib/views/private.hbs",
        "Show inline private access to all readers when self-signup is disabled",
      ],
      [
        "ghost/core/frontend/public/ghost.css",
        "Align a rejected code message beneath the inline field without moving the form",
      ],
    ],
  },
  {
    issue: 107,
    finding: "G15i",
    group: "clients/admin",
    tests: ["default-access.test.ts", "default-drafts.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/membership/access.tsx",
        "Save the default audience and active or archived tier selections for new posts",
      ],
      [
        "clients/admin/src/editor/settings/access-section.tsx",
        "Show the default audience before the first save and start tier edits from it",
      ],
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Leave untouched access to the server and submit an explicit first audience edit",
      ],
    ],
  },
  {
    issue: 107,
    finding: "G15i",
    group: "ghost",
    tests: ["default-readers.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Start new and upgraded publications with public access and an empty default tier list",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Authorize default audience changes and return the saved members settings",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Persist default visibility independently of the selected tier IDs",
      ],
      [
        "ghost/core/server/models/post.js",
        "Apply the publication audience to a new draft without changing existing articles",
      ],
      [
        "ghost/core/server/api/endpoints/pages.js",
        "Create a standalone page with inherited access and preserve an explicit public choice",
      ],
      [
        "ghost/core/server/services/members/content-gating.js",
        "Check access to articles published with inherited visibility and paid tier selections",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js",
        "Return selected tiers on Admin and keyed Content reads after a default change",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js",
        "Limit keyed article previews to the public portion of inherited restricted posts",
      ],
    ],
  },
  {
    issue: 108,
    finding: "G15h",
    group: "ghost",
    tests: ["subscription-readers.test.ts"],
    operations: [
      [
        "ghost/core/frontend/services/theme-engine/middleware/update-global-template-options.js",
        "Expose subscription policy flags to Source templates",
      ],
      [
        "ghost/core/frontend/helpers/ghost_head.js",
        "Omit Portal script and hash navigation when memberships are disabled",
      ],
      [
        "ghost/content/themes/source",
        "Match Source header, landing signup, footer and mobile navigation to subscription access",
      ],
    ],
  },
  {
    issue: 108,
    finding: "G15h",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/utils/helpers.js",
        "Derive Portal sign-in and plan availability from subscription access without Stripe",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Block Portal signup with policy notices while preserving sign-in navigation",
      ],
      [
        "clients/portal/src/components/pages/signin-page.jsx",
        "Hide the sign-up switch on Sign in when signup is unavailable and block sign-in under Nobody",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx",
        "Sign out a member opening Portal directly when memberships are disabled",
      ],
      [
        "clients/portal/src/data-attributes.js",
        "Submit Source inline signup forms and surface server policy refusal messages",
      ],
    ],
  },
  {
    issue: 109,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/posts/post-email-handler.js",
        "Distinguish immediate newsletter requests from web-only publication under Nobody",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Record a distinct edition for each selected publication across subscription policy changes",
      ],
      [
        "ghost/core/server/services/email-service/email-segmenter.js",
        "Select existing subscribers to the requested newsletter while signup is disabled",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit the selected edition to existing subscribers under Nobody",
      ],
      [
        "ghost/core/server/services/email-service/sending-status-service.ts",
        "Report submission progress for immediate editions before and after closing signup",
      ],
    ],
  },
  {
    issue: 110,
    finding: "G15h",
    group: "clients/admin",
    tests: ["subscription-controls.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/membership/portal.tsx",
        "Show Signup portal customization and its subscription warning",
      ],
      [
        "clients/admin/src/settings/email/enable-newsletters.tsx",
        "Show Newsletter sending status and control under subscription restrictions",
      ],
      [
        "clients/admin/src/settings/membership/portal/signup-options.tsx",
        "Save the Display name in signup form option",
      ],
      [
        "clients/admin/src/settings/membership/portal/portal-modal.tsx",
        "Open the signup portal customization dialog",
      ],
    ],
  },
  {
    issue: 110,
    finding: "G15h",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Show the signup name field only when the Portal name option is enabled",
      ],
    ],
  },
  {
    issue: 110,
    finding: "G15h",
    group: "ghost",
    tests: ["subscription-controls-api.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Default the Portal name and newsletter recipient preferences",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Authorize edits to Portal name and newsletter recipient settings",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Persist newsletter recipient mode and Portal name across policy changes",
      ],
      [
        "ghost/core/shared/settings-cache/public.js",
        "Expose the Portal name and newsletter recipient mode to keyed settings readers",
      ],
    ],
  },
  {
    issue: 111,
    finding: "G15h",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/publish/use-publish-inputs.ts",
        "Read subscription policy for the publish flow",
      ],
      [
        "clients/admin/src/editor/publish/publish-options.ts",
        "Choose publish mode and recipients and construct the immediate publish command",
      ],
      [
        "clients/admin/src/editor/publish/components/options-step.tsx",
        "Show available publish choices and recipient controls",
      ],
      [
        "clients/admin/src/editor/publish/components/confirm-step.tsx",
        "Review the site publication and newsletter delivery before confirmation",
      ],
      [
        "clients/admin/src/editor/publish/components/email-recipients-options.tsx",
        "Determine paid recipient availability for the immediate publish flow",
      ],
      [
        "clients/admin/src/editor/publish/components/recipient-select.tsx",
        "Show free and available paid recipient choices for immediate publication",
      ],
      [
        "clients/admin/src/editor/publish/use-publish-flow.ts",
        "Capture and dispatch the confirmed publication intent",
      ],
    ],
  },
  {
    issue: 111,
    finding: "G15h",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/utils/recipient-filter.ts",
        "Drop the unavailable paid segment after editing Free without Stripe",
      ],
    ],
  },
  {
    issue: 111,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/settings-helpers/settings-helpers.js",
        "Calculate whether paid members are enabled for recipient choices",
      ],
    ],
  },

  {
    issue: 112,
    finding: "G15h",
    group: "clients/admin",
    tests: ["newsletter-directory.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/email/newsletters.tsx",
        "Show the default newsletter directory and its entry action",
      ],
      [
        "clients/admin/src/settings/email/emails.tsx",
        "Choose newsletter and automation tabs from the saved sending preference",
      ],
      [
        "clients/admin/src/settings/email/enable-newsletters.tsx",
        "Save newsletter sending independently of subscription access",
      ],
      [
        "clients/admin/src/settings/email/newsletters/newsletters-tab-content.tsx",
        "Select active or archived newsletter results",
      ],
      [
        "clients/admin/src/settings/email/newsletters/newsletters-list.tsx",
        "Show newsletter rows and empty results",
      ],
      [
        "clients/admin/src/settings/email/newsletters/add-newsletter-modal.tsx",
        "Open and cancel the create newsletter entry",
      ],
    ],
  },
  {
    issue: 112,
    finding: "G15h",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/settings.ts",
        "Read the saved newsletter sending preference",
      ],
      [
        "clients/admin-x-framework/src/api/newsletters.ts",
        "Browse newsletters with subscriber and delivery counts",
      ],
      [
        "clients/admin-x-framework/src/api/members.ts",
        "Browse existing subscribers for the create newsletter entry",
      ],
    ],
  },
  {
    issue: 112,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/newsletter.js",
        "Count active subscribers and delivered posts for the directory",
      ],
    ],
  },
  {
    issue: 113,
    finding: "G15h",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/editor-header-actions.tsx",
        "Open post analytics after immediate republication of a submitted email for an Owner or Administrator",
      ],
      [
        "clients/admin/src/editor/publish/publish-options.ts",
        "Prevent another newsletter send for a post with a submitted email",
      ],
      [
        "clients/admin/src/editor/publish/components/options-step.tsx",
        "Show the submitted newsletter subscriber count in immediate publish options when sending is enabled",
      ],
      [
        "clients/admin/src/posts/analytics/hooks/use-post-success-modal.ts",
        "Prepare the publication success dialog for a submitted email",
      ],
      [
        "clients/admin/src/shared/analytics/post-share-modal.tsx",
        "Show the publication success and sharing dialog over post analytics",
      ],
    ],
  },
  {
    issue: 114,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/posts/post-email-handler.js",
        "Preserve an immediate newsletter request when signup closes during submission",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Record the outcome of a newsletter submission after the signup policy changes",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Retry a failed published edition without creating another email",
      ],
      [
        "ghost/core/server/services/email-service/sending-status-service.ts",
        "Report progress and retry eligibility for an in-flight edition",
      ],
    ],
  },
  {
    issue: 115,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Save the selected newsletter and default audience when scheduling",
      ],
      [
        "ghost/core/server/models/newsletter.js",
        "Count a scheduled article once on the selected newsletter through publication and replay",
      ],
      [
        "ghost/core/server/services/posts/post-scheduling.js",
        "Publish a due scheduled post once through the scheduler callback",
      ],
      [
        "ghost/core/server/services/posts/post-email-handler.js",
        "Use the saved newsletter and audience when publishing a scheduled post",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Create the publication email atomically for the saved newsletter",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Select and submit scheduled newsletter recipients without duplicate delivery",
      ],
    ],
  },
  {
    issue: 116,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Clear the newsletter and reset the audience when a scheduled post returns to draft",
      ],
      [
        "ghost/core/server/models/newsletter.js",
        "Move the post count between lists across cancellation and rescheduling",
      ],
      [
        "ghost/core/server/services/posts/post-scheduling.js",
        "Ignore the canceled deadline before and after a new newsletter schedule",
      ],
      [
        "ghost/core/server/services/posts/post-email-handler.js",
        "Publish only to the new list after canceling and rescheduling a newsletter",
      ],
    ],
  },
  {
    issue: 117,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Retain the newsletter and default audience when only the scheduled date changes",
      ],
      [
        "ghost/core/server/services/post-scheduling/post-scheduling.ts",
        "Replace the original deadline when a newsletter post is rescheduled without returning to draft",
      ],
      [
        "ghost/core/server/services/posts/post-scheduling.js",
        "Ignore the former deadline and publish a newsletter post once at the revised time",
      ],
      [
        "ghost/core/server/services/email-service/sending-status-service.ts",
        "Report partial failure and final progress for the rescheduled edition",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Retry a failed scheduled edition as Owner while keeping the same email and published post",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Skip the accepted submission when retrying a partially submitted scheduled newsletter",
      ],
    ],
  },
  {
    issue: 118,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/schedules.js",
        "Handle both deliveries of a due newsletter job and acknowledge its replay",
      ],
      [
        "ghost/core/server/services/posts/post-scheduling.js",
        "Publish one revision when two callbacks overlap on the same newsletter post",
      ],
      [
        "ghost/core/server/services/posts/post-email-handler.js",
        "Create the scheduled edition only for the publication that wins the overlap",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Keep one edition with the saved newsletter, subject and audience across simultaneous triggers",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Submit once per selected reader after simultaneous newsletter triggers and replay",
      ],
      [
        "ghost/core/server/services/email-service/sending-status-service.ts",
        "Keep completed submission counts on the same edition after overlapping triggers and replay",
      ],
    ],
  },
  {
    issue: 119,
    finding: "G15h",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/boot.js",
        "Restore scheduled newsletter publication after a clean application restart",
      ],
      [
        "ghost/core/server/services/post-scheduling/post-scheduling.ts",
        "Reload the saved post and deadline for the scheduled newsletter",
      ],
      [
        "ghost/core/server/adapters/scheduling/scheduling-default.ts",
        "Keep one active newsletter job when boot replaces the in-memory schedule",
      ],
      [
        "ghost/core/server/services/posts/post-email-handler.js",
        "Create one edition on the saved list after restart and none on replay",
      ],
    ],
  },
  {
    issue: 120,
    finding: "G08f",
    group: "ghost",
    tests: ["newsletter-test-send.test.ts"],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Apply the site test email budget before authorization on preview POST only",
      ],
      [
        "ghost/core/server/web/shared/middleware/api/spam-prevention.ts",
        "Share one test email wait across callers and failed requests",
      ],
      [
        "ghost/core/server/api/endpoints/email-previews.js",
        "Require test send permission and acknowledge a successful preview submission with an empty response",
      ],
      [
        "ghost/core/server/services/email-service/email-controller.js",
        "Resolve the draft audience and require one address before sending a test newsletter",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Personalize a test for an address outside the member directory without publishing or tracking",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Prefix the newsletter subject for a test while keeping preview and edition subjects unchanged",
      ],
      [
        "ghost/core/server/lib/mailgun/mailgun-recipient-message-id.ts",
        "Give each intentional newsletter test a fresh message identity without creating an edition",
      ],
    ],
  },
  {
    issue: 121,
    finding: "G15e",
    group: "clients/admin",
    tests: ["newsletter-editor-test.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/preview/post-preview-modal.tsx",
        "Distinguish permission to send a test from permission to preview an email",
      ],
      [
        "clients/admin/src/editor/preview/email-preview.tsx",
        "Keep Test beside the selected newsletter on the From line at both widths",
      ],
      [
        "clients/admin/src/editor/preview/send-test-email.tsx",
        "Start with the staff address and validate one edited recipient before submitting a test",
      ],
      [
        "clients/admin/src/editor/preview/preview-url.ts",
        "Describe the preview audience in the test form and share its parameters with the preview",
      ],
    ],
  },
  {
    issue: 121,
    finding: "G15e",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/email-previews.ts",
        "Send the selected newsletter and preview audience with one recipient and handle an empty success response",
      ],
    ],
  },
  {
    issue: 122,
    finding: "G15e",
    group: "clients/admin",
    tests: ["newsletter-editor-subject.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/preview/email-subject.tsx",
        "Offer the title as a fallback and commit or clear the draft subject on blur and Enter",
      ],
      [
        "clients/admin/src/editor/session/settings-fields.ts",
        "Enforce the email subject limit by Unicode code point before saving",
      ],
      [
        "clients/admin/src/editor/editor-header-actions.tsx",
        "Stage subject edits in the draft session and preserve newer changes during an earlier save",
      ],
      [
        "clients/admin/src/editor/preview/email-preview.tsx",
        "Edit the subject in the desktop device and show text on mobile while gating Test on saved edits",
      ],
      [
        "clients/admin/src/editor/preview/post-preview-modal.tsx",
        "Reveal an invalid subject on Publish and allow correction when preview preparation fails",
      ],
    ],
  },
  {
    issue: 122,
    finding: "G15e",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/post-contract.ts",
        "Distinguish subject settings saves from an explicit preview retry in the post write query",
      ],
    ],
  },
  {
    issue: 123,
    finding: "G15e",
    group: "clients/admin",
    tests: ["newsletter-editor-refusals.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/preview/email-subject.tsx",
        "Retain a refused subject, clear recoverable feedback on edit and restore the title on clearing",
      ],
      [
        "clients/admin/src/editor/session/error-mapping.ts",
        "Distinguish post deletion, a stale revision and a recoverable subject validation error",
      ],
      [
        "clients/admin/src/editor/engine/save-engine.ts",
        "Stop later draft field writes after a subject collision or deletion",
      ],
      [
        "clients/admin/src/editor/session/editor-session.ts",
        "Carry the saved title on draft subject edits and count a collision as unsaved after clearing",
      ],
      [
        "clients/admin/src/editor/publish/completion-message.ts",
        "Explain the failed subject save beside the input using the validation reason or collision guidance",
      ],
    ],
  },
  {
    issue: 123,
    finding: "G15e",
    group: "packages/admin-api-schema",
    tests: [],
    operations: [
      [
        "packages/admin-api-schema/src/schemas/posts.json",
        "Report the subject field and length limit on an overlong Admin post edit",
      ],
    ],
  },
  {
    issue: 123,
    finding: "G15e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/posts.js",
        "Identify an edit of a deleted draft as a failed post edit in the Admin error response",
      ],
    ],
  },
  {
    issue: 124,
    finding: "G15e",
    group: "clients/admin",
    tests: ["newsletter-editor-test-refusals.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/preview/send-test-email.tsx",
        "Keep the proof address after a refusal and let the Owner retry with Enter",
      ],
    ],
  },
  {
    issue: 124,
    finding: "G15e",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/hooks/use-handle-error.ts",
        "Show the API refusal in Preview while keeping the Test form available",
      ],
      [
        "clients/admin-x-framework/src/utils/errors.ts",
        "Prefer an explanation in the first API error over the summary when a test send fails",
      ],
    ],
  },
  {
    issue: 124,
    finding: "G15e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/email-service/email-controller.js",
        "Refuse a test for a deleted draft before submitting a message",
      ],
    ],
  },
  {
    issue: 125,
    finding: "G15e",
    group: "clients/admin",
    tests: ["newsletter-editor-test-audiences.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/preview/post-preview-modal.tsx",
        "Carry the chosen audience into Test across a resize and stop applying the chosen tier on return to free",
      ],
      [
        "clients/admin/src/editor/preview/preview-url.ts",
        "Describe paid and specific tier members by display name while using the tier slug for requests",
      ],
      [
        "clients/admin/src/editor/preview/send-test-email.tsx",
        "Wrap the audience description in Test using the small Admin text style",
      ],
    ],
  },
  {
    issue: 125,
    finding: "G15e",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/email-previews.ts",
        "Match the newsletter and reader in the preview query and Test body through both tier changes",
      ],
    ],
  },
  {
    issue: 125,
    finding: "G15e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Distinguish a general paid preview from previews with and without the required tier",
      ],
      [
        "ghost/core/server/services/email-service/email-service.js",
        "Render a proof for a nonmember using the chosen preview audience without creating an edition",
      ],
    ],
  },
  {
    issue: 126,
    finding: "G15e",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/preview/post-preview-modal.tsx",
        "Hide the Email audience and tier selectors when free is the only choice, even with two saved tiers",
      ],
    ],
  },
  {
    issue: 126,
    finding: "G15e",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/settings.ts",
        "Read the paid membership flag for Email preview independently of the saved tier list",
      ],
      [
        "clients/admin-x-framework/src/api/email-previews.ts",
        "Use the selected newsletter and a free audience without a tier in both requests when paid memberships are off",
      ],
    ],
  },
  {
    issue: 126,
    finding: "G15e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/settings/settings-service.js",
        "Expose disabled paid memberships to the Owner when local tiers exist without a connected payment provider",
      ],
    ],
  },
  {
    issue: 127,
    finding: "G15e",
    group: "clients/admin",
    tests: ["newsletter-editor-share.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/preview/post-preview-modal.tsx",
        "Copy the draft link or open it in a new tab from Email, with keyboard focus and feedback for clipboard success or refusal",
      ],
      [
        "clients/admin/src/editor/preview/preview-url.ts",
        "Build the shared article URL from the draft UUID and Email audience, dropping the tier on return to free",
      ],
    ],
  },
  {
    issue: 128,
    finding: "G15e",
    group: "clients/admin",
    // Extends the keyboard comparison already counted for #127.
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/preview/post-preview-modal.tsx",
        "Offer the public visitor on Web and switch that choice to free on Email while retaining a selected tier",
      ],
      [
        "clients/admin/src/editor/preview/preview-url.ts",
        "Use the Web audience and only its applicable tier for both Copy preview link and Open in new tab",
      ],
      [
        "clients/admin/src/editor/preview/browser-preview.tsx",
        "Load the Web frame with the same simulated reader as the shared draft article across format changes",
      ],
    ],
  },
  {
    issue: 129,
    finding: "G06b",
    group: "ghost",
    tests: ["preview-readers.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/previews.js",
        "Gate a shared draft for the explicit audience independently of the reader’s current grant",
      ],
      [
        "ghost/core/frontend/services/theme-engine/middleware/update-local-template-options.js",
        "Keep the signed-in reader as the theme member while previewing a different audience",
      ],
      [
        "ghost/core/frontend/helpers/tpl/content-cta.hbs",
        "Offer subscription and sign-in links to guests or an upgrade to signed-in readers when a shared draft is restricted",
      ],
      [
        "ghost/core/frontend/helpers/get.js",
        "Apply real grants to related excerpts and locks across changes of the simulated draft audience",
      ],
    ],
  },
  {
    issue: 130,
    finding: "G05f",
    group: "ghost",
    tests: ["source-read-more.test.ts"],
    operations: [
      [
        "ghost/core/frontend/helpers/comments.js",
        "Use article access and the saved commenting policy to determine whether Source reserves discussion space",
      ],
      [
        "ghost/content/themes/source",
        "Space Read more below full and restricted previews and separate published discussion height from its margins",
      ],
      [
        "ghost/core/frontend/helpers/get.js",
        "Show the four other posts in date order with a local thumbnail and reader-specific excerpts and locks below discussion",
      ],
    ],
  },
  {
    issue: 131,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["first-comment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/avatar.tsx",
        "Show the named subscriber’s initials beside the first comment field",
      ],
      [
        "clients/comments-ui/src/components/content/forms/main-form.tsx",
        "Focus the main editor from the keyboard or avatar and update its prompt after the first saved comment",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Present the subscriber header, action label, disabled button and pending state at two article widths",
      ],
      [
        "clients/comments-ui/src/utils/editor.ts",
        "Preserve typed spaces and the hard break inserted before the Ctrl+Enter submission",
      ],
    ],
  },
  {
    issue: 132,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["discussion-prompts.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Offer a guest invitation or free reader upgrade in place of the subscriber composer",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Show the publication and the correct invitation before and after the first comment at both widths",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Open signup, sign-in and account plans from the discussion with the keyboard",
      ],
    ],
  },
  {
    issue: 133,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["saved-comment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Render the first public comment with initials, byline, text and viewer-specific actions at two widths",
      ],
      [
        "clients/comments-ui/src/utils/helpers.ts",
        "Label a fresh comment and show relative minutes and the first hour on reload",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx",
        "Toggle the saved comment menu with the keyboard or pointer and dismiss it with Escape or an outside click",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/author-context-menu.tsx",
        "Reach Edit and Delete through the author menu and cancel without changing the discussion",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/copy-link-button.tsx",
        "Copy a comment link without the article query and distinguish success from a refused clipboard write",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Follow the shared link as a guest and clear the highlight on Back after byline navigation",
      ],
    ],
  },
  {
    issue: 134,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["edit-comment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Open a saved question with the caret at the end and discard edits with Escape or Cancel",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Match Save, the empty prompt, keyboard submission and pending controls for one plain paragraph",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Save one question per button or keyboard action and preserve the reply across fresh reads",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show the edited label on the revised question alone and keep the existing reply visible to both subscribers",
      ],
    ],
  },
  {
    issue: 135,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["comment-sorting.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Show the sorting row after the second comment including a reply and match the gap above the first question",
      ],
      [
        "clients/comments-ui/src/components/content/forms/sorting-form.tsx",
        "Open the sorting menu, select Best, Newest or Oldest by keyboard or pointer and dismiss by clicking outside",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Dim the existing questions during a change of order and restore full opacity when the list arrives",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Read the first page in the selected order without requesting another count",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the saved reply and unsent reply with their question as its position changes and restore Best on reload",
      ],
    ],
  },
  {
    issue: 136,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["first-reply.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Open the reply editor beneath one saved question, highlight the active Reply action and close it on a second activation",
      ],
      [
        "clients/comments-ui/src/components/content/forms/reply-form.tsx",
        "Focus a named subscriber’s empty reply, show the responsive action label and submit to the original question",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Disable the empty reply action, cancel by Escape or button and show a locked field and spinner while sending",
      ],
      [
        "clients/comments-ui/src/utils/helpers.ts",
        "Measure the first reply form without the space below it when bringing the editor into view",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show the newly published reply under its parent, increment the discussion count and preserve both readers’ views after reload",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Mark the newly saved reply temporarily on an article opened without a comment permalink",
      ],
    ],
  },
  {
    issue: 137,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["nested-reply.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Select the saved answer beneath a question, highlight its Reply action and toggle its own editor",
      ],
      [
        "clients/comments-ui/src/utils/helpers.ts",
        "Collapse whitespace in the immediate answer and limit the editor preview to 100 characters",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Show a one-line reply preview beneath the questioner’s name and above the field at both widths",
      ],
      [
        "clients/comments-ui/src/components/content/forms/reply-form.tsx",
        "Focus the nested reply editor and let the subscriber cancel or submit with the immediate answer ID",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Send the original question ID alongside the answer ID and update the count after creation",
      ],
      [
        "clients/comments-ui/src/utils/thread-graph.ts",
        "Associate each of the two saved answers with its immediate predecessor in the same discussion",
      ],
      [
        "clients/comments-ui/src/components/content/reply-tree.tsx",
        "Show the questioner’s follow-up one level below the second subscriber’s answer before and after reload",
      ],
    ],
  },
  {
    issue: 138,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["permalink-reply.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Open a published Source article at the question or answer identified by its timestamp link",
      ],
      [
        "clients/comments-ui/src/components/content/forms/reply-form.tsx",
        "Focus the reply field at the linked comment and discard the draft without changing the URL or sending a write",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Use the saved reply ID as the next scroll target while preserving both reply relationships",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center the saved reply without replacing the article address and return to the original target on reload",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Temporarily mark the linked text on arrival and the new reply only when the article has no comment link",
      ],
      [
        "clients/comments-ui/src/components/frame.tsx",
        "Keep the saved response in view while restoring a plain article with a loading discussion",
      ],
    ],
  },
  {
    issue: 139,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["unavailable-comment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Resolve the linked comment on a public article and distinguish a published leaf from an absent, hidden or deleted one",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep an unavailable leaf out of the reader discussion without dropping a visible question",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Place the unavailable link notice between the discussion heading and the guest prompt or member editor",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Bring the discussion into view on arrival and reload when the comment link has no visible target",
      ],
      [
        "clients/comments-ui/src/utils/helpers.ts",
        "Position the discussion using the loading area and the viewport edge allowance for an unavailable link",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Highlight only the restored comment when the reader revisits the same link",
      ],
    ],
  },
  {
    issue: 140,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["parent-link.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Resolve the linked question by publication status even when a visible answer keeps its row in the discussion",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Count the published answer throughout hiding, restoring and deleting its question",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show a hidden or removed message in place of the question and retain the visible answer below it",
      ],
      [
        "clients/comments-ui/src/components/content/avatar.tsx",
        "Replace the unavailable questioner’s portrait with a blank avatar while keeping the answer indented",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "On an unavailable question link bring the notice into view and leave a link to its published answer usable",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Mark only the published answer on its own link and restore the question highlight when staff show it again",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Follow a fragment change from a visible answer to its unavailable question without adding an initial visit notice",
      ],
    ],
  },
  {
    issue: 141,
    finding: "G15d",
    group: "ghost",
    tests: ["middle-reply.test.ts"],
    operations: [
      [
        "ghost/core/server/models/comment.js",
        "Keep the unavailable answer in both reply lists when the response is published and exclude it from the question’s published counts",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Omit the thread total from default member reply lists and return it on direct reads and explicit count requests",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact the unavailable answer and its snippet in the surviving response while retaining both reply relationships",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Return both replies in the question’s reply page through hiding, restoration and author deletion of the answer",
      ],
    ],
  },
  {
    issue: 141,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/utils/thread-graph.ts",
        "Nest the questioner’s response below the answer even when only its placeholder remains",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Replace an unavailable answer with a blank portrait and message without removing controls on the question or response",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Resolve an initial link to the middle answer separately from a link to the response and show the published count",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Land at the notice for an unavailable answer and center the marked response or restored answer on its own link",
      ],
    ],
  },
  {
    issue: 142,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["answer-fragment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "On reload resolve the answer link afresh and omit the initial notice even though the question is unavailable",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center a loaded answer on a fragment change without clearing the unavailable question notice",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Clear the answer highlight independently of the initial link notice and the selected fragment",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the published answer and its reader controls under the unavailable question throughout the switch and reload",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the linked answer row unfocused while marking its text on a fragment change",
      ],
    ],
  },
  {
    issue: 143,
    finding: "G15d",
    group: "ghost",
    tests: ["staff-replies.test.ts"],
    operations: [
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Return the answer before its response in the default Admin reply page for the question",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Keep a hidden answer and a deleted answer with a visible response in the staff reply list and its page total",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Omit the thread total on default Admin reply lists while retaining direct counts, reactions and reports",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Count hidden replies for staff and exclude deleted content from the question’s totals while preserving the response",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Show the hidden answer and snippet to staff alone and remove both for everyone after author deletion",
      ],
    ],
  },
  {
    issue: 144,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["edit-answer.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Open the linked answer with its current text and submit the revision under the unavailable question",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show the saved answer under the same parent without clearing the initial notice or restarting the highlight",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Keep the reading position and answer fragment when an edit updates a previously reached target",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "On reload of the edited answer show the revised text with a fresh highlight and no notice",
      ],
    ],
  },
  {
    issue: 145,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["paged-answer.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Look up the published answer missing from the first twenty threads on a direct article link",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Load the pages through the answer’s parent in Best order with the surrounding threads intact",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Hide the pagination control when the linked answer brings the last page into the discussion",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Retain the loaded threads and replace the edited answer once under its original question",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center and mark the later answer on entry and reload while preserving the reading position on Save",
      ],
    ],
  },
  {
    issue: 146,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["paged-question.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "On a direct link to a published question outside page one, load the ordered pages through the question",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Land on the linked question or its answer and mark only that text on entry and reload",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Show the number of threads still available after reaching a question on an intermediate page",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Append the last page once in Best order with the original answer under its question",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Keep the last question in view after loading more comments without marking the earlier target again",
      ],
    ],
  },
  {
    issue: 147,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["linked-sorting.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/actions.ts",
        "Request only page one in Newest or Oldest order after following a question or answer link on page two",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Recompute the remaining question count from the sorted page even when its last thread has an answer",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Keep the current address and scroll position when sorting removes the linked thread from view or brings it onto page one",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Restore Best order and load the pages through the linked question or answer on reload after sorting",
      ],
    ],
  },
  {
    issue: 148,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["unloaded-fragment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Keep the first page and reading position when a fragment points to an unloaded question or answer",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Append the second page in the selected order and preserve the answer under its question with one question left to load",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center and mark a newly loaded fragment once and leave the same link alone after a direct visit and Newest",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "On reload after a fragment change read the target and the first two Best pages for the current article",
      ],
    ],
  },
  {
    issue: 149,
    finding: "G15d",
    group: "clients/comments-ui",
    // The pending visit extends the comparison registered for #148.
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Keep Load more enabled with the same remaining count and position while the second page is pending",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Remember a question or answer fragment during a manual page read without requesting the target or leaving the first page",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Append the pending Best page once with the answer under question 22 and one question still to load",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center and highlight only the message selected during the pending read and follow that link again on reload",
      ],
    ],
  },
  {
    issue: 150,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["linked-submission.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/actions.ts",
        "Prepend a subscriber’s new question to the loaded discussion and increment the count including replies",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Keep the remaining question count and the last visible thread after a top-level submission",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Scroll to the new question with the editor expanded and follow the original question or answer again on reload",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Highlight the new question on a plain article and leave both messages unmarked when another comment is linked",
      ],
    ],
  },
  {
    issue: 151,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["unavailable-submission.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Check the direct question link once on entry and keep an unavailable destination separate from the address",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Add a question to the visible discussion without clearing the unavailable link notice or repeating the initial reads",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Mark the new question after opening an unavailable link and suppress that mark for a published destination",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Restore the unavailable link notice and reading position on reload after submitting a question",
      ],
    ],
  },
  {
    issue: 152,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["submission-pagination.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/utils/api.ts",
        "Request the next page of 20 questions in Best order after a top-level submission",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Merge the shifted page after posting without repeating the last question or its timestamp link",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Update the remaining thread count from the shifted page and hide Load more after the last page",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Keep the reader beside the newly loaded questions after posting and follow the original link only on reload",
      ],
      [
        "clients/comments-ui/src/components/frame.tsx",
        "Restore the discussion controls on a plain reload from the end of a paginated conversation",
      ],
    ],
  },
  {
    issue: 153,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends the comparisons from #134 and #151.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Submit a revision to the visible question while the address points to another question",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Apply the returned edit without rereading the discussion or changing its count and order",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Retain the unavailable notice and initial selection through a successful edit of a different question",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "After editing, highlight the next top-level submission only when the original link was unavailable",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Replace the edited question with its returned thread including an answer revised by another subscriber",
      ],
    ],
  },
  {
    issue: 154,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["repeated-pagination.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Keep Load more enabled and the first 20 questions in place through a second pending click",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Request the same Best page and limit for each click before the first response arrives",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show page two once with the answer under question 22 when two identical pages finish in either order",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Leave the final question available after both page-two reads and hide Load more after page three",
      ],
    ],
  },
  {
    issue: 155,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["pending-sort.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/sorting-form.tsx",
        "Choose Oldest while Best page two is pending and close the menu without moving the page",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Request Oldest page one independently of a manual Best append and reuse the discussion count",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Dim the current questions until the sort settles even when the manual page arrives first",
      ],
      [
        "clients/comments-ui/src/components/content/pagination.tsx",
        "Keep Load more enabled through the sort and expose the next Oldest page after a settled or earlier Best append",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Compare the visible order and next page when a late Best response arrives after Oldest",
      ],
    ],
  },
  {
    issue: 156,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["reply-reads.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/reply-form.tsx",
        "Answer the older of two questions from a plain Source article as a second subscriber",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Read the first page of the parent’s replies after posting a single answer",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Keep the other question and Best order in place while adding one to the discussion count",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Nest and temporarily highlight the one saved answer under the older question",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Reopen and cancel the same question’s reply editor after its answers change",
      ],
    ],
  },
  {
    issue: 157,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends reply-reads.test.ts from #156.
    operations: [
      [
        "clients/comments-ui/src/actions.ts",
        "Append the published answer when a stale list contains only the earlier answer",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Use the current reply list without duplicating the answer returned by the POST",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show both answers under the same question and mark only the new text after a stale read",
      ],
      [
        "clients/comments-ui/src/components/content/forms/reply-form.tsx",
        "Reopen the parent’s reply editor and cancel after recovering a missing answer",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Continue the thread line from the first answer to the next answer at both widths",
      ],
    ],
  },
  {
    issue: 158,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["deep-replies.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Limit a chain of six replies to four levels on desktop and three on a phone",
      ],
      [
        "clients/comments-ui/src/components/content/reply-tree.tsx",
        "Link the last visible answer to its first hidden child without marking it",
      ],
      [
        "clients/comments-ui/src/utils/thread-graph.ts",
        "Start a focused thread with the ancestor at the depth limit",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Restore the plain article and visible levels when the reader uses browser Back",
      ],
      [
        "clients/comments-ui/src/components/content/focused-thread.tsx",
        "Return from the focused thread to the parent link without marking the parent",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Show the full discussion at the heading with its composer and sorting control",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/reply-button.tsx",
        "Offer sign-up and sign-in when a guest chooses Reply in a focused thread",
      ],
    ],
  },
  {
    issue: 159,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Open the fifth answer directly on a public article and retain its fragment",
      ],
      [
        "clients/comments-ui/src/utils/thread-graph.ts",
        "Show replies four through six on desktop and three through six on a phone for the same link",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center the linked fifth reply on direct entry and reload while the ancestor heads the view",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Briefly mark only the fifth reply and keep the same messages in place after the mark fades",
      ],
      [
        "clients/comments-ui/src/components/content/focused-thread.tsx",
        "Return from a reloaded deep link to the ancestor in the main discussion without a highlight",
      ],
    ],
  },
  {
    issue: 160,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/components/content/buttons/reply-button.tsx",
        "Open a guest invitation for the last reply while keeping the focused discussion in place",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/like-button.tsx",
        "Ask guests to sign in for Like and Dislike without submitting a vote",
      ],
      [
        "clients/comments-ui/src/components/popups/cta-popup.tsx",
        "Show the publication and both guest choices in a desktop card or full phone panel",
      ],
      [
        "clients/comments-ui/src/components/popups/generic-popup.tsx",
        "Dismiss with Escape and leave focus on the selected discussion action",
      ],
      [
        "clients/comments-ui/src/components/popups/close-button.tsx",
        "Dismiss by the close icon without revealing the inline invitation or moving the discussion",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Pass the selected answer URL to Portal on sign-in and omit it on generic sign-in",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Replace the selected reply when a guest activates a second Reply before dismissing the invitation",
      ],
    ],
  },
  {
    issue: 161,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Distinguish a guest and a free reader on a public article after comments become paid-only",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/reply-button.tsx",
        "Invite guests and free members to join a paid discussion in place of opening a reply editor",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/like-button.tsx",
        "Open the paid invitation on Like and Dislike before either reader submits a new vote",
      ],
      [
        "clients/comments-ui/src/components/popups/cta-popup.tsx",
        "Keep the paid invitation above the focused thread and use the signed-in reader’s heavier heading",
      ],
      [
        "clients/comments-ui/src/components/popups/generic-popup.tsx",
        "Dismiss the paid invitation by keyboard or close icon without moving the thread",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Offer guest sign-in for the selected answer or send a free member directly to the plans screen",
      ],
    ],
  },
  {
    issue: 162,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Recheck the free reader’s participation on a new visit after a public discussion becomes paid-only",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/like-button.tsx",
        "Show the saved like or dislike on the final reply with its removal label and selected icon",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/like-button.tsx",
        "Check participation before removing an existing vote as well as before casting one",
      ],
      [
        "clients/comments-ui/src/components/popups/cta-popup.tsx",
        "Invite the free reader to upgrade while keeping the selected vote and focused discussion visible underneath",
      ],
      [
        "clients/comments-ui/src/components/popups/generic-popup.tsx",
        "Dismiss the invitation from a selected vote without losing the selection or changing the thread address",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Use the thread line color for the current background between the focused replies",
      ],
    ],
  },
  {
    issue: 163,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/components/content/focused-thread.tsx",
        "Keep the question as the parent when a subscriber replies from a focused thread",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Identify the sixth reply in the editor and as the immediate target of the seventh answer",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Refresh only the original question’s replies after posting in the focused view",
      ],
      [
        "clients/comments-ui/src/components/content/reply-tree.tsx",
        "Display the seventh answer on desktop and link to it at the phone depth limit",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Keep the phone position when the new answer is behind a link and center a visible answer without marking the old fragment",
      ],
      [
        "clients/comments-ui/src/utils/thread-graph.ts",
        "Open the seventh answer directly under the fourth reply on desktop or the sixth on a phone",
      ],
    ],
  },
  {
    issue: 164,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/components/content/focused-thread.tsx",
        "Keep the same focused discussion and address while editing an answer reached through Read more replies",
      ],
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Focus the fifth reply’s text at the end on opening Edit and keep the sixth reply visible",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Submit one PUT for the fifth answer with its ID and the revised paragraph",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Replace just the edited reply in the focused question’s list without rereading the count or first page",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show the edited label on the revised answer and return focus to the document after saving",
      ],
      [
        "clients/comments-ui/src/components/content/reply-tree.tsx",
        "Preserve reply 6 under the edited reply and show the revision again on reentering the thread",
      ],
    ],
  },
  {
    issue: 165,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends paged-answer.test.ts from #145.
    operations: [
      [
        "clients/comments-ui/src/index.tsx",
        "Keep the initial answer as the destination when the discussion fragment arrives during automatic pagination",
      ],
      [
        "clients/comments-ui/src/components/content-box.tsx",
        "Delay navigation to the discussion while waiting for the initial answer’s page",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Complete the automatic page read once when a reader returns to the same answer before it arrives",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center the loaded answer on a quick return and during motion without a competing scroll to the discussion",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Briefly highlight only the initial answer even when the discussion address remains after loading",
      ],
    ],
  },
  {
    issue: 166,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/components/content/threaded-replies.tsx",
        "Identify the published question that owns the visible answer in the full discussion",
      ],
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Open Edit at the end of the direct answer while its nested response remains visible",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Send the direct answer’s ID and revised HTML in a single PUT from the full discussion",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Update the answer in its question’s reply list without refreshing the count or the full discussion",
      ],
      [
        "clients/comments-ui/src/components/content/reply-tree.tsx",
        "Keep the nested response beneath the revised direct answer at the same depth",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show the edited label on the direct answer without highlighting a message or changing the article address",
      ],
    ],
  },
  {
    issue: 167,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends paged-answer.test.ts from #145.
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Wait for the linked answer’s parent page before presenting the initial discussion",
      ],
      [
        "clients/comments-ui/src/components/content-box.tsx",
        "Withhold the heading, count, editor, sorting controls and questions while the linked answer loads",
      ],
      [
        "clients/comments-ui/src/components/content/loading.tsx",
        "Center the spinner in the discussion column above the bottom inset",
      ],
      [
        "clients/comments-ui/src/images/icons/spinner.svg",
        "Show a rotating half ring while fetching the opening answer’s page",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Reveal the full discussion before centering the linked answer on entry or return during the same read",
      ],
    ],
  },
  {
    issue: 168,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Keep the reply text locked and the submit indicator visible until the reply list arrives",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Preserve the gap and the connector from the reply form to the existing answer during submission",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx",
        "Let the answering subscriber open Edit on the first answer while their second reply is pending",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show the revised first answer immediately after its PUT, even before the second reply appears",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Display both answers from the earlier list when it arrives after an edit and mark the new reply",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Read the persisted revision and both direct reply relationships on reload in either response order",
      ],
    ],
  },
  {
    issue: 169,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends deep-replies.test.ts from #158.
    operations: [
      [
        "clients/comments-ui/src/components/content/reply-tree.tsx",
        "Keep the first answer open for editing when the second direct answer arrives",
      ],
      [
        "clients/comments-ui/src/utils/hooks.ts",
        "Compare the unsaved text with the original answer when the reply list refreshes the editor",
      ],
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Check keyboard focus and the insertion point before continuing an edit without refocusing",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center and briefly highlight only the new reply while the first answer is still being edited",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Save the text produced by continued typing and verify both direct answers as the questioner and after reload",
      ],
    ],
  },
  {
    issue: 170,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends edit-comment.test.ts from #134.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Open a question containing a labeled link with the caret after the trailing words",
      ],
      [
        "clients/comments-ui/src/styles/iframe.css",
        "Show the accent color and underline on the same label in the editor and saved question",
      ],
      [
        "clients/comments-ui/src/utils/editor.ts",
        "Keep the existing relative link while deleting and retyping the text after it",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Send one linked paragraph on Save and a trailing hard break on unchanged Ctrl+Enter",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show the edited question with the same link and answer after saving and on both subscribers’ reloads",
      ],
    ],
  },
  {
    issue: 171,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends edit-comment.test.ts from #134.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Reopen the linked question after the shortcut and reload with the caret beyond the saved break",
      ],
      [
        "clients/comments-ui/src/utils/editor.ts",
        "Move one position left across the saved break and replace the words between the link and break",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Serialize one hard break when saving a second edit after Ctrl+Enter",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Send one PUT with the linked revision and the existing break to the original question endpoint",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Display the linked revision with its saved break and existing answer after a second edit and reload",
      ],
    ],
  },
  {
    issue: 172,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends edit-comment.test.ts from #134.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Reopen a linked question with text after a saved break and a linked answer with its own response",
      ],
      [
        "clients/comments-ui/src/utils/editor.ts",
        "Add text after a trailing break and revise it again after reloading the linked question",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Serialize each revised second line with the link and one hard break and the direct answer with its link alone",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Submit each linked revision once with the ID of the question or direct answer being edited",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show the revised question with its existing answer or the revised answer between the question and nested response",
      ],
    ],
  },
  {
    issue: 173,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends edit-comment.test.ts from #134.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Open a saved quote and a separate paragraph with the caret after its final break",
      ],
      [
        "clients/comments-ui/src/utils/editor.ts",
        "Move back across the final break and replace only the last word after the quote",
      ],
      [
        "clients/comments-ui/src/styles/iframe.css",
        "Indent and separate both quoted paragraphs from the following text in the editor and the discussion",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Serialize the two quoted paragraphs and the separate paragraph with one break on both an unchanged and a revised save",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Submit each save after a quote as one update to the original question",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show the edited label and the existing answer after saving the question with its quote",
      ],
    ],
  },
  {
    issue: 174,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends edit-comment.test.ts from #134.
    operations: [
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Follow a first-thread permalink to the author’s linked question or direct answer and revisit it after editing",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show the temporary highlight only on the selected paragraph outside the active editor",
      ],
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Open Edit during or after the highlight with the link intact and the caret after the final word",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Submit the revised text after a highlighted link without changing its destination or including the temporary mark",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Keep the original highlight deadline when Save replaces the question or direct answer and preserves its replies",
      ],
    ],
  },
  {
    issue: 175,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [], // Extends edit-comment.test.ts from #134.
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/edit-form.tsx",
        "Load both links in the author’s question or direct answer and focus the end on each visit",
      ],
      [
        "clients/comments-ui/src/utils/editor.ts",
        "Edit between and after two identical link labels without moving either destination",
      ],
      [
        "clients/comments-ui/src/components/content/forms/form.tsx",
        "Serialize the two links in order after each revision of the paragraph",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Submit each two-link revision once with only the target ID and the edited HTML",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Replace the two-link question or answer and show the edited label without losing the reply below it",
      ],
    ],
  },
  {
    issue: 176,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["report-comment.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx",
        "Offer reporting on another subscriber’s published message and keep guest and author actions distinct",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/not-author-context-menu.tsx",
        "Reach the responsive report command after Copy link by keyboard or pointer",
      ],
      [
        "clients/comments-ui/src/components/popups/generic-popup.tsx",
        "Open the report panel over the thread and dismiss it without a write before confirmation",
      ],
      [
        "clients/comments-ui/src/components/popups/report-popup.tsx",
        "Confirm once, show Sending and Sent and dismiss the successful report on desktop and phone",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Report the selected question or direct answer with one bodyless JSON POST",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Keep the reported message and replies visible while the staff queue gains the selected report",
      ],
    ],
  },
  {
    issue: 177,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["suspended-report.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Switch between the composer and the suspension notice on each fresh visit by the questioner",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Resolve the default support destination for the suspended member without opening mail",
      ],
      [
        "clients/comments-ui/src/components/content/commenting-disabled-box.tsx",
        "Show the reason for the missing composer and a keyboard accessible Contact support link",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Hide both own menus, reply buttons and voting controls but keep the other subscriber’s answer menu",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/like-count.tsx",
        "Preserve the selected thumb and read-only counts for the question, linked answer and response",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/not-author-context-menu.tsx",
        "Report the other subscriber’s answer from the only available menu during suspension",
      ],
    ],
  },
  {
    issue: 178,
    finding: "G15d",
    group: "clients/admin",
    tests: ["reported-answer.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Open the owner’s actions on the reported linked answer without selecting the question or its follow-up",
      ],
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Show one direct reply and one report on the linked answer throughout suspension and restoration",
      ],
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Navigate from View on post through View member to the commenting command on a direct answer",
      ],
      [
        "clients/admin/src/comments/components/disable-commenting-dialog.tsx",
        "Name the answering subscriber, focus the checkbox, cancel a checked choice and reopen with the option clear",
      ],
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Suspend the answering subscriber using the selected reply ID as the reason and restore commenting without hiding messages",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Mark every listed comment by the suspended subscriber and clear the indicator when commenting is restored",
      ],
    ],
  },
  {
    issue: 179,
    finding: "G15d",
    group: "clients/admin",
    tests: ["report-details.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Offer report details on a positive flag and keep the question’s zero informational",
      ],
      [
        "clients/admin/src/comments/components/comment-reports-modal.tsx",
        "Show the linked answer, article, author and reporting subscriber under the report count",
      ],
      [
        "clients/admin/src/comments/components/comment-reports-modal.tsx",
        "Focus OK, cycle through both answer links and dismiss by OK, Escape or outside click",
      ],
      [
        "clients/admin/src/members/member-format.ts",
        "Identify the two named subscribers by their display names and initials in the report dialog",
      ],
    ],
  },
  {
    issue: 179,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Request the selected answer’s report list only on opening the report dialog",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse the same report read on immediate dismissal and reopening in the same staff session",
      ],
    ],
  },
  {
    issue: 179,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/lib/ds-utils.ts",
        "Display the creation times of the fresh answer and its report as Just now",
      ],
      [
        "clients/shade/src/components/ui/tooltip.tsx",
        "Distinguish the Reports hint on the question from View reports on the linked answer",
      ],
    ],
  },
  {
    issue: 179,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Read reporter details under the staff comments route and deny guests and member-only sessions",
      ],
      [
        "ghost/core/server/api/endpoints/comment-reports.js",
        "Apply comment browse permissions and return the report collection and default pagination",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Return the reported answer’s reporter and the question’s empty result from the corresponding comment IDs",
      ],
      [
        "ghost/core/server/data/schema/schema.ts",
        "Keep each report ID and creation time across staff reads while preserving earlier report pairs",
      ],
      [
        "ghost/core/server/models/member.js",
        "Keep the reporter’s transient ID distinct from the public member UUID across both articles",
      ],
      [
        "ghost/core/server/services/members-events/last-seen-at-updater.js",
        "Expose both activity times for the free reporter who asked a question on the UTC publication",
      ],
      [
        "ghost/core/server/services/email-analytics/lib/queries.ts",
        "Include zero received and opened messages and a null open rate for the new reporter",
      ],
    ],
  },
  {
    issue: 180,
    finding: "G15d",
    group: "clients/admin",
    tests: ["admin-thread.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Open a positive direct reply count by pointer or keyboard and leave the zero outside the tab order",
      ],
      [
        "clients/admin/src/comments/components/thread-link.ts",
        "Address the selected answer with an encoded thread parameter",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Dismiss the selected thread without leaving its address in browser history",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-sidebar.tsx",
        "Display the article title and excerpt above the selected answer and its immediate response",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Show the question snippet only on the selected answer and nest the direct response once",
      ],
      [
        "clients/admin/src/comments/components/comment-content.tsx",
        "Keep the two labeled links distinct and underlined in the selected answer",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Show both subscriber names in full with fresh comment times on the desktop and phone",
      ],
    ],
  },
  {
    issue: 180,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Read the selected answer by ID with the Admin includes for a discussion with dislikes",
      ],
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Request the immediate replies using the two matching branches in ascending order with limit 100",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse both comment reads when the same owner immediately reopens the answer",
      ],
    ],
  },
  {
    issue: 180,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/sheet.tsx",
        "Focus Close on opening the right panel and dismiss by button, Escape or outside click",
      ],
      [
        "clients/shade/src/components/ui/tooltip.tsx",
        "Distinguish Replies from View replies and show the active link during keyboard navigation",
      ],
    ],
  },
  {
    issue: 180,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Require a staff identity for both thread reads from the Comments list",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Filter the flat staff list by immediate reply target before counting and paging",
      ],
      [
        "ghost/core/server/api/endpoints/comment-replies.js",
        "Filter explicit Admin detail includes and restore defaults if none remain",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Project the parent question snippet on the answer and the linked answer text on its response",
      ],
    ],
  },
  {
    issue: 181,
    finding: "G15d",
    group: "clients/admin",
    tests: ["admin-context.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Show a single line of parent text above each reply and preserve the complete text in the link",
      ],
      [
        "clients/admin/src/comments/components/thread-link.ts",
        "Address the question from its direct answer and the answer from the next response",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Keep the two subscriber names readable above the one-line reply context",
      ],
      [
        "clients/admin/src/comments/components/comment-content.tsx",
        "Tab backwards from Hide through the two article links in the answer to its question snippet",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Show parent context only when the selected message is itself a reply",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-sidebar.tsx",
        "Present the article and the selected question or answer above its one immediate response",
      ],
    ],
  },
  {
    issue: 181,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Load reply context in the main list with the same Admin relations as the selected message",
      ],
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Read the selected question or answer and its direct replies by separate paths",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse the pointer reads on keyboard entry without reusing the other message’s replies",
      ],
    ],
  },
  {
    issue: 181,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/sheet.tsx",
        "Focus Close after each snippet opens the panel and restore the list on Close or Back",
      ],
    ],
  },
  {
    issue: 181,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Provide plain snippets for the first-level and nested rows of the flat Admin list",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Distinguish the two replies on the original question from its one immediate answer",
      ],
      [
        "ghost/core/server/api/endpoints/comment-replies.js",
        "Omit report counts on the selected answer and retain the flag when listed beneath the question",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Deny the guest and each subscriber all four Admin thread requests made from reply context",
      ],
    ],
  },
  {
    issue: 182,
    finding: "G15d",
    group: "clients/admin",
    tests: ["admin-panel.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Follow the linked answer’s direct reply count inside its question by pointer or Enter",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Return through the selected answer’s parent snippet without showing a second snippet on the response",
      ],
      [
        "clients/admin/src/comments/components/thread-link.ts",
        "Change the thread selection in both directions while keeping each visit in browser history",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-sidebar.tsx",
        "Retain the same article title and excerpt while replacing the question and answer with the answer and response",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Dismiss the current question and use Back to reopen the preceding answer",
      ],
    ],
  },
  {
    issue: 182,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Switch both the single read and the direct reply filter when following a count inside the panel",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse both thread results throughout the return trip, Back and keyboard navigation",
      ],
    ],
  },
  {
    issue: 182,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/sheet.tsx",
        "Keep focus in the open panel when an activated link disappears and refocus Close after Back reopens it",
      ],
    ],
  },
  {
    issue: 182,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Separate the direct answer from the response to it on consecutive flat Admin thread pages",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return the question snippet for the selected answer on the second thread read",
      ],
      [
        "ghost/core/server/api/endpoints/comment-replies.js",
        "Preserve the report on the listed answer when the selected answer omits the report count",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Restrict both pairs of thread navigation reads to staff while leaving the public discussion unchanged",
      ],
    ],
  },
  {
    issue: 183,
    finding: "G15d",
    group: "clients/admin",
    tests: ["view-on-post.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Offer separate Comment actions for the selected answer and the response beneath it",
      ],
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Open the published article at the selected panel message in a separate tab without a referrer or opener",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-sidebar.tsx",
        "Keep the reported answer selected with its original parent context and direct response after closing each article",
      ],
    ],
  },
  {
    issue: 183,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/dropdown-menu.tsx",
        "Return focus to the correct trigger after following a link in a thread menu",
      ],
      [
        "clients/shade/src/components/ui/sheet.tsx",
        "Keep keyboard focus inside the answer panel between the two visits to Source",
      ],
    ],
  },
  {
    issue: 183,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Recognize a signed-in moderator separately from membership on a public discussion with a linked reply",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Resolve the current staff role once while all three public messages render",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Center the reply addressed by the new tab without selecting its parent",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Highlight the linked answer or its immediate response and keep the two article links intact",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Keep the signup invitation and omit the composer when the owner has no reader session",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Show the moderator the link back to Admin for the exact reply opened from the panel",
      ],
    ],
  },
  {
    issue: 183,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Check current staff roles on the article without embedding staff identity in shared HTML",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Restrict both thread reads to staff during the return trip from the public article",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Keep the single-read report count absent and the recorded report visible in the queue after visiting both reply links",
      ],
    ],
  },
  {
    issue: 184,
    finding: "G15d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Open the response beneath a reported answer as the moderation target on the published article",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Offer a separate route to moderate the last response without acting on the reported answer",
      ],
    ],
  },
  {
    issue: 184,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["source-moderation.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/actions.ts",
        "Keep the hidden reply in the open discussion and read back its published content on Show",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Moderate the selected response and reread it without impersonating a subscriber",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Dim the hidden response and replace its reader actions with the staff visibility label and menu",
      ],
      [
        "clients/comments-ui/src/components/content/content-title.tsx",
        "Count two visible comments while the owner retains three messages and restore the third on Show",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/more-button.tsx",
        "Reopen the menu on the retained response after hiding it in the same article",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Remove Copy link while the reply is hidden and keep View in admin beside Show comment",
      ],
    ],
  },
  {
    issue: 184,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Submit the selected ID and visibility through the Admin comments endpoint from the public article",
      ],
      [
        "ghost/core/server/api/endpoints/comments.js",
        "Use the staff edit route for the owner while denying the guest and both subscribers the same moderation action",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the article comment list, the question’s replies and the final response after each staff status edit",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Persist the final reply’s status changes without altering the report on its parent or either subscriber’s permission",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Omit the two staff-only count relations on a moderation edit while loading both on the default staff read",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Keep the hidden leaf text out of reader detail responses while staff retain the original paragraph",
      ],
    ],
  },
  {
    issue: 185,
    finding: "G15d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Address the reported answer on Source before changing that answer’s visibility",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Select the first action menu of the answer thread while leaving the response intact",
      ],
    ],
  },
  {
    issue: 185,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer Hide and Show for a reply that has a direct response without offering pinning",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Retain the hidden answer and its response in the same article and refresh the answer on Show",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Dim the two links only for the owner and preserve the visible response below the reader placeholder",
      ],
      [
        "clients/comments-ui/src/components/content/content-title.tsx",
        "Count the surviving response and omit the hidden answer from the discussion total",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Change the reported answer twice through the staff session and read its restored content and report count",
      ],
    ],
  },
  {
    issue: 185,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/comments.js",
        "Allow the owner alone among the four viewers to moderate the reported answer",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the question’s reply list, post discussion and reported answer when the answer changes visibility",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Preserve the original report and subscriber permissions while the reported answer is hidden and restored",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Keep the response attached to the hidden answer but exclude that answer from both public counts on the question",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact the two links and the response snippet on reader lists and detail reads until Show restores them",
      ],
    ],
  },
  {
    issue: 186,
    finding: "G15d",
    group: "clients/admin",
    tests: ["view-in-admin.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/comments.tsx",
        "Open one reply without list filters and push a clean Comments address on Show all comments",
      ],
      [
        "clients/admin/src/comments/analytics/comments-analytics-helpers.ts",
        "Bound the default list after Show all comments to 3660 days ending at the next publication midnight",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Render the linked reply alone with its author, post title, parent snippet, Hide and action menu",
      ],
      [
        "clients/admin/src/comments/components/thread-link.ts",
        "Keep the selected ID in the links to the parent and direct replies on the single row",
      ],
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Distinguish the reported answer with a reply from the unreported response with no replies",
      ],
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Open the corresponding Source article from each of the two messages in the answer panel",
      ],
    ],
  },
  {
    issue: 186,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Request up to 100 newest rows with reply context, counts and either the selected ID or the default date bounds",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse the selected reply on immediate Back without another comments request",
      ],
    ],
  },
  {
    issue: 186,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Follow the owner’s View in admin link for the published answer or response without passing the article referrer",
      ],
    ],
  },
  {
    issue: 186,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/button.tsx",
        "Activate Show all comments below the selected message by pointer or Enter",
      ],
    ],
  },
  {
    issue: 186,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/comments.js",
        "Require staff browse permission for the exact list address used by View in admin",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Forward the selected ID or half-open creation range to the flat staff list",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Return the selected nested message with its own parent, post, author and counts and preserve the report on the answer",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Apply ID and creation bounds before counting and paging the nondeleted Admin rows",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Show the question snippet for the answer and the linked answer’s plain text for the response in both lists",
      ],
    ],
  },
  {
    issue: 187,
    finding: "G15d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/comments/comments.tsx",
        "Switch from the hidden reply to the dated list and restore the ID selection on Back",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Dim the hidden reply’s portrait and context while retaining Show and Comment actions in the selected and full lists",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Dim the hidden author and post line while leaving the Hidden badge at full opacity",
      ],
      [
        "clients/admin/src/comments/components/comment-content.tsx",
        "Display the hidden answer’s two links or the hidden response at half opacity for staff",
      ],
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Keep the hidden answer’s reply link and report available and the hidden response’s zero counts inactive",
      ],
    ],
  },
  {
    issue: 187,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Load the hidden reply by ID with its author, post, counts and parent and then request the default dated list",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Restore the hidden reply from the selected list on immediate Back without another browse",
      ],
    ],
  },
  {
    issue: 187,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Open Admin from the hidden reply’s menu without Copy link and keep Show comment available on return",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Retain the hidden reply during a separate Admin visit and restore it on the original article",
      ],
    ],
  },
  {
    issue: 187,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/badge.tsx",
        "Distinguish the Hidden label from the faded reply header on both list views",
      ],
    ],
  },
  {
    issue: 187,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/comments.js",
        "Restrict both hidden reply selections and visibility changes to the staff owner among the four visitors",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Preserve the report, author permissions and staff context through the hidden list visit and restoration",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Keep hidden replies in the staff list and staff counts while excluding them from the public totals",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Retain the hidden answer’s original snippet for the staff response row while redacting it on fresh reader views",
      ],
    ],
  },
  {
    issue: 188,
    finding: "G15d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Follow the hidden answer’s one-reply link while keeping the response’s zero inactive",
      ],
      [
        "clients/admin/src/comments/components/thread-link.ts",
        "Preserve the hidden answer ID in links to both its own thread and the question",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Replace the dismissed panel’s URL with the encoded hidden selection before Back",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-sidebar.tsx",
        "Show the selected hidden reply’s article title and excerpt above its discussion",
      ],
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Dim the hidden answer’s portrait and question context independently of its visible response and actions",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Dim the hidden answer’s author and timestamp and keep the Hidden badge at full opacity in the panel",
      ],
      [
        "clients/admin/src/comments/components/comment-content.tsx",
        "Display the two staff links at half opacity and the response text at full strength inside the thread",
      ],
    ],
  },
  {
    issue: 188,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Read the hidden answer with the staff includes and its immediate responses in ascending order",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse the selected hidden answer on dismissal and immediate Back without another list request",
      ],
    ],
  },
  {
    issue: 188,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Keep the original Source discussion open while staff inspect the hidden thread in another tab",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Restore the reported answer in the same article after returning from its hidden thread",
      ],
    ],
  },
  {
    issue: 188,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/sheet.tsx",
        "Focus Close when the hidden thread opens and return focus to the page on button or Escape dismissal",
      ],
      [
        "clients/shade/src/components/ui/badge.tsx",
        "Show the Hidden badge beside the dimmed thread author at desktop and phone widths",
      ],
    ],
  },
  {
    issue: 188,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Require staff access to the selected list and both hidden thread reads",
      ],
      [
        "ghost/core/server/api/endpoints/comment-replies.js",
        "Omit reports from the selected hidden answer detail while keeping the list flag active",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Keep the hidden answer snippet on the staff response and redact it from the same response for readers",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Keep the original report and commenting permissions through thread inspection and restoration",
      ],
    ],
  },
  {
    issue: 189,
    finding: "G15d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Replace Show with Hide on the restored answer while keeping the published response in the open thread",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Remove the Hidden badge and restore the portrait, name and time to full strength",
      ],
      [
        "clients/admin/src/comments/components/comment-content.tsx",
        "Restore the two linked phrases and their parent context to full opacity without changing the response",
      ],
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Retain the reported answer’s one reply and the separate list and panel report counts after Show",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Keep the single published answer selected on closing the refreshed thread and returning via Back",
      ],
    ],
  },
  {
    issue: 189,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Publish the hidden answer by ID from the open thread with one status update",
      ],
      [
        "clients/admin-x-framework/src/utils/api/hooks.ts",
        "Invalidate the visible selection and both thread queries on successful restoration",
      ],
      [
        "clients/admin-x-framework/src/utils/query-client.ts",
        "Reuse the refreshed answer selection on dismissal and Back without another discussion request",
      ],
    ],
  },
  {
    issue: 189,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/actions.ts",
        "Keep the open article’s local hidden answer and reduced count through restoration in another tab",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show the owner a dimmed answer before reload and the complete published controls after reload",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer Show comment on return to the existing tab and Hide comment after reloading the article",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Keep the public permalink rows when a staff-only owner reloads the restored answer",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Read the first staff page in Best order after resolving the moderator role on a comment permalink",
      ],
    ],
  },
  {
    issue: 189,
    finding: "G15d",
    group: "clients/shade",
    tests: [],
    operations: [
      [
        "clients/shade/src/components/ui/sheet.tsx",
        "Focus the open thread after Show and the page body after closing the restored thread",
      ],
    ],
  },
  {
    issue: 189,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Require staff access to restore an answer and reload the staff discussion for its post",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the post discussion, parent replies and individual answer when publishing a hidden reply",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Restore only the reported answer without changing the response, report or commenting permissions",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return the original answer HTML and response snippet to fresh readers after staff restoration",
      ],
    ],
  },
  {
    issue: 190,
    finding: "G15d",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/comments/components/comment-thread-list.tsx",
        "Show a hidden answer from its Admin thread after opening the menu on a redacted Source reply",
      ],
      [
        "clients/admin/src/comments/components/comments-list.tsx",
        "Retain the reported answer selection on dismissal and Back after the staff permalink visit",
      ],
    ],
  },
  {
    issue: 190,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/comments.ts",
        "Publish the answer by ID after following View in admin from a hidden answer with no displayed body",
      ],
      [
        "clients/admin-x-framework/src/utils/api/hooks.ts",
        "Refresh the selected answer, thread detail and reply list after restoring a reply reached from an unavailable link",
      ],
    ],
  },
  {
    issue: 190,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Distinguish a staff visit to the plain article from a reload at a hidden answer and a failed staff browse",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Request the first staff page once in Best order on a fresh visit while the reported answer is hidden",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Keep the public count at two while the owner sees controls for three messages",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Show the unavailable notice on the hidden answer fragment and omit it on a plain visit",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the hidden author and visible response when the owner sees a redacted answer without a body",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer View in admin and Show comment on the hidden reply with and without the two links",
      ],
    ],
  },
  {
    issue: 190,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Resolve the staff role before fetching the post discussion on a visit to the hidden answer",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Deny the staff discussion and visibility change to the guest and both subscribers while the answer is hidden",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return a null public answer body and removed snippet while retaining the original HTML and snippet on the staff page",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the discussion, direct replies and answer on Hide and after Show from the revisited answer",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Preserve the report and both subscribers’ commenting permissions across the hidden visits and restoration",
      ],
    ],
  },
  {
    issue: 191,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Resolve the same answer fragment as missing while hidden and available after Show and reload",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Replace the redacted reply with its newly read detail and increment the public count once",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Read the published answer by ID without a member UUID immediately after Show comment",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Keep the initial unavailable notice after Show until the restored link reloads",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Highlight the restored answer only on reload and let the mark fade",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Restore the two linked phrases and four controls above the published response in place",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Activate Show comment on an answer without a body and offer Hide comment again after publication",
      ],
    ],
  },
  {
    issue: 191,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Send the owner’s status update for the hidden answer followed by a single staff detail request",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Refuse moderation by the guest and both subscribers before and after the owner restores the redacted answer",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return the restored public HTML and reply snippet without exposing staff fields or the report",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the article discussion, parent replies and answer detail when Show follows a hidden permalink reload",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Retain the original report, response relationship and both posting permissions through Show on Source",
      ],
    ],
  },
  {
    issue: 192,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Enable Hide and Show for the selected question and retain its View in admin destination",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Hide the question and restore it in place while keeping the reported answer and response visible",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Follow Show on the question with one staff detail read without a member UUID",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Dim only the hidden question for staff and show a placeholder above both replies for readers",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Count both replies throughout the question’s visibility changes",
      ],
    ],
  },
  {
    issue: 192,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Route the two question status writes and the restoration read through the owner’s staff session",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Reject moderation of the question by guests and both subscribers in all three states",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact the hidden question in public listings and details while preserving both links and the response snippet",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the post discussion and question detail on both changes to the top-level status",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Change the question status without changing the reported answer, nested response or either subscriber’s permission",
      ],
    ],
  },
  {
    issue: 193,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Use the staff question body on a plain visit but keep public rows on a hidden question link",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Render a hidden question above the linked answer and response for the returning owner",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer Show comment on the revisited question with or without its body",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Restore the revisited question in place and count it once alongside the two replies",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Request the full published question once after Show from each return path",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Preserve the initial unavailable question notice through Show and clear it on reload",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Highlight the restored question only on the next reload of its link",
      ],
    ],
  },
  {
    issue: 193,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Confirm the staff role before browsing the hidden question on either return path",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Refuse a staff browse and restoration by all three readers returning to the hidden question",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Provide the full hidden question to the owner and null public HTML above the two published replies",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the article discussion and question detail on restoration from each revisit",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Keep the original report and both posting permissions when the returning owner shows the question",
      ],
    ],
  },
  {
    issue: 194,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["hidden-questions.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Check the staff role and load the initial discussion even when the only question is hidden",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show the author and dimmed body of a hidden question without replies only to the moderator",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Keep Show comment available for the returning owner on an otherwise absent question",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Use the published count for the invitation even with one hidden question visible to the owner",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Remove the sort control while only one of two questions is public",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Show a hidden question without replies in place and restore the public count once",
      ],
    ],
  },
  {
    issue: 194,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Confirm the owner role on a plain Source article with no visible questions",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Refuse staff reads and restoration by readers when the hidden question has no replies",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Keep hidden questions without descendants out of public lists while retaining their staff positions",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact the hidden question detail even for its author when there are no replies",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the article and question detail on Hide and Show without a replies path",
      ],
    ],
  },
  {
    issue: 195,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["pin-question.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Resolve staff access to pin controls independently of the member editor",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Switch between Pin comment and Unpin comment on the published question",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the pin on the older question’s byline as the thread changes position",
      ],
      [
        "clients/comments-ui/src/components/content/pinned-label.tsx",
        "Offer Unpin on the owner’s label and a static Pinned label to readers",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Refresh the current Best order after a pin or either unpin action",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Request the first staff discussion page in Best order without member impersonation",
      ],
    ],
  },
  {
    issue: 195,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Send the selected question ID and pin boolean once per Source action",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Require a staff session to pin or unpin from a public discussion",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Set and clear the selected published question’s pin without editing the reported answer",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Promote the older pinned question ahead of the newer question at equal scores",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return the published pin state in the public listing and detail without staff report data",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the discussion and question detail after a Source pin change",
      ],
    ],
  },
  {
    issue: 196,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Use the complete staff page on a plain return to a hidden pinned question",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Dim the pinned question alone for staff and preserve both replies under the reader placeholder",
      ],
      [
        "clients/comments-ui/src/components/content/pinned-label.tsx",
        "Retain the owner’s Unpin button while the public label is absent",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer Show comment beside Unpin comment on the hidden question without a copy link",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Preserve pin state and change the public count by one on Hide and Show",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Read the restored pinned question once after Show and skip the detail read after Hide",
      ],
    ],
  },
  {
    issue: 196,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Send just the ID and status when hiding and showing the pinned question on Source",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Deny the guest and both subscribers staff reads and changes to the hidden pin",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Keep the original pin through hidden and published status changes",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Suppress priority for the hidden public placeholder but keep the staff pin first in Best",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Mask the hidden question body and pin on public lists and details while keeping both replies",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the public discussion and pinned question detail after both moderation writes",
      ],
    ],
  },
  {
    issue: 197,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Restore the unpinned hidden question from the staff discussion on a plain visit",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Enable Pin comment beside Show comment after unpinning the hidden question",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Move the dimmed question between positions without dimming its answer or response",
      ],
      [
        "clients/comments-ui/src/components/content/pinned-label.tsx",
        "Remove the owner’s Unpin button on the hidden question and restore it after pinning again",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Refresh Best after each hidden pin change without changing the visible comment count",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Request the same first staff page after removing and adding a hidden pin",
      ],
    ],
  },
  {
    issue: 197,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Send the hidden question ID and pin boolean without a status change",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Refuse changes to the hidden question’s pin from the guest and both subscribers",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Clear and reset the pin on a hidden question while preserving its status",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Use the latest hidden pin to order the staff discussion without moving the public placeholder",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Keep a false pin and null body on reader lists and details across hidden pin changes",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Identify the discussion and question detail for invalidation after removing and adding the hidden pin",
      ],
    ],
  },
  {
    issue: 198,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Recover both pins and their order when the owner reloads after the repeat",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Select each question in turn and offer Unpin on the older of two pinned questions",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the linked answer and response with the older question as it moves past the newer pin",
      ],
      [
        "clients/comments-ui/src/components/content/pinned-label.tsx",
        "Show two independent owner controls or two static reader labels and activate the last remaining pin",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Refresh Best when the owner adds a second pin or removes one of two pins",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Read both pin states together on page one after each menu or byline action",
      ],
    ],
  },
  {
    issue: 198,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Address each pin write to the selected question after the two rows exchange places",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Reject pin changes to either question by guests and subscribers including the two question authors",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Preserve the first pin time on a repeated true value and clear each pin separately",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Order two published questions by descending pin time before the Best tie-break on staff and public reads",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Expose each published pin independently in public lists and both question details through both removals",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Identify the public discussion and the selected detail for invalidation even when the first pin is repeated",
      ],
    ],
  },
  {
    issue: 199,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/forms/sorting-form.tsx",
        "Select Newest, Oldest and Best with a hidden pin and show the selected label",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Choose the staff or public discussion after each change of order while the older question is hidden",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Request page one in the selected order for a moderator without a reader session",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Read each selected order through the public discussion for a guest and two subscribers",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Keep the hidden question dimmed for staff and its two visible replies under the reader placeholder as it moves",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Keep Show and Unpin available after each sort and show the question after returning to Best",
      ],
      [
        "clients/comments-ui/src/components/content/pinned-label.tsx",
        "Retain the owner’s Unpin button across sorts and restore static reader pins on Show",
      ],
    ],
  },
  {
    issue: 199,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Forward the owner’s selected order to the staff post discussion while the first question is hidden",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Reserve the sorted staff discussion and restoration of the hidden pin for authorized staff",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Include the hidden pin on sorted staff pages and keep the visible reply path on public pages",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Order the hidden pin first for staff and apply the selected order to its public placeholder",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return the hidden question with a null body and false pin in each sorted reader response",
      ],
    ],
  },
  {
    issue: 200,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Replace the public first page on a plain owner visit when a hidden last reply is absent",
      ],
      [
        "clients/comments-ui/src/utils/admin-api.ts",
        "Read the staff discussion on return and the final reply after Show without a member session",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Display the dimmed response under the linked answer for staff and omit its row for readers",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer View in admin and Show comment on the last reply when the owner returns",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Restore the final reply from the plain article and increase the visible count once",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Show the public count of two alongside three staff rows on a plain visit",
      ],
    ],
  },
  {
    issue: 200,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Use the staff session for the plain revisit and restoration of the last reply",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Reserve the hidden response in the staff discussion and its status changes for moderators",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Return the hidden last reply to staff and preserve the report on its answer through Show",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Exclude a hidden last reply and its contribution to reply counts from public lists",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact the hidden response in reader detail while preserving its parent and reply target",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the discussion, question replies and response detail on Hide and Show of the last reply",
      ],
    ],
  },
  {
    issue: 201,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Keep the public rows on the hidden response link even after a successful staff browse",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Read the last reply separately on each direct reload but skip its detail on the plain visit",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Announce the unavailable response alongside the two remaining comments",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Omit the hidden final reply from a direct visit and mark only its body after restoration",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Follow the same fragment after Show and clear the highlight on the restored response",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Allow Show on the plain article when the hidden reply link has no response menu",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Restore the response in a second tab before reloading the original link",
      ],
    ],
  },
  {
    issue: 201,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Load both staff discussions and restore the response in the plain tab using the owner session",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Check staff access to the response status and discussion independently of the linked viewer",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Retain the reported answer and posting permissions across direct visits and restoration of the final reply",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Return the missing response to staff on both visits while excluding it from public reply lists until Show",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Preserve the question and answer IDs on each direct lookup while withholding the hidden response body",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Name the same discussion, replies and detail in invalidation headers for Hide and Show from separate tabs",
      ],
    ],
  },
  {
    issue: 202,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Keep the empty or one-question public list on a hidden question link despite a successful staff browse",
      ],
      [
        "clients/comments-ui/src/utils/api.ts",
        "Request the linked question detail in addition to the count and public page on direct visits",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Place the unavailable notice above the empty or remaining discussion and restore sorting with the second question",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Invite guests and the linked staff owner to start or join according to the published question count",
      ],
      [
        "clients/comments-ui/src/components/content/forms/main-form.tsx",
        "Set the subscriber prompt on an empty question link and after the hidden question returns",
      ],
      [
        "clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts",
        "Follow the unchanged fragment to the restored question alone after Show in a separate tab",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer restoration on the plain article when the owner has no question menu at the hidden link",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Restore the question once from a second tab while retaining the original direct link",
      ],
    ],
  },
  {
    issue: 202,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Resolve the staff session on both tabs when a question link has no visible target",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Restrict the full discussion and restoration of the linked question to the staff owner among these viewers",
      ],
      [
        "ghost/core/server/web/comments/routes.js",
        "Return the public count for each linked visit even when the only question is hidden",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Distinguish the empty or single public page from the complete staff page on the hidden question link",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Keep the linked question ID and status but redact its hidden body for every public detail read",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Change the linked question status without changing its author, the other question or either posting permission",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Invalidate the question detail and discussion on Hide from the link and Show from the plain tab",
      ],
    ],
  },
  {
    issue: 203,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["hidden-only-answer.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Load both staff messages on a plain visit after the public discussion loses its last answer",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Render a placeholder for the hidden question only while the sole answer is public",
      ],
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Invite the owner to start a conversation even with two hidden messages still on screen",
      ],
      [
        "clients/comments-ui/src/components/content/forms/main-form.tsx",
        "Switch the prompt for both subscribers as the only answer leaves and reenters the public discussion",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Remove Best when hiding the question leaves one answer and restore it only when both messages return",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer Show on the only hidden answer and then on its still hidden question",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Hide the question and its answer in order and restore the reply before its parent",
      ],
    ],
  },
  {
    issue: 203,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Resolve the staff role for an empty public thread and moderate both levels on the plain article",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Require staff access to list or restore either message when both are hidden",
      ],
      [
        "ghost/core/server/web/comments/routes.js",
        "Serve the article count and public page as the only answer disappears and returns below a hidden parent",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Drop a hidden root with its sole hidden answer and restore its public path when the answer alone returns",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact each hidden message on direct public reads including by its own author",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Republish the sole answer independently of the hidden question without changing either member’s posting rights",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Distinguish the invalidation paths for changes to a hidden thread and changes to its only answer",
      ],
    ],
  },
  {
    issue: 204,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/actions.ts",
        "Refresh the question before restoring the only hidden answer in the same tab",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Show only the restored question to readers while staff retain the dimmed answer",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Offer Show on the hidden answer after its question returns",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Restore Best only when the answer rejoins the visible question",
      ],
      [
        "clients/comments-ui/src/components/content/forms/main-form.tsx",
        "Return both subscribers to the Join prompt when only the question returns",
      ],
    ],
  },
  {
    issue: 204,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Refresh first the question and then the answer through the owner's Admin session",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Apply different reply visibility to the moderation response and subsequent staff read",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Restore a question without publishing its only hidden answer",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Omit the hidden leaf from the question edit and count it again on the staff read",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Return the question without the hidden answer in the edit and include that answer on the staff detail",
      ],
    ],
  },
  {
    issue: 205,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Tab from the answer timestamp to moderation on published and hidden rows",
      ],
      [
        "clients/comments-ui/src/components/content/buttons/more-button.tsx",
        "Open and reopen the answer menu from its focused trigger",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx",
        "Dismiss from the last moderation action and return by reverse Tab",
      ],
      [
        "clients/comments-ui/src/components/iframe.tsx",
        "Deliver Escape from a focused answer action to the menu listener",
      ],
      [
        "clients/comments-ui/src/utils/hooks.ts",
        "Position the answer menu while a keyboard user moves through its controls",
      ],
      [
        "clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx",
        "Tab through the owner actions on the answer before and after Hide",
      ],
      [
        "clients/comments-ui/src/actions.ts",
        "Activate Hide and Show on the only answer with Enter",
      ],
    ],
  },
  {
    issue: 205,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/src/admin-auth/message-handler.js",
        "Submit the selected keyboard action from the article after reopening the menu",
      ],
      [
        "ghost/core/server/services/comments/comments-controller.js",
        "Process the two keyboard moderation updates and subsequent staff read",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Redact the hidden answer on fresh public reads after keyboard moderation",
      ],
    ],
  },
  {
    issue: 206,
    finding: "G15d",
    group: "clients/admin",
    tests: ["bulk-suspension.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/disable-commenting-dialog.tsx",
        "Confirm the checked choice by keyboard on a reported answer",
      ],
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Disable commenting with the answer ID and the checked option, then enable from the same hidden row",
      ],
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Distinguish a member restriction from the hidden status of two comments on different articles",
      ],
      [
        "clients/admin/src/comments/components/comment-metrics.tsx",
        "Keep the original report and direct reply on the answer through a bulk hide and permission change",
      ],
    ],
  },
  {
    issue: 206,
    finding: "G15d",
    group: "clients/admin-x-framework",
    tests: [],
    operations: [
      [
        "clients/admin-x-framework/src/api/members.ts",
        "Send hide_comments with the answer reason and refresh the Admin list after both permission changes",
      ],
    ],
  },
  {
    issue: 206,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Switch from the main form to the disabled notice on both articles, including the empty discussion",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Preserve the visible response below the hidden answer after restoring commenting",
      ],
    ],
  },
  {
    issue: 206,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/member-commenting.ts",
        "Apply the owner’s checked suspension and clear the reason on enable",
      ],
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Limit hiding to published messages from the suspended subscriber and keep them hidden on enable",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Apply the checked bulk status update across articles while preserving the report and relationships",
      ],
      [
        "ghost/core/server/web/comments/routes.js",
        "Refuse a new top-level comment on each article during the suspension",
      ],
      [
        "ghost/core/server/models/comment.js",
        "Count published replies while retaining the path through a bulk-hidden answer",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Withhold both bulk-hidden bodies and redact the response snippet even after commenting resumes",
      ],
    ],
  },
  {
    issue: 207,
    finding: "G15d",
    group: "clients/admin",
    tests: ["suspension-expiry.test.ts"],
    operations: [
      [
        "clients/admin/src/comments/components/comment-header.tsx",
        "Clear the disabled indicator when the answering subscriber’s suspension expires",
      ],
      [
        "clients/admin/src/comments/components/comment-menu.tsx",
        "Offer Enable commenting during the suspension and Disable commenting after expiry",
      ],
    ],
  },
  {
    issue: 207,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: [],
    operations: [
      [
        "clients/comments-ui/src/app.tsx",
        "Determine commenting access from the effective permission on each new article visit",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Replace the answering subscriber’s disabled notice with the main form after expiry",
      ],
      [
        "clients/comments-ui/src/components/content/comment.tsx",
        "Restore actions on the question, answer and response after the temporary restriction ends",
      ],
    ],
  },
  {
    issue: 207,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/member-commenting.ts",
        "Accept the owner’s future expires_at and hide_comments set to false for a reported answer’s author",
      ],
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Save the temporary restriction without hiding the reported answer or its response",
      ],
      [
        "ghost/core/server/services/members/commenting/member-commenting-codec.ts",
        "Preserve the reason and ISO expiry across member reads and successful posting",
      ],
      [
        "ghost/core/server/services/members/commenting/member-commenting.ts",
        "Allow commenting after the deadline while retaining the disabled flag",
      ],
      [
        "ghost/core/server/models/member.js",
        "Recompute can_comment from the same restriction on a fresh member read",
      ],
      [
        "ghost/core/server/services/members/utils.js",
        "Return both effective permission and the retained restriction to the signed-in answer author",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Keep the restriction and report count in staff rows and out of public threads across expiry",
      ],
      [
        "ghost/core/server/web/comments/routes.js",
        "Reject a top-level comment before expiry and accept the same submission afterwards",
      ],
    ],
  },
  {
    issue: 208,
    finding: "G15d",
    group: "clients/comments-ui",
    tests: ["support-address.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/utils/api.ts",
        "Use the calculated support address from the publication settings on a fresh article",
      ],
      [
        "clients/comments-ui/src/app.tsx",
        "Give the suspended reader’s discussion the support address for this publication",
      ],
      [
        "clients/comments-ui/src/components/content/content.tsx",
        "Show the support notice only to the suspended subscriber while preserving the other reader’s form",
      ],
      [
        "clients/comments-ui/src/components/content/commenting-disabled-box.tsx",
        "Keep Contact support keyboard accessible and address it to the saved recipient",
      ],
    ],
  },
  {
    issue: 208,
    finding: "G15d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Default members_support_address to noreply on the publication",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/settings.js",
        "Accept the owner’s members_support_address setting as an editable key",
      ],
      [
        "ghost/core/server/api/endpoints/utils/validators/input/settings.js",
        "Reject a malformed support address with the setting key and email validation context",
      ],
      [
        "ghost/core/server/services/settings/settings-bread-service.js",
        "Save the custom support address immediately on a self-hosted publication without managed mail",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Persist the new support address across independent publication settings reads",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Return the refreshed support fields and invalidate cached reads on an authorized save",
      ],
      [
        "ghost/core/server/services/settings-helpers/settings-helpers.js",
        "Expand noreply at the publication domain and retain a full custom support email",
      ],
      [
        "ghost/core/server/services/settings/settings-service.js",
        "Derive support_email_address independently of the default mail sender",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/settings.js",
        "Expose the saved and calculated support fields through separate Admin groups and keyed public settings",
      ],
    ],
  },
  {
    issue: 209,
    finding: "G15d",
    group: "clients/portal",
    tests: ["portal-support.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Load the calculated support address with the site settings on a fresh Portal visit",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Use the publication’s calculated support address for an account with the default or a custom recipient",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx",
        "Give the signed-in subscriber’s account footer the current support recipient",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx",
        "Offer the account Contact support link with keyboard focus and the resolved mailto destination",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx",
        "Open email preferences from Manage with two active newsletters and no suppression",
      ],
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Open Get help without submitting a change to the subscriber’s newsletter selection",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Use the publication’s default sender when the first newsletter has no sender override",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Show the member email and both sender instructions with a keyboard accessible link to the displayed support address",
      ],
    ],
  },
  {
    issue: 210,
    finding: "G15d",
    group: "clients/portal",
    tests: ["empty-plans.test.ts"],
    operations: [
      [
        "clients/portal/src/app.jsx",
        "Open account plans for a free subscriber from the direct link and the paid discussion prompt",
      ],
      [
        "clients/portal/src/components/pages/account-plan-page.jsx",
        "Give a free subscriber the Choose a plan heading on the empty plans screen",
      ],
      [
        "clients/portal/src/components/pages/account-plan-page.jsx",
        "Show the no-plans message without a selector, checkout action or support link",
      ],
      [
        "clients/portal/src/components/common/back-button.tsx",
        "Return from empty plans to Account Home with the subscriber’s support link intact",
      ],
      [
        "clients/portal/src/components/common/close-button.tsx",
        "Offer Close popup after Back without changing the subscriber’s account",
      ],
      [
        "clients/portal/src/components/common/powered-by.tsx",
        "Offer the Ghost credit after the two controls on the empty plans screen",
      ],
      [
        "clients/portal/src/components/popup-modal.jsx",
        "Handle keyboard entry and desktop Escape from the focused Close control on empty plans",
      ],
      [
        "clients/portal/src/actions.js",
        "Dismiss plans to the publication homepage or originating article, including after visiting Account Home",
      ],
    ],
  },
  {
    issue: 211,
    finding: "G15d",
    group: "clients/portal",
    tests: ["portal-help.test.ts"],
    operations: [
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Enter help from Manage without making the preferences page a retained profile destination",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Offer the keyboard-accessible account settings area button in the subscriber address instruction",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Open the same profile by keyboard from Edit and set Account Home as its return destination",
      ],
      [
        "clients/portal/src/components/pages/account-profile-page.jsx",
        "Present Back before Close, a blank Name, the current subscriber email and Save on both profile visits",
      ],
      [
        "clients/portal/src/components/common/close-button.tsx",
        "Give the help and profile dismissal button the name Close popup",
      ],
      [
        "clients/portal/src/components/popup-modal.jsx",
        "Enter help and the profile at Back on the first Tab after switching pages",
      ],
      [
        "clients/portal/src/actions.js",
        "Restore the page that opened the profile and retain its identity through Back",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Reopen help with the same subscriber, sender instructions and support destination after profile Back",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Return from a fresh help screen to preferences and from help after a profile visit to Account Home",
      ],
      [
        "clients/portal/src/actions.js",
        "Dismiss newsletter help over the homepage or the Source article where the reader opened Account",
      ],
    ],
  },
  {
    issue: 212,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-change.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/account-profile-page.jsx",
        "Edit only the subscriber address and discard the unsaved value on Back",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Offer the free subscriber an address update through the existing newsletter help shortcut",
      ],
      [
        "clients/portal/src/actions.js",
        "Check for a changed email separately from other profile fields and send the blank profile update for an unnamed member",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Read the current identity and POST it with the new address to the member email endpoint",
      ],
      [
        "clients/portal/src/actions.js",
        "Return to Account Home after a verification request with the original email still active",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the inbox instruction automatically or on Close notification",
      ],
      [
        "clients/portal/src/utils/notifications.ts",
        "Interpret the successful email change on return to the publication",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Show the email update confirmation outside the account dialog and dismiss it automatically",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Position the pending and confirmed notices inside the desktop and phone viewports",
      ],
    ],
  },
  {
    issue: 212,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Route the member email change POST separately from account preference writes",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Identify the requesting member before charging the email change request limit",
      ],
      [
        "ghost/core/server/services/members/members-api/services/token-service.js",
        "Issue and verify a scoped member identity for the address change",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Resolve the requesting member at the current address before starting verification",
      ],
      [
        "ghost/core/server/web/shared/middleware/rate-limiting.ts",
        "Apply the member email update limit independently of the signup and sign-in limits",
      ],
      [
        "ghost/core/server/web/shared/middleware/api/spam-prevention.ts",
        "Keep the email update budget with the member across requests and changes of address",
      ],
      [
        "ghost/core/server/services/members/members-api/controllers/member-controller.js",
        "Request verification for a fresh address without changing the active member and return Created",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Retain updateEmail as the requested link type with the old and proposed addresses",
      ],
      [
        "ghost/core/server/services/members/members-config-provider.js",
        "Build a publication-local confirmation link with the updateEmail action",
      ],
      [
        "ghost/core/server/services/members/api.js",
        "Send the email update subject and confirmation instructions to the new mailbox",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Confirm the new address on the same member without recreating the profile or its subscriptions",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Resolve earlier signup and subscribe requests for the same inbox without reapplying initial newsletters",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Establish the updated member session after confirmation independently of the staff session",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Return the confirmed reader to the homepage with the successful email update action and no token",
      ],
    ],
  },
  {
    issue: 213,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-occupied.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Treat the successful email request as accepted even when the address belongs to another subscriber",
      ],
      [
        "clients/portal/src/actions.js",
        "Show the same inbox instruction on Account Home without revealing whether another subscriber owns the address",
      ],
    ],
  },
  {
    issue: 213,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Resolve the exact proposed email independently of the requesting member",
      ],
      [
        "ghost/core/server/services/members/members-api/controllers/member-controller.js",
        "Return Created without sending a change link for a different member’s exact email address",
      ],
    ],
  },
  {
    issue: 214,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-signout.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx",
        "Offer Sign out on Account Home after confirming the new member address",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx",
        "Dispatch a sign-out for the current member from the account footer",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Send the single-session DELETE as JSON and return to the publication root on success",
      ],
      [
        "clients/portal/src/actions.js",
        "Request a sign-in link from the guest account screen for the newly confirmed address",
      ],
    ],
  },
  {
    issue: 214,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Route the JSON session DELETE from Portal after the address change",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Return 204 after the member signs out with the new address",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "End the current member session and clear its cookies after email confirmation",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Resolve the same free subscriber on return by sign-in link without applying signup newsletters",
      ],
    ],
  },
  {
    issue: 215,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/app.jsx",
        "Remember Account Home as the return destination when a guest opens the account route",
      ],
      [
        "clients/portal/src/components/pages/signin-page.jsx",
        "Submit the confirmed address with the requested account destination",
      ],
      [
        "clients/portal/src/actions.js",
        "Request the code option for sign-in and follow the verified return address",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Pass the sign-in reference and the entered code with a fresh integrity token",
      ],
      [
        "clients/portal/src/components/pages/magic-link-page.jsx",
        "Offer the emailed link or a focused code field and submit on the sixth digit",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Welcome the signed-in reader on arrival at Account Home",
      ],
      [
        "clients/portal/src/utils/notifications.ts",
        "Clear the sign-in result after the success notice while keeping the account fragment",
      ],
    ],
  },
  {
    issue: 215,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Route sign-in code verification through integrity and rate checks",
      ],
      [
        "ghost/core/server/services/members/members-api/controllers/router-controller.js",
        "Return a sign-in reference without disclosing membership and provide a redirect for the valid code",
      ],
      [
        "ghost/core/server/services/members/api.js",
        "Include a six-digit sign-in code and a link in the same member email",
      ],
      [
        "ghost/core/server/services/members/single-use-token-provider.js",
        "Verify the sign-in code independently of normal link use and consume it once",
      ],
      [
        "ghost/core/server/services/members/members-config-provider.js",
        "Build a sign-in return URL with a short-lived code verification proof",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Open a member session for the reader returning with the verified code",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Redirect to Account Home after sign-in without forwarding verification data",
      ],
    ],
  },
  {
    issue: 216,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Treat a rejected code as a verification failure without navigating",
      ],
      [
        "clients/portal/src/utils/errors.ts",
        "Use the fallback for the punctuated invalid verification code message",
      ],
      [
        "clients/portal/src/actions.js",
        "Report the verification failure and submit the corrected entry for the same destination",
      ],
      [
        "clients/portal/src/app.jsx",
        "Keep the failed action visible through editing and clear it on the next submission",
      ],
      [
        "clients/portal/src/components/pages/magic-link-page.jsx",
        "Mark the retained entry and show the error between Code and Continue",
      ],
    ],
  },
  {
    issue: 216,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/members-api/controllers/router-controller.js",
        "Refuse an incorrect sign-in code with INVALID_OTC and no redirect",
      ],
      [
        "ghost/core/server/services/members/single-use-token-provider.js",
        "Leave the original sign-in available after one incorrect entry",
      ],
    ],
  },
  {
    issue: 217,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/magic-link-page.jsx",
        "Offer dismissal alongside a refused sign-in code on the guest account route",
      ],
      [
        "clients/portal/src/components/common/close-button.tsx",
        "Expose the Close popup button on both guest Account Home forms",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Size and position the guest account close target on desktop and phone",
      ],
      [
        "clients/portal/src/actions.js",
        "Dismiss the failed sign-in without submitting another code or starting a session",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Remove the Account Home fragment on dismissal and return to the guest homepage",
      ],
      [
        "clients/portal/src/app.jsx",
        "Handle an Account Home fragment change after a guest closes a refused code entry",
      ],
      [
        "clients/portal/src/components/pages/signin-page.jsx",
        "Start with an empty editable email field after reopening guest Account Home",
      ],
    ],
  },
  {
    issue: 218,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-name.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/account-profile-page.jsx",
        "Edit the name alone while the email change awaits confirmation",
      ],
      [
        "clients/portal/src/actions.js",
        "Separate a second name save from the outstanding request to change email",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Send the changed name alone in the signed-in profile PUT and read the updated account",
      ],
      [
        "clients/portal/src/actions.js",
        "Return to Account Home with the saved name and the account details success message",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Allow manual and automatic dismissal of the successful name edit notice",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Reopen Account settings from the current address row before and after confirmation",
      ],
    ],
  },
  {
    issue: 218,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/account/routes.ts",
        "Authenticate the separate profile PUT while member email verification is pending",
      ],
      [
        "ghost/core/server/api/endpoints/members-account.ts",
        "Apply the name edit to the member established by the account request",
      ],
      [
        "ghost/core/server/services/members/account-service.ts",
        "Save only the changed name and reread the account with its original email and newsletter selection",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Confirm the original change of address after a separate name save on the same member",
      ],
    ],
  },
  {
    issue: 219,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-newsletter.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx",
        "Open Manage from the original account while verification is pending and return there with Back",
      ],
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Append the default newsletter ID while retaining the selected digest",
      ],
      [
        "clients/portal/src/components/pages/account-email-page.jsx",
        "Keep the newsletter panel open and show the preference message after adding a newsletter",
      ],
      [
        "clients/portal/src/actions.js",
        "Separate the newsletter preference update from the outstanding email change",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Send just the newsletter IDs and read the member returned by the profile PUT",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the newsletter success popup manually or automatically during a pending email change",
      ],
    ],
  },
  {
    issue: 219,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/account/routes.ts",
        "Authenticate the newsletter selection while email verification is pending",
      ],
      [
        "ghost/core/server/api/endpoints/members-account.ts",
        "Apply the newsletter selection to the current account before email confirmation",
      ],
      [
        "ghost/core/server/services/members/account-service.ts",
        "Accept a newsletter-only change and reread the original address with both subscriptions",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Add the default newsletter without removing the digest during a pending address change",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Confirm the original email change after a separate newsletter selection without resetting subscriptions",
      ],
    ],
  },
  {
    issue: 220,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-comments.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx",
        "Open Manage to change comment notifications before confirming the new address",
      ],
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Turn off Comments without changing either newsletter switch",
      ],
      [
        "clients/portal/src/components/pages/account-email-page.jsx",
        "Request the comment preference message for the pending subscriber",
      ],
      [
        "clients/portal/src/actions.js",
        "Apply the saved notification preference and show its notice after a successful response",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Submit just the comment notification flag while email verification is pending",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the comment preference notice before returning to the pending account",
      ],
    ],
  },
  {
    issue: 220,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/account/routes.ts",
        "Identify the reader changing comment notifications before email confirmation",
      ],
      [
        "ghost/core/server/api/endpoints/members-account.ts",
        "Bind the comment notification change to the current member while the old address is active",
      ],
      [
        "ghost/core/server/services/members/account-service.ts",
        "Accept the comment preference alone and reread the saved flag with the original email",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Persist the comment flag independently without replacing newsletter selections during verification",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Confirm the new address after a comment preference edit and retain the saved flag",
      ],
    ],
  },
  {
    issue: 221,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-unsubscribe.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx",
        "Open Manage to unsubscribe while a new address awaits verification",
      ],
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Disable Unsubscribe from all emails and hide Get help once all three switches are off",
      ],
      [
        "clients/portal/src/components/pages/account-email-page.jsx",
        "Clear the newsletter choices and turn off Comments together while confirmation is pending",
      ],
      [
        "clients/portal/src/actions.js",
        "Apply the combined save to the pending subscriber and show the unsubscribe notice",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Send one preference PUT with an empty newsletter list and comment notifications off",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the unsubscribe notice before confirming the new address",
      ],
    ],
  },
  {
    issue: 221,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/account/routes.ts",
        "Identify the subscriber opting out of all emails during address verification",
      ],
      [
        "ghost/core/server/api/endpoints/members-account.ts",
        "Bind both opt-outs to the current member while verification is pending",
      ],
      [
        "ghost/core/server/services/members/account-service.ts",
        "Accept an empty newsletter list and the disabled comment flag in one edit and return the saved account",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Remove active newsletter choices and disable comment notifications during an address change",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Confirm the new address after unsubscribing from all emails without restoring either preference",
      ],
    ],
  },
  {
    issue: 222,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-pending-signout.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx",
        "Offer Sign out while the original address is still active",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx",
        "Dispatch the pending subscriber’s sign-out from Account Home",
      ],
      [
        "clients/portal/src/actions.js",
        "Choose ordinary sign-out without canceling the email change",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Return the pending subscriber to Source after the single-session DELETE",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Show the successful email change after following the verification link as a guest",
      ],
    ],
  },
  {
    issue: 222,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Route the pending subscriber’s session deletion and later confirmation independently",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Return 204 on sign-out and redirect to the publication after confirmation from the guest view",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Clear the current reader’s cookies and establish a session again on email confirmation",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Confirm the original address change after ordinary sign-out without replacing the subscriber",
      ],
    ],
  },
  {
    issue: 223,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Route the read-only member entitlement request separately from the identity request",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Return the raw signed entitlement response or an empty response for a guest",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Identify the reader for each entitlement read across ordinary sign-out and email confirmation",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Read the active address, stable UUID and free access state for the entitlement response",
      ],
      [
        "ghost/core/server/services/members/members-api/services/token-service.js",
        "Sign the five-minute read-only entitlement response separately from the ten-minute identity",
      ],
      [
        "ghost/core/server/services/members/members-api/controllers/well-known-controller.js",
        "Expose the publication’s public keys for independent entitlement verification",
      ],
    ],
  },
  {
    issue: 224,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Apply a permanent complimentary tier, switch it or restore free access for the selected member",
      ],
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Represent a current permanent grant as one active complimentary subscription in the reader and Admin records",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Resolve each reader’s entitlement from the same session after the owner changes a grant",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Derive paid access and the active tier list independently for readers who share or leave a tier",
      ],
      [
        "ghost/core/server/services/members/members-api/services/token-service.js",
        "Sign the current complimentary or free access state with a fresh identifier after each tier change",
      ],
    ],
  },
  {
    issue: 225,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/actions.js",
        "Use ordinary sign-out from Account Home when the reader also has another browser",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Request single-session sign-out and return the caller to the publication root while the second browser stays signed in",
      ],
    ],
  },
  {
    issue: 225,
    finding: "G16a",
    group: "ghost",
    tests: ["member-signout.test.ts"],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Accept the bodyless and both JSON forms of member sign-out",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "End the selected sessions with an empty 204 while preserving independent staff access",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Choose between signing out this browser and all browsers for the current subscriber",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Limit all-device sign-out to the active member and resolve the same subscriber on a new sign-in",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Invalidate the member’s other browser on all-device sign-out without changing newsletter choices",
      ],
      [
        "ghost/core/frontend/web/site.js",
        "Apply the current browser’s membership on the next visit to the warm members-only article",
      ],
    ],
  },
  {
    issue: 226,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-browsers.test.ts"],
    operations: [
      [
        "clients/portal/src/actions.js",
        "Request one address change and allow ordinary sign-out while the other browser is still signed in",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Display the confirmed address on reopening Account Home from either signed-in browser",
      ],
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Show the retained newsletter and comment choices in each signed-in browser after confirmation",
      ],
    ],
  },
  {
    issue: 226,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/middleware.js",
        "Redirect the confirming browser to the publication after an address change with a second browser present",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Keep the pending address change separate from signing out one or both browsers",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Resolve the confirmed address for the original member in the confirming browser and any other active session",
      ],
      [
        "ghost/core/frontend/web/site.js",
        "Apply the surviving session to the next article request after another browser confirms the new address",
      ],
    ],
  },
  {
    issue: 227,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-expiry.test.ts"],
    operations: [
      [
        "clients/portal/src/actions.js",
        "Submit another change to the same proposed address after the original request expires",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Distinguish the invalid link warning from a successful email confirmation on the publication homepage",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Identify an expired address change with a red warning beside the feedback",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Show the original address after expiry and the confirmed address on recovery",
      ],
      [
        "clients/portal/src/components/common/newsletter-management.jsx",
        "Preserve the subscriber’s newsletter and comment choices through expiry and recovery",
      ],
    ],
  },
  {
    issue: 227,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/api.js",
        "Set the lifetime of an unused email-change request to one day",
      ],
      [
        "ghost/core/server/services/members/single-use-token-provider.js",
        "Reject an unused email-change link past its total lifetime before applying the change",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Return the reader to the homepage with the email action and expiry outcome on a late first visit",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Keep the original address and entitlements on expiry and apply the replacement request to the same free member",
      ],
      [
        "ghost/core/frontend/web/site.js",
        "Retain the member’s article access and anonymous preview through expiry and a subsequent email change",
      ],
    ],
  },
  {
    issue: 228,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/magic-link-page.jsx",
        "Submit the first complete entry of the mailed code with the original account destination",
      ],
      [
        "clients/portal/src/actions.js",
        "Verify a code from the original message and follow the returned address even after the email has aged",
      ],
      [
        "clients/portal/src/utils/notifications.ts",
        "Distinguish a failed Account Home sign-in from a success that dismisses itself",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Offer a new direct sign-in from the expired login warning on the guest account form",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Identify the expired login warning and underline the retry link",
      ],
    ],
  },
  {
    issue: 228,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/members-api/controllers/router-controller.js",
        "Return a verification redirect for correct first entry of a retained sign-in code after its lifetime",
      ],
      [
        "ghost/core/server/services/members/single-use-token-provider.js",
        "Check the total lifetime separately from the emailed digits before using the code",
      ],
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Create no session after expiry and establish the same member on a new sign-in request",
      ],
      [
        "ghost/core/server/services/members/middleware.js",
        "Return to the requested account with the sign-in action and expiry error without forwarding credentials",
      ],
    ],
  },
  {
    issue: 229,
    finding: "G16a",
    group: "clients/portal",
    tests: ["email-disabled.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Offer Manage when the signed-in member has disabled email",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx",
        "Choose the Emails row text and Manage destination from suppression status",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/account-home-page.css",
        "Fit the disabled email warning beside Manage on desktop and phone",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Explain disabled delivery before the reader chooses whether to resume it",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.css",
        "Present the delivery icon and explanation in the disabled email dialog",
      ],
      [
        "clients/portal/src/actions.js",
        "Return from the disabled email explanation to the same Account Home",
      ],
    ],
  },
  {
    issue: 229,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/data/schema/schema.ts",
        "Read the disabled email flag separately from newsletter associations",
      ],
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Apply the disabled flag to individual and listed members without a provider suppression record",
      ],
      [
        "ghost/core/server/services/members/utils.js",
        "Include the disabled email result in the signed-in account response",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/members.js",
        "Report disabled email in the Admin listing independently of active newsletter consent",
      ],
    ],
  },
  {
    issue: 230,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Re-enable delivery and refresh the signed-in member before returning to preferences",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Delete suppression for the signed-in member and require a successful response",
      ],
      [
        "clients/portal/src/actions.js",
        "Report resubscription success or failure and refresh the member data",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the delivery restoration notice manually or automatically on the preferences screen",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Fit the successful resubscription message on one line at both tested widths",
      ],
    ],
  },
  {
    issue: 230,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/members/account/routes.ts",
        "Require the signed-in member for deletion of account suppression",
      ],
      [
        "ghost/core/server/api/endpoints/members-account.ts",
        "Restore delivery for the member from the signed account context",
      ],
      [
        "ghost/core/server/services/members/account-service.ts",
        "Clear the member disabled flag when no provider record exists",
      ],
    ],
  },
  {
    issue: 231,
    finding: "G16a",
    group: "clients/portal",
    tests: ["newsletter-help.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Show the single newsletter switch alongside Manage only when delivery is disabled on the comments-off publication",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Distinguish the presence of suppression data from the disabled delivery flag when offering help",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx",
        "Open help from the subscribed row without toggling the newsletter by pointer or keyboard",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.css",
        "Place the newsletter help shortcut on a separate line below Subscribed",
      ],
      [
        "clients/portal/src/actions.js",
        "Remember Account Home on the internal switch to newsletter help",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Show the current address and return from the single newsletter shortcut to Account Home",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Keep the keyboard focus ring off the help container and let Tab reach Back",
      ],
    ],
  },
  {
    issue: 232,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Return to Account Home after restoring email with one newsletter and comments off",
      ],
      [
        "clients/portal/src/actions.js",
        "Show the successful removal before refreshing the profile and preserve the notice on Back to Account Home",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the delivery notice on Account Home by hand or after its timeout",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Remove the warning and Manage after the refreshed profile shows ordinary delivery with comments off",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx",
        "Keep the switch selected and help available after re-enabling delivery to a subscriber",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Keep the restored newsletter row and switch at their resting colors when the pointer lands on the row",
      ],
    ],
  },
  {
    issue: 233,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx",
        "Toggle the sole newsletter by click or keyboard and offer help only while selected",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Choose the active site newsletter when opting back in without enabling delivery",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Submit the complete public newsletter row or an empty array as the sole member edit",
      ],
      [
        "clients/portal/src/actions.js",
        "Show the saved selection without a success popup for an Account Home newsletter edit",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Keep Manage available to an unsubscribed reader with disabled email",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Return to an unselected newsletter after restoring delivery for an unsubscribed reader",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Keep a visible focus ring around the entire newsletter row after keyboard opt-in",
      ],
    ],
  },
  {
    issue: 233,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/newsletters.js",
        "Provide the public newsletter fields for the signed-in single switch",
      ],
      [
        "ghost/core/server/services/members/account-service.ts",
        "Read back the member after a newsletter-only edit while delivery is disabled",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Replace the active newsletter selection by ID independently of the local delivery flag",
      ],
    ],
  },
  {
    issue: 234,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx",
        "Retain the sole selection and help after refusal and accept another keyboard opt-out",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Reject a failed newsletter PUT and submit the same empty selection on retry",
      ],
      [
        "clients/portal/src/actions.js",
        "Report a refused single newsletter opt-out without replacing the member or confirming success",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Allow manual and automatic dismissal of the failed newsletter settings notice",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Distinguish the failed opt-out from a successful save with a warning icon",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Keep the delivery warning and Manage through newsletter refusal, dismissal and retry",
      ],
    ],
  },
  {
    issue: 235,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Retry a refused suppression DELETE without sending replacement preferences",
      ],
      [
        "clients/portal/src/actions.js",
        "Distinguish a refused restoration from the success notice and profile refresh on retry",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Return from Emails disabled to Account Home after refusal and release the action for retry",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the delivery error manually or automatically without retrying the removal",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx",
        "Keep the disabled delivery warning and reopen the explanation for a second attempt",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Retain the sole newsletter and its help shortcut while the retry removes Manage",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Preserve the delivery warning row colors when the pointer lands on Manage after refusal",
      ],
    ],
  },
  {
    issue: 236,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Handle an HTTP error on the profile read after a successful suppression DELETE",
      ],
      [
        "clients/portal/src/actions.js",
        "Keep the delivery confirmation when sessionData returns no profile after restoration",
      ],
      [
        "clients/portal/src/app.jsx",
        "Leave the refresh action running until another action clears the notice",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Stay on Emails disabled when the refresh returns neither success nor a thrown error",
      ],
      [
        "clients/portal/src/components/common/action-button.tsx",
        "Replace the delivery action label with a disabled loading indicator during the confirmation",
      ],
      [
        "clients/portal/src/images/icons/loader.svg",
        "Show a rotating progress mark while the delivery action label is hidden",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Release the delivery action on manual or timed dismissal after a failed refresh",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Reopen a restored single newsletter account after a failed profile read",
      ],
      [
        "clients/portal/src/actions.js",
        "Keep the delivery confirmation on Back before dismissal after a failed profile read",
      ],
    ],
  },
  {
    issue: 237,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Distinguish a rejected member request from an HTTP response after restoring delivery",
      ],
      [
        "clients/portal/src/actions.js",
        "Report refreshMemberData failure when the profile request rejects after the suppression write",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.tsx",
        "Go Back automatically after a rejected profile request on the single newsletter restoration path",
      ],
      [
        "clients/portal/src/actions.js",
        "Preserve the original resubscription confirmation on automatic Back after a connection reset",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-main.tsx",
        "Render the Account Home close control on automatic return after a rejected refresh",
      ],
      [
        "clients/portal/src/components/common/close-button.tsx",
        "Name the Account Home close control separately from the notification control",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the confirmation on Account Home after the profile connection is lost",
      ],
      [
        "clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx",
        "Use the previous delivery flag after a connection reset until Account Home reopens",
      ],
    ],
  },
  {
    issue: 238,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/app.jsx",
        "Mark a subscriber's newsletter help visit as direct when the page opens from the help fragment",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Omit Back on direct newsletter help while keeping Close popup and the profile action",
      ],
      [
        "clients/portal/src/components/pages/email-receiving-faq.tsx",
        "Give the signed-in subscriber the contact, provider and support instructions on direct and internal help visits",
      ],
      [
        "clients/portal/src/components/popup-modal.jsx",
        "Start a direct newsletter help visit without selecting a control and reach Close first inside the popup",
      ],
      [
        "clients/portal/src/components/common/close-button.tsx",
        "Dismiss direct newsletter help with the keyboard after traversing the account and support controls",
      ],
      [
        "clients/portal/src/actions.js",
        "Remove the direct newsletter help fragment on dismissal without changing the subscriber",
      ],
      [
        "clients/portal/src/components/global.styles.ts",
        "Lay out the newsletter help heading, instructions and support link at desktop and phone widths",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Size the large newsletter help popup and its Close focus outline",
      ],
      [
        "clients/portal/src/components/pages/email-suppressed-page.css",
        "Position Back and Close for the newsletter help page at both widths",
      ],
    ],
  },
  {
    issue: 239,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/app.jsx",
        "Recognize the disabled email help fragment from Source for a signed-in reader",
      ],
      [
        "clients/portal/src/pages.js",
        "Resolve disabled email help independently of the delivery management screen",
      ],
      [
        "clients/portal/src/components/pages/email-suppression-faq.tsx",
        "Explain spam complaints and permanent bounces to a subscriber without offering a delivery mutation",
      ],
      [
        "clients/portal/src/components/pages/email-suppression-faq.tsx",
        "Omit the navigation header on direct access to disabled email help",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Use the publication support address for the disabled email help link",
      ],
      [
        "clients/portal/src/components/common/powered-by.tsx",
        "Offer the Ghost credit after the disabled email help contact action",
      ],
      [
        "clients/portal/src/components/popup-modal.jsx",
        "Handle initial focus and dismissal of the direct disabled email explanation",
      ],
      [
        "clients/portal/src/actions.js",
        "Clear the disabled email help fragment on dismissal without changing the reader",
      ],
      [
        "clients/portal/src/components/global.styles.ts",
        "Size the disabled email explanation and full-width support link on phone and desktop",
      ],
      [
        "clients/portal/src/components/frame.styles.ts",
        "Separate the credit from support as keyboard focus passes through disabled email help",
      ],
    ],
  },
  {
    issue: 240,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-welcome.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/notifications.ts",
        "Recognize successful sign-in on the direct Source return",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Read the signed-in state for the direct welcome on Source",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Welcome an unnamed free subscriber back to the publication after direct sign-in",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Position the Source welcome and dismiss target above navigation at desktop and phone widths",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Let a reader dismiss the direct welcome immediately with the close control",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Expire the unattended welcome on Source after the display interval and exit animation",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Slide the sign-in welcome in and out from the right or the top on Source",
      ],
      [
        "clients/portal/src/utils/notifications.ts",
        "Remove the direct sign-in result from the address bar without navigating",
      ],
      [
        "clients/portal/src/actions.js",
        "Keep the current member available to Portal after dismissing the Source welcome",
      ],
    ],
  },
  {
    issue: 241,
    finding: "G16a",
    group: "ghost",
    // Local mailbox tests exercise the harness. Existing comparisons cover its callers.
    tests: [],
    operations: [],
  },
  {
    issue: 242,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-expiry.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/notifications.ts",
        "Identify an expired direct sign-in on the Source homepage",
      ],
      ["clients/portal/src/utils/api.js", "Determine guest status for the direct sign-in warning"],
      [
        "clients/portal/src/components/notification.jsx",
        "Keep the expired direct sign-in warning visible until the reader acts",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Show the direct sign-in error and underlined retry action above Source navigation",
      ],
      [
        "clients/portal/src/utils/helpers.js",
        "Open a clean sign-in form from the direct expiry warning",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Dismiss the direct sign-in warning without opening the retry form",
      ],
      [
        "clients/portal/src/utils/notifications.ts",
        "Keep the error code after closing the expired direct sign-in notice",
      ],
      [
        "clients/portal/src/actions.js",
        "Leave the guest signed out on dismissal of the direct sign-in error",
      ],
    ],
  },
  {
    issue: 243,
    finding: "G16a",
    group: "clients/portal",
    // The fixture checks the existing help comparison, without adding a Portal operation.
    tests: [],
    operations: [],
  },
  {
    issue: 244,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/utils/api.js",
        "Read the first name for the returning subscriber on Source",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Greet a returning subscriber by first name as literal text after direct sign-in",
      ],
    ],
  },
  {
    issue: 244,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/utils.js",
        "Derive the same first name for the signed-in profile and direct welcome",
      ],
    ],
  },
  {
    issue: 245,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/notifications.ts",
        "Recognize a successful first signup on the direct homepage return",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Display the publication title in the free signup confirmation on Source",
      ],
      [
        "clients/portal/src/components/notification.styles.ts",
        "Preserve the Close target when the signup confirmation wraps",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Dismiss the first signup notice by Close or timeout and clean the homepage address in place",
      ],
    ],
  },
  {
    issue: 245,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/middleware.js",
        "Return a new free reader to Source on first use of the default homepage signup link",
      ],
    ],
  },
  {
    issue: 246,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-expiry.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/notifications.ts",
        "Read an expired first signup result on the Source homepage as a guest",
      ],
      [
        "clients/portal/src/components/notification.jsx",
        "Show the signup failure and keep the guest retry link visible after the success timeout",
      ],
      [
        "clients/portal/src/utils/notifications.ts",
        "Dismiss a signup error in place while preserving the error code across reload",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Start a replacement free signup from the expired notice with a name and address",
      ],
    ],
  },
  {
    issue: 246,
    finding: "G16a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/middleware.js",
        "Reject an unused first signup link after 25 hours without creating a member or session",
      ],
    ],
  },
  {
    issue: 247,
    finding: "G04c",
    group: "packages/adapters/storage-base",
    tests: ["file-collisions.test.ts"],
    operations: [
      [
        "packages/adapters/storage-base/src/base.ts",
        "Select the first free suffix for a dated Admin file after 100 occupied names",
      ],
      [
        "packages/adapters/storage-base/src/base.ts",
        "Normalize multi-dot, numbered and leading-dot stems on duplicate file uploads",
      ],
    ],
  },
  {
    issue: 248,
    finding: "G07b",
    group: "clients/admin",
    tests: ["scheduling-mobile.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/post-status.ts",
        "Check for publication after a missed delivery without presenting a private scheduled post as live",
      ],
      [
        "clients/admin/src/editor/editor-header-actions.tsx",
        "Inspect mobile status actions and pending edits after one late web delivery",
      ],
    ],
  },
  {
    issue: 249,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/fixtures/index.ts",
        "Merge selected Admin settings overrides and isolate blocked domains across builds",
      ],
      [
        "packages/testing/test-data/src/fixtures/index.ts",
        "Expose the same overridden labs in serialized settings and the Admin config object",
      ],
    ],
  },
  {
    issue: 249,
    finding: "G18c",
    group: "tools/configs/test-workers",
    tests: [],
    operations: [
      [
        "tools/configs/test-workers/index.ts",
        "Limit host test workers by shared CPU and constrained memory budgets",
      ],
      [
        "tools/configs/test-workers/index.ts",
        "Resolve a positive explicit worker count before the machine share",
      ],
    ],
  },
  {
    issue: 249,
    finding: "G18c",
    group: "tools/configs/vitest",
    tests: [],
    operations: [
      [
        "tools/configs/vitest/index.mjs",
        "Discover the selected boot and concurrency tests independently of running publications",
      ],
    ],
  },
  {
    issue: 250,
    finding: "G12c",
    group: "ghost",
    tests: ["admin-tag-listing.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/tags.js",
        "Browse the owner tag list in either name direction across the hundred-record boundary",
      ],
      [
        "ghost/core/shared/max-limit-cap.ts",
        "Cap Admin tag limits of 101, all and nonnumeric text before validating the options",
      ],
    ],
  },
  {
    issue: 250,
    finding: "G12c",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/validators/input/all.ts",
        "Validate malformed page, limit and order on Admin tag browse",
      ],
      [
        "packages/api-framework/src/utils/options.ts",
        "Normalize mixed and repeated field lists for an Admin tag projection",
      ],
    ],
  },
  {
    issue: 251,
    finding: "G01c",
    group: "packages/nql-string",
    tests: [],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Quote saved post titles containing both delimiters, punctuation and backslashes for Content reads",
      ],
      [
        "packages/nql-string/src/index.ts",
        "Group title alternatives before adding a tag and skipping an absent condition",
      ],
    ],
  },
  {
    issue: 251,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/posts-public.js",
        "Evaluate builder-generated title and tag filters on published posts with projected pagination",
      ],
    ],
  },
  {
    issue: 252,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/envelopes.ts",
        "Wrap previously selected rows under the requested Admin resource key and apply page slicing",
      ],
      [
        "packages/testing/test-data/src/envelopes.ts",
        "Retain requested page and adjacent links on synthetic browse responses including limit all",
      ],
    ],
  },
  {
    issue: 253,
    finding: "G04a",
    group: "packages/image-transform",
    tests: ["image-exif.test.ts"],
    operations: [
      [
        "packages/image-transform/src/index.ts",
        "Honor EXIF Orientation 6 while optimizing a portrait JPEG and generating a landscape w320 variant",
      ],
      [
        "packages/image-transform/src/index.ts",
        "Retain the smaller tagged input on both unformatted JPEG paths when re-encoding saves no bytes",
      ],
    ],
  },
  {
    issue: 254,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/fixtures/index.ts",
        "Return one active theme alongside the selected default theme setting in a synthetic Admin boot",
      ],
      [
        "packages/testing/test-data/src/builders/theme.ts",
        "Give each synthetic active theme fresh defaults while retaining supplied diagnostic arrays",
      ],
    ],
  },
  {
    issue: 255,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/tag.ts",
        "Generate the 23 default Admin tag fields before applying shallow overrides including nullable descriptions",
      ],
      [
        "packages/testing/test-data/src/utils.ts",
        "Build tag identifiers and normalized slugs from controlled timestamps, department names and suffixes",
      ],
      [
        "packages/testing/test-data/src/factory.ts",
        "Build tags in list order or call an override once per zero-based index in a counted batch",
      ],
    ],
  },
  {
    issue: 256,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-name.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Give the first visible Name field focus on the signup retry after an expired link",
      ],
      [
        "clients/portal/src/utils/form.ts",
        "Refuse an empty required signup name before sending another link",
      ],
      [
        "clients/portal/src/components/common/input-field.jsx",
        "Show the required name error and mark the field invalid until the next signup submission",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Retry with the entered name and original address after a local refusal without duplicating the request",
      ],
    ],
  },
  {
    issue: 257,
    finding: "G12c",
    group: "ghost",
    tests: ["admin-user-listing.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/users.js",
        "Apply ascending and descending name order before paging the staff list requested by an owner",
      ],
      [
        "ghost/core/server/api/endpoints/utils/api-filter-utils.ts",
        "Reject withheld staff order fields including qualified names and a suffix in a later clause",
      ],
      [
        "ghost/core/server/models/base/plugins/crud.js",
        "Narrow serialized staff attributes while keeping requested roles separate from computed post counts",
      ],
    ],
  },
  {
    issue: 257,
    finding: "G12c",
    group: "packages/api-framework",
    tests: [],
    operations: [
      [
        "packages/api-framework/src/validators/input/all.ts",
        "Reject invalid limit, page and order options on the owner’s Admin user browse",
      ],
      [
        "packages/api-framework/src/utils/options.ts",
        "Normalize Admin staff field lists and reject object and nested values before projecting profiles",
      ],
    ],
  },
  {
    issue: 258,
    finding: "G01c",
    group: "packages/nql-string",
    tests: [],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Build quoted slug lists through 243 entries with a tag restriction for Content browse",
      ],
    ],
  },
  {
    issue: 258,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/posts.js",
        "Use automatic post order for a positive slug list only when no explicit order was supplied",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/slug-filter-order.ts",
        "Return each matching post once at its first position in a list containing duplicate slugs",
      ],
    ],
  },
  {
    issue: 259,
    finding: "G07a",
    group: "ghost",
    tests: ["scheduled-webhooks.test.ts"],
    operations: [
      [
        "ghost/core/server/services/posts/post-scheduling.js",
        "Publish twelve due web posts nine minutes late and skip the edited post until its later deadline",
      ],
      [
        "ghost/core/server/services/posts/post-scheduling.js",
        "Ignore a replay of both deadlines without creating another post revision",
      ],
      [
        "ghost/core/server/services/webhooks/listen.js",
        "Send one publication event for each newly published revision after catch-up and none for stale callbacks",
      ],
    ],
  },
  {
    issue: 260,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/lexical.ts",
        "Serialize the supplied paragraph or request three paragraphs once for an empty card list",
      ],
      [
        "packages/testing/test-data/src/builders/lexical.ts",
        "Surround each header or transistor with marker paragraphs and apply card overrides shallowly",
      ],
      [
        "packages/testing/test-data/src/builders/lexical.ts",
        "Reject unregistered card names from both string and object specifications",
      ],
    ],
  },
  {
    issue: 261,
    finding: "G04c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/adapters/storage/LocalStorageBase.ts",
        "Combine adjacent and out-of-order overlapping byte ranges into one response on a public file",
      ],
      [
        "ghost/core/server/adapters/storage/LocalStorageBase.ts",
        "Use the file’s own date and ETag to choose between a full response and the requested bytes for GET and HEAD",
      ],
      [
        "ghost/core/frontend/web/middleware/error-handler.js",
        "Return the unsatisfiable range message and complete file size for an offset equal to the file length",
      ],
    ],
  },
  {
    issue: 262,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/factory.ts",
        "Require the context for each analytics row and build ordered lists from explicit inputs",
      ],
      [
        "packages/testing/test-data/src/builders/analytics.ts",
        "Construct KPI, location, growth, attribution, subscription and newsletter subscriber rows",
      ],
      [
        "packages/testing/test-data/src/builders/analytics.ts",
        "Derive newsletter fractions, optional click fields, post percentages and free plus paid totals",
      ],
    ],
  },
  {
    issue: 263,
    finding: "G04a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/middleware/upload.js",
        "Accept PNG bytes and a matching PNG filename with an allowed JPEG multipart declaration",
      ],
      [
        "ghost/core/server/api/endpoints/images.js",
        "Serve the original and optimized PNG pair after a mismatched multipart declaration",
      ],
    ],
  },
  {
    issue: 264,
    finding: "G07b",
    group: "ghost",
    tests: ["publication-timezone.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Compare an Owner timezone edit and the next authenticated settings read before scheduling",
      ],
    ],
  },
  {
    issue: 265,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-no-name.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Focus Email on a retry when the owner has disabled Name",
      ],
      [
        "clients/portal/src/actions.js",
        "Request a replacement signup link with an empty name and Portal as the source",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Request automatic return from the email-only signup form to the publication root",
      ],
    ],
  },
  {
    issue: 266,
    finding: "G12c",
    group: "ghost",
    tests: ["admin-newsletter-listing.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/newsletters.js",
        "Project Owner newsletter rows after applying active or archived status and pagination",
      ],
      [
        "ghost/core/server/models/newsletter.js",
        "Order the active and archived newsletter directory by name in either direction",
      ],
      [
        "ghost/core/shared/max-limit-cap.ts",
        "Cap an Admin newsletter browse at one hundred for all or an oversized numeric limit",
      ],
    ],
  },
  {
    issue: 266,
    finding: "G12c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/members/detail/member-newsletters-field.tsx",
        "List only active newsletters for a member even when the owner can browse archives",
      ],
    ],
  },
  {
    issue: 267,
    finding: "G01c",
    group: "packages/nql-string",
    tests: [],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Combine an author constraint with a primary tag or featured alternative inside another tag filter",
      ],
    ],
  },
  {
    issue: 267,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Constrain both arms of a grouped primary tag and featured filter by author slug and tag membership",
      ],
    ],
  },
  {
    issue: 268,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/comment.ts",
        "Create synthetic comment defaults with a linked member and a post embed",
      ],
      [
        "packages/testing/test-data/src/builders/comment-thread.ts",
        "Expand reply specifications and number generated replies in declaration order",
      ],
      [
        "packages/testing/test-data/src/builders/comment-thread.ts",
        "Share the root post and distinguish direct targets, parent IDs and total descendant counts",
      ],
    ],
  },
  {
    issue: 269,
    finding: "G04b",
    group: "ghost",
    tests: ["image-animation.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/images.js",
        "Compare uploaded animated GIF and WebP frames and both original objects after size requests",
      ],
      [
        "ghost/core/frontend/web/middleware/handle-image-sizes.js",
        "Compare animated size routes without following redirects automatically",
      ],
    ],
  },
  {
    issue: 269,
    finding: "G04b",
    group: "packages/image-transform",
    tests: [],
    operations: [
      [
        "packages/image-transform/src/index.ts",
        "Distinguish explicit animated conversions from implicit smaller-file fallback in the resize comparison",
      ],
    ],
  },
  {
    issue: 270,
    finding: "G07b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Default the stored publication timezone on new and upgraded sites",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Validate a timezone while preserving accepted spelling and valid sibling writes",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Read and save the publication timezone in Admin site settings with staff and cache checks",
      ],
    ],
  },
  {
    issue: 271,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/post.ts",
        "Generate a synthetic API post with a shared timestamp, linked fields and distinct post and comment IDs",
      ],
      [
        "packages/testing/test-data/src/factory.ts",
        "Apply post overrides after generating defaults in explicit and indexed batches",
      ],
    ],
  },
  {
    issue: 272,
    finding: "G04e",
    group: "ghost",
    tests: ["image-caption-rss.test.ts"],
    operations: [
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Compare a featured RSS item’s media namespace and image placement before and after clearing a local feature",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Distinguish RSS title substitution on the linked body image from stored alt text and caption links",
      ],
    ],
  },
  {
    issue: 274,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-confirmation.test.ts"],
    operations: [
      [
        "clients/portal/src/components/pages/magic-link-page.jsx",
        "Show the signup confirmation without disclosing the address or presenting a code input",
      ],
      [
        "clients/portal/src/components/common/close-button.tsx",
        "Start keyboard navigation on Close popup after the signup form is removed",
      ],
      [
        "clients/portal/src/actions.js",
        "Dismiss the signup confirmation to the Source home page with a new history entry",
      ],
    ],
  },
  {
    issue: 275,
    finding: "G12c",
    group: "ghost",
    tests: ["admin-newsletter-counts.test.ts"],
    operations: [
      [
        "ghost/core/server/models/newsletter.js",
        "Count all and enabled newsletter subscriptions and related posts independently",
      ],
      [
        "ghost/core/server/api/endpoints/newsletters.js",
        "Request any subset of the three counts on an Owner newsletter browse",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/admin/newsletters.ts",
        "Return only the included nested counts and omit them on a slug-only projection",
      ],
    ],
  },
  {
    issue: 276,
    finding: "G01c",
    group: "packages/nql-string",
    tests: [],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Join an escaped slug list and a tag before paging by a repeated key and a final slug",
      ],
    ],
  },
  {
    issue: 276,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/posts.js",
        "Retain a supplied order instead of using slug list position when several featured flags tie",
      ],
      [
        "ghost/core/server/models/base/plugins/crud.js",
        "Page Content posts by the first position and last direction of a repeated key",
      ],
    ],
  },
  {
    issue: 277,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/label.ts",
        "Generate full member labels with an independent name, slug suffix and optional count override",
      ],
      [
        "packages/testing/test-data/src/builders/member.ts",
        "Build free member responses with distinct UUIDs and independent collections for each default row",
      ],
      [
        "packages/testing/test-data/src/factory.ts",
        "Generate labels and members in explicit and indexed batches with fresh defaults before each override",
      ],
    ],
  },
  {
    issue: 279,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/tier.ts",
        "Build the fifteen tier response fields with independent monthly and yearly prices and a fresh benefits list",
      ],
      [
        "packages/testing/test-data/src/factory.ts",
        "Apply tier overrides to each fresh standalone, explicit or indexed response",
      ],
    ],
  },
  {
    issue: 273,
    finding: "G07b",
    group: "clients/admin",
    tests: ["scheduling-auckland.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/date-time-picker.tsx",
        "Interpret local dates on opposite sides of a publication offset change in a UTC browser",
      ],
      [
        "clients/admin/src/editor/settings/publish-date-section.tsx",
        "Reopen a scheduled article and compare the local date and disabled controls with the stored instant",
      ],
    ],
  },
  {
    issue: 278,
    finding: "G04e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Render a local RSS feature before the first paragraph with title-derived alt text and escaped media attributes",
      ],
      [
        "ghost/core/frontend/services/routing/controllers/rss.ts",
        "Distinguish authenticated and anonymous article visibility across repeated restricted feed reads",
      ],
    ],
  },
  {
    issue: 280,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/builders/automation.ts",
        "Generate an inactive automation list row with a slug suffix and independent default statistics",
      ],
      [
        "packages/testing/test-data/src/factory.ts",
        "Apply shallow automation overrides and isolate default statistics across ordered batches",
      ],
    ],
  },
  {
    issue: 281,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-spaces.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/form.ts",
        "Distinguish an empty required signup name from a value containing only spaces",
      ],
      [
        "clients/portal/src/actions.js",
        "Trim only the outside of the replacement signup name before requesting a new link",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Retry signup after expiry and distinguish field focus, the sent name and the profile after exchange",
      ],
    ],
  },
  {
    issue: 282,
    finding: "G01c",
    group: "packages/nql-string",
    tests: [],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Escape punctuation in a metadata title and combine either spelling of the key with a tag",
      ],
    ],
  },
  {
    issue: 282,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Match bare and qualified metadata title filters and include a missing optional row on negation",
      ],
      [
        "ghost/core/server/data/schema/schema.ts",
        "Distinguish a post with no associated metadata from a post with a different metadata title",
      ],
    ],
  },
  {
    issue: 283,
    finding: "G12c",
    group: "ghost",
    tests: ["admin-member-listing.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/members.js",
        "Accept standalone member status filters and email order on authorized directory reads",
      ],
      [
        "ghost/core/server/models/member.js",
        "Intersect a reader status with search before counting and paging by email",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/members.js",
        "Preserve member identity, grants and newsletter choices across filtered directory reads and a grant revocation",
      ],
    ],
  },
  {
    issue: 284,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/factory.ts",
        "Generate fresh rows and apply shallow overrides in order across the nine host fixtures",
      ],
      [
        "packages/testing/test-data/src/utils.ts",
        "Derive staff and publication fixture identifiers and slugs from controlled inputs",
      ],
      [
        "packages/testing/test-data/src/builders/theme.ts",
        "Browse inactive Casper followed by active Edition with independent packages and diagnostics",
      ],
      [
        "packages/testing/test-data/src/builders/staff-user.ts",
        "Build Author roles, staff profiles and invitations with fresh role IDs and millisecond expiry",
      ],
      [
        "packages/testing/test-data/src/builders/changelog.ts",
        "Construct six changelog fields with a string flag and generated URL",
      ],
      [
        "packages/testing/test-data/src/builders/offer.ts",
        "Spend the signup suffix before replacing offer defaults for monthly retention",
      ],
      [
        "packages/testing/test-data/src/builders/newsletter.ts",
        "Generate newsletter appearance, subscription and sending defaults with independent zero counts",
      ],
      [
        "packages/testing/test-data/src/builders/post.ts",
        "Create a standalone draft revision with three fresh identifiers and a separate author",
      ],
    ],
  },
  {
    issue: 285,
    finding: "G07b",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/use-editor-settings.ts",
        "Resolve a settled staff timezone before offering web post scheduling",
      ],
      [
        "clients/admin/src/editor/date-time-picker.tsx",
        "Convert a unique publication minute to UTC using the offset at the chosen instant",
      ],
      [
        "clients/admin/src/editor/publish/use-publish-inputs.ts",
        "Keep the selected publication clock with the entered fields until reset",
      ],
      [
        "clients/admin/src/editor/publish/components/confirm-step.tsx",
        "Show the publication date and local time on the schedule review and confirmation action",
      ],
      [
        "clients/admin/src/posts/list/post-time.ts",
        "Display the scheduled local date and offset for a distant web publication",
      ],
      [
        "clients/admin/src/editor/settings/publish-date-section.tsx",
        "Reopen the persisted instant with disabled local fields and its publication abbreviation",
      ],
    ],
  },
  {
    issue: 286,
    finding: "G04e",
    group: "ghost",
    tests: ["remote-feature-image.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/posts.js",
        "Create a private draft with the path of an uploaded image but a different loopback port",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/utils/url.js",
        "Edit a separate local draft with two second-origin feature addresses while counting requests to that origin",
      ],
      [
        "ghost/core/server/data/schema/schema.ts",
        "Preserve the requested alternative text with each feature replacement and clear both values together",
      ],
    ],
  },
  {
    issue: 287,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-email.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/form.ts",
        "Distinguish missing and malformed email after an expired first signup when the name is valid",
      ],
      [
        "clients/portal/src/components/common/input-field.jsx",
        "Display the current signup email warning beside the label and mark the field invalid",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Preserve the last submission warning across email edits and clear it on a valid replacement",
      ],
      [
        "clients/portal/src/utils/api.js",
        "Check the replacement request fields, source, automatic return and integrity value when Name is enabled",
      ],
    ],
  },
  {
    issue: 290,
    finding: "G12c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/members.js",
        "Read a standalone negative paid or complimentary status filter without treating it as a newsletter selection",
      ],
      [
        "ghost/core/server/models/member.js",
        "Exclude the current member status before applying email order and returning both count and page",
      ],
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Repeat negative member status filters with search before and after removing a complimentary grant",
      ],
    ],
  },
  {
    issue: 291,
    finding: "G01c",
    group: "packages/nql-string",
    tests: [],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Combine three or eight independent quoted tag equalities with a final exclusion for either tag spelling",
      ],
    ],
  },
  {
    issue: 291,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Select posts carrying all required tags in any order while excluding a blocked tag in the last position",
      ],
      [
        "ghost/core/server/data/schema/schema.ts",
        "Measure repeated tag predicates and their related reads for opposite slug orders on two pages",
      ],
    ],
  },
  {
    issue: 288,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/factory.ts",
        "Distinguish an optional active visitor input from required analytics contexts and indexed versus explicit batches",
      ],
      [
        "packages/testing/test-data/src/builders/analytics.ts",
        "Route all eleven analytics pipe names to their input and output row types",
      ],
      [
        "packages/testing/test-data/src/builders/analytics.ts",
        "Keep source, device and five campaign keys separate and preserve string or numeric gift visits and views",
      ],
      [
        "packages/testing/test-data/src/builders/analytics.ts",
        "Build six member counts and MRR history for a date without changing the default currency case",
      ],
      [
        "packages/testing/test-data/src/builders/analytics.ts",
        "Omit optional metadata on top content and post referrers until supplied",
      ],
    ],
  },
  {
    issue: 289,
    finding: "G07b",
    group: "clients/admin",
    tests: ["scheduling-delayed.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/publish/publish-options.ts",
        "Keep a future publication minute selected while the review stays open longer than ninety browser seconds",
      ],
      [
        "clients/admin/src/editor/publish/use-publish-flow.ts",
        "Accept a still-future web schedule and refuse a stale confirmation without publishing immediately",
      ],
      [
        "clients/admin/src/editor/publish/components/confirm-step.tsx",
        "Return from an expired review to correct its minute without any scheduled or immediate publication attempt",
      ],
    ],
  },
  {
    issue: 292,
    finding: "G04e",
    group: "ghost",
    tests: ["local-feature-metadata.test.ts"],
    operations: [
      [
        "ghost/core/frontend/meta/get-meta.js",
        "Read the local feature of a public post and page without sharing overrides after a replacement or hidden page header",
      ],
      [
        "ghost/core/frontend/meta/image-dimensions.js",
        "Measure a local panorama and a small replacement for social metadata across consecutive anonymous reads",
      ],
      [
        "ghost/core/frontend/meta/structured-data.js",
        "Compare Open Graph image dimensions and absolute social image URLs with the page feature hidden",
      ],
      [
        "ghost/core/frontend/meta/schema.js",
        "Inspect the structured image object for a large local post and page feature and its smaller replacement",
      ],
    ],
  },
  {
    issue: 293,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/fixtures/data/site.ts",
        "Return a fresh site response after the first caller changes the title and adds two fields",
      ],
      [
        "packages/testing/test-data/src/fixtures/data/current-user.ts",
        "Preserve the fixed active Owner and independent nested role across role edits, replacement and appearance changes",
      ],
      [
        "packages/testing/test-data/src/fixtures/data/settings.ts",
        "Carry the seventeen ordered groups with the existing five selected settings rows",
      ],
      [
        "packages/testing/test-data/src/fixtures/index.ts",
        "Isolate the current user, site and nested settings filters between siblings and subsequent boot calls",
      ],
    ],
  },
  {
    issue: 294,
    finding: "G07b",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/date-time-picker.tsx",
        "Change the picker time to a precise Auckland minute before measuring a subsecond confirmation boundary",
      ],
      [
        "clients/admin/src/editor/publish/publish-options.ts",
        "Compare the whole-second minimum schedule time at five leads between four and five seconds",
      ],
      [
        "clients/admin/src/editor/publish/use-publish-flow.ts",
        "Distinguish a successful web schedule from a refusal before the selected minute has elapsed",
      ],
    ],
  },
  {
    issue: 296,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-empty.test.ts"],
    operations: [
      [
        "clients/portal/src/utils/form.ts",
        "Report Name and Email in form order when both required fields are empty on signup retry",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Refresh both signup errors on submission while retaining the last warnings through edits",
      ],
      [
        "clients/portal/src/components/common/input-field.jsx",
        "Display simultaneous required field warnings and retain field values and focus through the corrected submission",
      ],
    ],
  },
  {
    issue: 298,
    finding: "G12c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/members/member-value-semantics.ts",
        "Recognize the six grouped expressions for subscription, non-subscription and disabled delivery in Admin member browsing",
      ],
    ],
  },
  {
    issue: 298,
    finding: "G12c",
    group: "ghost",
    tests: ["admin-member-subscriptions.test.ts"],
    operations: [
      [
        "ghost/core/server/models/member.js",
        "Test for at least one active newsletter independently of disabled email when filtering the member directory",
      ],
      [
        "ghost/core/server/api/endpoints/members.js",
        "Return exact paginated subscription matches under an Owner session and deny unauthenticated callers",
      ],
      [
        "ghost/test/e2e-api/admin/members-filter-matrix.test.ts",
        "Distinguish active, archived-only and missing newsletter links when counting subscribed and unsubscribed members",
      ],
    ],
  },
  {
    issue: 299,
    finding: "G01c",
    group: "packages/nql-string",
    tests: ["content-coauthors.test.ts"],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Compose coauthor equalities, a primary byline and exclusions with a shared tag constraint",
      ],
    ],
  },
  {
    issue: 299,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Distinguish repeated author slug terms from ID and slug constraints on one related author",
      ],
      [
        "ghost/test/unit/server/models/post.test.js",
        "Compare primary and secondary authors on tagged posts with projected IDs and slugs through local D1",
      ],
    ],
  },
  {
    issue: 297,
    finding: "G18c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/test-utils/acceptance/boot-composition.ts",
        "Apply explicit labs flags last to startup configuration and serialized settings without editing supplied objects",
      ],
      [
        "clients/admin/test-utils/acceptance/boot-composition.ts",
        "Pass the request to a deferred startup callback and preserve status and unknown response identity",
      ],
      [
        "clients/admin/test-utils/acceptance/boot-composition.test.ts",
        "Run the six Admin labs composition examples on the selected settings and config fixtures",
      ],
    ],
  },
  {
    issue: 297,
    finding: "G18c",
    group: "packages/testing/test-data",
    tests: [],
    operations: [
      [
        "packages/testing/test-data/src/fixtures/index.ts",
        "Supply fresh labs defaults for absent startup entries and fill a missing serialized labs row",
      ],
    ],
  },
  {
    issue: 301,
    finding: "G18c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/test-utils/acceptance/boot-composition.ts",
        "Overlay explicit configuration fields while preserving unaffected references, lazy callbacks and error identity",
      ],
      [
        "clients/admin/test-utils/acceptance/render-admin-app.tsx",
        "Apply a zero or positive autosave override after startup labs and preserve an omitted autosave value",
      ],
    ],
  },
  {
    issue: 302,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-keyboard.test.ts"],
    operations: [
      [
        "clients/portal/src/components/common/input-field.jsx",
        "Forward Enter from a blank or corrected input without transferring focus to the signup button",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Validate both signup fields on Enter and clear the Name warning on resubmitting a valid Name alone",
      ],
      [
        "clients/portal/src/actions.js",
        "Submit one replacement signup after keyboard correction without submitting on the earlier invalid attempts",
      ],
    ],
  },
  {
    issue: 303,
    finding: "G12c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/members/newsletter-filter-fields.ts",
        "Recognize the subscribed and unsubscribed groups that Admin generates for a named newsletter",
      ],
    ],
  },
  {
    issue: 303,
    finding: "G12c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/member.js",
        "Include or exclude members by newsletter slug while accounting for disabled email",
      ],
      [
        "ghost/test/e2e-api/admin/members-filter-matrix.test.ts",
        "Verify membership in each of two active newsletters with disabled readers, search and pagination",
      ],
    ],
  },
  {
    issue: 304,
    finding: "G01c",
    group: "packages/nql-string",
    tests: ["content-primary-pairs.test.ts"],
    operations: [
      [
        "packages/nql-string/src/index.ts",
        "Bracket primary tag and primary author alternatives under a shared outer tag with allOf",
      ],
    ],
  },
  {
    issue: 304,
    finding: "G01c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Preserve each primary author and primary tag pair independently when a tag condition applies to both alternatives",
      ],
      [
        "ghost/test/unit/server/models/post.test.js",
        "Compare crossed primary tag and byline orders together against the projected Content listing",
      ],
    ],
  },
  {
    issue: 295,
    finding: "G04e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/lib/image/image-size.js",
        "Read local PNG dimensions from the served base image for an authorized public Source detail",
      ],
      [
        "ghost/core/server/lib/image/cached-image-size-from-url.js",
        "Distinguish first and subsequent uses of a wide local feature in separate post and page reads",
      ],
      [
        "ghost/core/frontend/meta/image-dimensions.js",
        "Select a width of 1200 only above the threshold and round the proportional height from the served image",
      ],
      [
        "ghost/core/frontend/meta/get-meta.js",
        "Apply dimensions on built-in public detail reads with structured data and no social image overrides",
      ],
      [
        "ghost/core/frontend/meta/structured-data.js",
        "Preserve the first social URLs while providing the resized schema cover on a wide PNG",
      ],
    ],
  },
  {
    issue: 300,
    finding: "G07b",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/publish/publish-options.ts",
        "Compute the current minimum in whole seconds for an already selected web post schedule",
      ],
      [
        "clients/admin/src/editor/publish/use-publish-flow.ts",
        "Apply the selected web schedule boundary again when entering confirmation",
      ],
      [
        "clients/admin/src/editor/publish/use-publish-flow.ts",
        "Check the web schedule against the current time again before sending a saved revision",
      ],
    ],
  },
  {
    issue: 305,
    finding: "G18c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/test-utils/acceptance/shared-views.ts",
        "Split static declarations into saved member segments and remaining settings while preserving existing matches and slug allocation",
      ],
      [
        "clients/admin/test-utils/acceptance/boot.ts",
        "Declare a static shared_views setting before responding and leave deferred bodies undeclared",
      ],
      [
        "clients/admin/test-utils/acceptance/setup.ts",
        "Reset startup views between synthetic Admin tests",
      ],
    ],
  },
  {
    issue: 306,
    finding: "G04e",
    group: "clients/admin",
    tests: ["editor-feature-image.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/feature-image.tsx",
        "Offer the local feature file input on an empty draft and the alt control for a saved feature",
      ],
      [
        "clients/admin/src/editor/use-image-field-upload.ts",
        "Upload the local PNG from the feature control and persist its same-origin URL on the current draft",
      ],
      [
        "clients/admin/src/editor/session/feature-image-binding.ts",
        "Save quoted feature alt text and restore it in the image and field on reopening the draft",
      ],
    ],
  },
  {
    issue: 308,
    finding: "G18c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/test-utils/acceptance/boot.ts",
        "Select the user preferences entry with a case-sensitive PUT and an anchored roles query prefix",
      ],
      [
        "clients/admin/test-utils/acceptance/boot.ts",
        "Return the first submitted user over a fresh current user without consuming the original request",
      ],
    ],
  },
  {
    issue: 309,
    finding: "G16a",
    group: "clients/portal",
    tests: ["source-signup-failure.test.ts"],
    operations: [
      [
        "clients/portal/src/actions.js",
        "Report one failed replacement signup after expiry without sending another link or starting a reader session",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the failed replacement signup notification while preserving form data and body focus",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Offer Retry on failure and restore Sign up after dismissal before the next manual submission",
      ],
    ],
  },
  {
    issue: 312,
    finding: "G03a",
    group: "koenig/kg-html-to-lexical",
    tests: ["google-docs-source.test.ts"],
    operations: [
      [
        "koenig/kg-html-to-lexical/test/sources/google-docs.test.ts",
        "Compare the normal Google Docs wrapper and bold span with an escaped ampersand",
      ],
      [
        "koenig/kg-html-to-lexical/src/html-to-lexical.ts",
        "Decode one ampersand while preserving bold in the imported paragraph on draft create and edit",
      ],
    ],
  },
  {
    issue: 312,
    finding: "G03a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/posts.js",
        "Import a bold Google Docs phrase into a new post and an existing post draft with the current revision",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/pages.js",
        "Import a bold Google Docs phrase into a new page and an existing page draft with the current revision",
      ],
    ],
  },
  {
    issue: 313,
    finding: "G15a",
    group: "clients/admin",
    tests: ["admin-site-history.test.ts"],
    operations: [
      [
        "clients/admin/src/layout/app-sidebar/nav-main.tsx",
        "Follow the primary Owner View site link from Posts and dismiss the phone drawer",
      ],
      [
        "clients/admin/src/view-site/view-site.tsx",
        "Render the public headline in the Admin Site preview with its toolbar suppressed",
      ],
      [
        "clients/admin/src/layout/sidebar.acceptance.test.tsx",
        "Follow the active Admin destination through Back and Forward from controlled earlier history",
      ],
    ],
  },
  {
    issue: 310,
    finding: "G12e",
    group: "ghost",
    tests: ["redirect-yaml.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/redirects.js",
        "Accept a multipart YAML redirect rule and return its serialized attachment without the upload comment",
      ],
      [
        "ghost/core/server/services/custom-redirects/redirects-service.ts",
        "Keep the active temporary redirect after a malformed upload and reload it on reopening",
      ],
      [
        "ghost/core/server/web/shared/dynamic-redirect-manager.js",
        "Apply a temporary same-site regex capture without redirecting an unrelated path",
      ],
    ],
  },
  {
    issue: 314,
    finding: "G11a",
    group: "ghost",
    tests: ["site-export-routes.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/exports.js",
        "Distinguish an empty export selection from a denied routes request and an authorized download",
      ],
      [
        "ghost/core/server/data/exporter/site-exporter.ts",
        "Include the two active YAML files once when routes is selected once or twice after abandoning a client read",
      ],
    ],
  },
  {
    issue: 307,
    finding: "G07b",
    group: "clients/admin",
    tests: ["scheduling-auckland-picker.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/publish/components/publish-at-options.tsx",
        "Hold the preceding Auckland day at 02:35 in a UTC browser before editing only the date",
      ],
      [
        "clients/admin/src/editor/date-time-picker.tsx",
        "Observe the skipped and repeated 02:35 on date blur and recover on that day at 04:35",
      ],
    ],
  },
  {
    issue: 311,
    finding: "G13a",
    group: "ghost",
    tests: ["setup-description.test.ts"],
    operations: [
      [
        "ghost/core/server/auth/setup.ts",
        "Validate and trim the first description before creating the Owner and sending the welcome",
      ],
      [
        "ghost/test/e2e-api/admin/setup.test.ts",
        "Preserve first setup availability after invalid input and verify settings and mailbox after restart",
      ],
    ],
  },
  {
    issue: 315,
    finding: "G10b",
    group: "ghost",
    tests: ["top-commenters.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/stats.js",
        "Check access to top commenters filtered by report count for six staff roles and a guest",
      ],
      [
        "ghost/core/server/services/stats/comments-analytics.ts",
        "Select only a reported commenter with a null name and avatar and exclude a second visible commenter",
      ],
    ],
  },
  {
    issue: 316,
    finding: "G18a",
    group: "tools/gx",
    tests: ["newsletter-golden-preview.test.ts"],
    operations: [
      [
        "tools/gx/generate-golden-email.ts",
        "Exercise the golden draft and both preview segments through a disposable Owner session",
      ],
      [
        "tools/gx/test/golden-email.test.ts",
        "Delete the temporary draft after a refused preview and after a simulated preview error",
      ],
    ],
  },
  {
    issue: 317,
    finding: "G05a",
    group: "ghost",
    tests: ["bundled-theme-activation.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/themes.js",
        "Browse the default theme manifests and request bundled Casper as guest and Owner before uploading any theme",
      ],
      [
        "ghost/test/e2e-api/admin/themes.test.js",
        "Verify public theme identity and a same-origin asset across guest denial and the Owner activation attempt",
      ],
    ],
  },
  {
    issue: 318,
    finding: "G06a",
    group: "ghost",
    tests: ["cache-withdrawal.test.ts"],
    operations: [
      [
        "ghost/core/server/services/posts-public/index.ts",
        "Withdraw a public post while a cold Content list fill is waiting to enter the configured store",
      ],
      [
        "ghost/test/e2e-server/public-response-caches.isolated.test.ts",
        "Distinguish disabled cache reads from a cold boot with the posts public cache enabled during withdrawal",
      ],
    ],
  },
  {
    issue: 320,
    finding: "G16b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/services/routing/controllers/unsubscribe.js",
        "Keep both newsletter memberships while disabling only the selected comment or announcement notification",
      ],
      [
        "ghost/test/e2e-frontend/members.test.js",
        "Verify both notification categories across signed, member and staff reads after every one-click request",
      ],
    ],
  },
  {
    issue: 321,
    finding: "G09a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Follow a grant on one product through another subscription's activation, cancellation and stale deliveries",
      ],
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Distinguish a retained complimentary tier from an incomplete external subscription and a canceled history row",
      ],
    ],
  },
  {
    issue: 322,
    finding: "G16a",
    group: "clients/portal",
    tests: [],
    operations: [
      [
        "clients/portal/src/actions.js",
        "Keep the signup fallback visible after a failed form submission without automatically requesting another link",
      ],
      [
        "clients/portal/src/components/common/popup-notification.jsx",
        "Dismiss the signup error independently of sending a new request or closing the signup form",
      ],
      [
        "clients/portal/src/components/pages/signup-page.jsx",
        "Switch from Retry to Sign up when the replacement signup notification is dismissed",
      ],
    ],
  },
  {
    issue: 325,
    finding: "G14a",
    group: "ghost",
    tests: ["editor-presence-tabs.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/presence.js",
        "Inspect the effective presence flags and request a single draft lease from two tab identities in one staff session",
      ],
      [
        "ghost/core/server/services/editor-presence/editor-presence-service.ts",
        "Measure tab ownership through takeover, displaced departure, watch, renewal, release and reacquisition",
      ],
    ],
  },
  {
    issue: 324,
    finding: "G02a",
    group: "clients/admin",
    tests: ["staff-suspension.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/general/staff-actions.acceptance.test.tsx",
        "Cancel suspension and then suspend and restore an invited Author through the Owner's staff directory",
      ],
      [
        "clients/admin/src/settings/general/user-detail-modal.tsx",
        "Compare the Author status marker in the profile and directory after each confirmed edit and reload",
      ],
    ],
  },
  {
    issue: 324,
    finding: "G02a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/users.js",
        "Update only staff status as Owner and verify the saved Author and the independent member with the same email",
      ],
    ],
  },
  {
    issue: 327,
    finding: "G07b",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/date-time-picker.tsx",
        "Reparse an accepted wall minute on a different publication date across a forward or backward offset change",
      ],
      [
        "clients/admin/src/editor/date-time-picker.tsx",
        "Distinguish an edit to the date from entering a new time when leaving the schedule fields",
      ],
      [
        "clients/admin/src/editor/publish/components/publish-at-options.tsx",
        "Keep the resolved fields and occurrence together across a web post date blur and an unchanged blur",
      ],
    ],
  },
  {
    issue: 323,
    finding: "G15a",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/layout/app-sidebar/nav-main.tsx",
        "Keep the main View site link in Admin and expose the external destination as a separate action",
      ],
      [
        "clients/admin/src/view-site/view-site.tsx",
        "Mount the publication homepage with a stable version and the toolbar suppressed for each new visit",
      ],
      [
        "clients/admin/src/layout/sidebar.acceptance.test.tsx",
        "Keep the Site visit in the original tab across Back and Forward and guard an unsaved tag on departure",
      ],
      [
        "clients/admin/src/private-site-login.acceptance.test.tsx",
        "Reuse the private grant for two in-Admin site previews before an independent frontend page and draft preview",
      ],
    ],
  },
  {
    issue: 328,
    finding: "G10b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/stats.js",
        "Authorize the reported-comment ranking before parsing the request and return the filtered result to staff who can browse comments",
      ],
      [
        "ghost/core/server/services/stats/comments-analytics.ts",
        "Rank members by distinct reported comments in inclusive UTC days and break equal counts by member ID",
      ],
      [
        "ghost/test/e2e-api/admin/comments-stats.test.ts",
        "Check ranking ties, hidden and deleted comments, multiple reports and both edges of the selected days",
      ],
    ],
  },
  {
    issue: 329,
    finding: "G13a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/auth/setup.ts",
        "Trim the optional setup description and enforce the 200-character boundary before hashing or creating an Owner",
      ],
      [
        "ghost/core/server/auth/setup.ts",
        "Persist the first description or the publication default alongside the initial title and Owner",
      ],
      [
        "ghost/test/e2e-api/admin/setup.test.ts",
        "Check description defaults, Unicode limits and restart separately from the missing Owner welcome",
      ],
    ],
  },
  {
    issue: 319,
    finding: "G04e",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/feature-image.tsx",
        "Expose the local draft chooser and show a saved local feature with a keyboard-accessible Alt field",
      ],
      [
        "clients/admin/src/editor/use-image-field-upload.ts",
        "Stage the current draft image before releasing navigation and reject invalid or canceled upload results",
      ],
      [
        "clients/admin/src/editor/session/feature-image-binding.ts",
        "Preserve prefilled alt on selection and commit subsequent edits against the last acknowledged draft revision",
      ],
      [
        "clients/admin/src/editor/editor-feature-image.acceptance.test.tsx",
        "Verify desktop draft selection, quoted alt and saved features on both draft types through a fresh read and reopen",
      ],
    ],
  },
  {
    issue: 326,
    finding: "G17a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/settings/settings-service.js",
        "Read the raw social choice and calculated Network field both with and without the social_web group filter",
      ],
      [
        "ghost/core/server/services/settings-helpers/settings-helpers.js",
        "Compare the calculated private-mode veto with an unchanged public social choice",
      ],
    ],
  },
  {
    issue: 326,
    finding: "G17a",
    group: "clients/admin",
    tests: ["network-private.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/growth/network.tsx",
        "Check the Network switch and distinguish private-mode guidance from the custom domain warning",
      ],
      [
        "clients/admin/src/settings/growth/network.acceptance.test.tsx",
        "Restore a public site and recheck the private warning and disabled switch after reload",
      ],
    ],
  },
  {
    issue: 331,
    finding: "G05c",
    group: "ghost",
    tests: ["inactive-theme-delete.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/themes.js",
        "Compare the first and repeated deletion of an inactive custom theme after switching away from it",
      ],
      [
        "ghost/test/e2e-api/admin/themes.test.js",
        "Recheck the complete installed theme list, sole active theme and anonymous home page after both deletion attempts",
      ],
    ],
  },
  {
    issue: 332,
    finding: "G12f",
    group: "ghost",
    tests: ["public-llms-index.test.ts"],
    operations: [
      [
        "ghost/core/frontend/services/llms/handler.js",
        "Read the anonymous llms.txt index and its well-known alias twice without following redirects",
      ],
      [
        "ghost/core/frontend/services/llms/service.js",
        "Check a single published entry and its exact Markdown destination against a separate draft",
      ],
      [
        "ghost/test/e2e-frontend/llms-routes.test.js",
        "Check the published article and draft access before and after repeat index reads",
      ],
    ],
  },
  {
    issue: 330,
    finding: "G06d",
    group: "ghost",
    tests: ["author-website.test.ts"],
    operations: [
      [
        "ghost/core/server/models/user.js",
        "Compare the Author profile update for a bare host and path with and without a numeric port against explicit HTTP",
      ],
      [
        "ghost/core/server/api/endpoints/authors-public.js",
        "Read the published Author by slug before each profile edit and repeat the selected public fields",
      ],
      [
        "ghost/test/e2e-api/admin/users.test.js",
        "Retain the Owner profile and previous valid website across malformed input and a forbidden edit",
      ],
    ],
  },
  {
    issue: 333,
    finding: "G06e",
    group: "ghost",
    tests: ["author-feed-order.test.ts"],
    operations: [
      [
        "ghost/core/frontend/services/rss/cache.js",
        "Warm both author feeds and inspect the first reads after reversing only the order of the shared byline",
      ],
      [
        "ghost/core/frontend/services/rss/generate-feed.js",
        "Compare the channel identity and sole primary creator with stable article GUID and link on both author feeds",
      ],
      [
        "ghost/test/unit/frontend/services/rss/generate-feed.test.js",
        "Verify one item per author and the changed primary creator after a revision-checked post update",
      ],
    ],
  },
  {
    issue: 335,
    finding: "G06f",
    group: "ghost",
    tests: ["comment-access-long.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Check the exact last character of a generated staff post excerpt before and after removing a complimentary grant",
      ],
      [
        "ghost/test/e2e-api/members-comments/post-access.test.js",
        "Distinguish published comment visibility from reader access to long paid text on both detail and thread reads",
      ],
    ],
  },
  {
    issue: 336,
    finding: "G05e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Check a locale-only Owner write and independent settings read before each fresh guest article visit",
      ],
      [
        "ghost/core/frontend/helpers/comments.js",
        "Observe the publication locale supplied to guest comments through the visible sign-in action and document language",
      ],
    ],
  },
  {
    issue: 336,
    finding: "G05e",
    group: "packages/i18n",
    tests: ["discussion-locale.test.ts"],
    operations: [
      [
        "packages/i18n/locales/de/comments.json",
        "Check the pinned German guest sign-in label when the publication locale changes and returns to English",
      ],
    ],
  },
  {
    issue: 339,
    finding: "G05h",
    group: "clients/admin",
    tests: ["navigation-page-suggestion.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/hooks/site/use-navigation-link-suggestions.ts",
        "Search by a shared title stem after a post match and distinguish a published page from a draft",
      ],
      [
        "clients/admin/src/settings/site/navigation/url-suggestion-input.tsx",
        "Choose a suggested page with the keyboard in a new primary navigation row",
      ],
      [
        "clients/admin/src/settings/site/navigation.acceptance.test.tsx",
        "Compare a selected page with an independently entered relative path through settings and anonymous Source navigation",
      ],
    ],
  },
  {
    issue: 342,
    finding: "G08d",
    group: "ghost",
    tests: ["newsletter-temporary-failure.test.ts"],
    operations: [
      [
        "ghost/core/server/services/email-analytics/email-analytics-service.ts",
        "Replay a temporary recipient failure across two latest-event polls, then ingest a later delivery",
      ],
      [
        "ghost/core/server/services/email-analytics/newsletter-email-analytics-batch-processor.js",
        "Process a synthetic temporary failure without incrementing a newsletter’s failed count",
      ],
      [
        "ghost/core/server/services/email-service/newsletter-email-event-storage.js",
        "Retain a temporary failure independently of the failed and delivered timestamps on the recipient",
      ],
      [
        "ghost/test/e2e-api/admin/emails.test.js",
        "Browse the recorded failure with its recipient as the Owner before and after replay and delivery",
      ],
    ],
  },
  {
    issue: 334,
    finding: "G12e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Route redirect uploads and downloads through staff authentication and the integration allowlist",
      ],
      [
        "ghost/core/server/web/api/middleware/upload.js",
        "Require a single named redirects file with a case-insensitive YAML extension and an accepted media type",
      ],
      [
        "ghost/core/server/api/endpoints/redirects.js",
        "Authorize temporary redirect upload and attachment download under the current staff role",
      ],
      [
        "ghost/core/server/services/custom-redirects/redirect-config-parser.ts",
        "Parse and serialize a bounded 302 mapping with literal same-site targets and one optional capture",
      ],
      [
        "ghost/core/server/services/custom-redirects/redirects-service.ts",
        "Replace validated temporary rules together and recover the same routing table on restart",
      ],
      [
        "ghost/core/server/web/shared/dynamic-redirect-manager.js",
        "Match an anchored literal slug or lowercase capture and forward query parameters on temporary redirects",
      ],
      [
        "ghost/test/e2e-api/admin/redirects.test.js",
        "Check accepted and refused replacements through restart across staff sessions and tokens",
      ],
      [
        "ghost/core/server/data/exporter/site-exporter.ts",
        "Compare the active redirects download on either side of the routes-only export requests",
      ],
    ],
  },
  {
    issue: 337,
    finding: "G12h",
    group: "ghost",
    tests: ["content-amp.test.ts"],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/content/middleware.js",
        "Authenticate anonymous and keyed Content page requests before AMP handling in both rounds",
      ],
      [
        "ghost/core/server/web/shared/middleware/pretty-urls.js",
        "Distinguish a trailing AMP page slug from an ordinary unknown slug on a mounted Content endpoint",
      ],
      [
        "ghost/core/server/web/shared/middleware/redirect-amp-urls.ts",
        "Remove the AMP suffix from the mounted page path and preserve the exact search on the same origin",
      ],
    ],
  },
  {
    issue: 341,
    finding: "G08c",
    group: "ghost",
    tests: ["newsletter-null-receipt.test.ts"],
    operations: [
      [
        "ghost/core/server/services/email-service/mailgun-email-provider.js",
        "Distinguish a successful submission with a null provider ID from a lost response",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Inspect persisted editions after accepting one submission with a receipt and one without it",
      ],
      [
        "ghost/core/server/services/email-service/sending-status.ts",
        "Compare submitting progress and retry eligibility before and after restarting an accepted newsletter without a receipt",
      ],
    ],
  },
  {
    issue: 338,
    finding: "G05i",
    group: "ghost",
    tests: ["theme-query-page.test.ts"],
    operations: [
      [
        "ghost/core/frontend/helpers/get.js",
        "Request the second pair of South posts separately from the enclosing North archive page",
      ],
      [
        "ghost/core/frontend/services/routing/controllers/channel.js",
        "Hold the first North archive page and its navigation constant across a filtered South query",
      ],
      [
        "ghost/test/e2e-api/admin/themes.test.js",
        "Separate the upload and inactive listing of a paged query theme from its activation or refusal",
      ],
      [
        "ghost/test/e2e-frontend/helpers/get.test.js",
        "Exercise a literal tag filter and two-result limit across consecutive pages for different viewers",
      ],
    ],
  },
  {
    issue: 340,
    finding: "G12i",
    group: "ghost",
    tests: ["admin-search-posts.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/search-index.js",
        "Compare Admin post search membership for Owner, Author, guest and the returning Owner",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/search-index.js",
        "Verify exactly the eight selected Admin post search fields against ordinary post reads",
      ],
      [
        "ghost/test/e2e-api/admin/search-index.test.js",
        "Inspect post index status, type and cache across independent staff sessions and the anonymous refusal",
      ],
    ],
  },
  {
    issue: 344,
    finding: "G06d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/user.js",
        "Supply HTTP for a bare dotted Author website host followed by a numeric port with an optional path",
      ],
      [
        "ghost/core/server/data/schema/schema.ts",
        "Check website length after HTTP insertion and reject invalid ports and non-web schemes",
      ],
      [
        "ghost/test/e2e-api/admin/users.test.js",
        "Save two dotted website hosts with ports across repeated self edits and retain the secure address on refusal",
      ],
      [
        "ghost/test/e2e-api/content/author-fields.test.ts",
        "Check the first and warm public author projection after switching between bare and explicit website ports",
      ],
    ],
  },
  {
    issue: 345,
    finding: "G12f",
    group: "ghost",
    tests: ["llms-index-access.test.ts"],
    operations: [
      [
        "ghost/core/frontend/services/llms/service.js",
        "Distinguish a disabled public index from a private publication and a missing setting",
      ],
      [
        "ghost/core/frontend/services/llms/handler.js",
        "Revisit both index paths after disabling and restoring discovery and changing publication privacy",
      ],
      [
        "ghost/core/frontend/web/middleware/llms-discovery.ts",
        "Remove discovery headers on disabled and private index responses and check both after restoration",
      ],
      [
        "ghost/core/frontend/apps/private-blogging/lib/middleware.js",
        "Separate anonymous private index requests from requests with a valid publication grant",
      ],
      [
        "ghost/test/e2e-frontend/llms-routes.test.js",
        "Compare the original public index entry and body after each discovery and privacy reversal",
      ],
    ],
  },
  {
    issue: 346,
    finding: "G05e",
    group: "ghost",
    tests: ["publication-locale.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Give each new or upgraded publication an English locale independent of its timezone",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Commit the valid sibling of a rejected locale and guard independent publication edits",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Read the site locale and preserve omitted values, normalized scalar bindings and invalidation on valid Admin writes",
      ],
      [
        "ghost/test/e2e-api/admin/settings.test.js",
        "Compare locale edits across a new Owner session, denied writes, group filters and independent title validation",
      ],
    ],
  },
  {
    issue: 347,
    finding: "G05h",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/settings/hooks/site/use-navigation-link-suggestions.ts",
        "Offer up to five published routable page matches before posts using independently fallible authorized listings",
      ],
      [
        "clients/admin/src/settings/site/navigation/url-suggestion-input.tsx",
        "Preserve the active keyboard destination when page and post listings resolve out of order",
      ],
      [
        "clients/admin/src/settings/site/navigation.acceptance.test.tsx",
        "Compare a delayed page listing, separate source failures and keyboard selection followed by saved primary navigation",
      ],
    ],
  },
  {
    issue: 348,
    finding: "G08d",
    group: "ghost",
    tests: ["newsletter-failure-access.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/emails.js",
        "Check recipient failure access for an Owner, Author, promoted Editor, guest and returning Owner across two editions",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/email-failures.ts",
        "Verify the included address and temporary diagnostic belong only to the permitted first edition",
      ],
      [
        "ghost/test/e2e-api/admin/emails.test.js",
        "Associate two accepted messages for one recipient with separate editions before reading a single temporary failure",
      ],
    ],
  },
  {
    issue: 350,
    finding: "G13b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/images.js",
        "Compare two independent Owner uploads under the same PNG basename in both creation orders",
      ],
      [
        "ghost/core/server/adapters/storage/LocalStorageBase.ts",
        "Read different PNG bytes at the same pathname across independent installations and restarts",
      ],
    ],
  },
  {
    issue: 351,
    finding: "G13c",
    group: "ghost",
    tests: ["upgrade-status.test.ts"],
    operations: [
      [
        "ghost/core/server/adapters/upgrade/NoopUpgradeAdapter.ts",
        "Distinguish the default unsupported adapter and its reason from an absent route",
      ],
      [
        "ghost/core/server/api/endpoints/upgrades.ts",
        "Look up a valid unknown job twice without submitting an upgrade request",
      ],
      [
        "ghost/test/e2e-api/admin/upgrades.test.ts",
        "Check private status and job responses between Owner controls and compare anonymous denials",
      ],
    ],
  },
  {
    issue: 349,
    finding: "G11a",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Serve the fixed default routing attachment to authenticated settings readers separately from export permission",
      ],
      [
        "ghost/core/server/api/endpoints/exports.js",
        "Authorize explicit routes downloads before fetching the title or redirects and reject an empty selection",
      ],
      [
        "ghost/core/server/data/exporter/site-exporter.ts",
        "Assemble the routing pair from default routes and the current normalized redirect rules before returning headers",
      ],
      [
        "ghost/test/e2e-api/admin/exports-download.test.js",
        "Check role and token access, abandoned reads and both complete ZIP downloads after replacing the redirects file",
      ],
    ],
  },
  {
    issue: 353,
    finding: "G03c",
    group: "ghost",
    tests: ["toggle-draft.test.ts"],
    operations: [
      [
        "ghost/test/e2e-api/admin/posts.test.ts",
        "Compare a formatted Toggle insertion on a private draft and reuse the original revision after a refusal",
      ],
    ],
  },
  {
    issue: 353,
    finding: "G03c",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/toggle/toggle-renderer.ts",
        "Compare the closed Toggle heading and bold body before and after the card crosses a divider",
      ],
    ],
  },
  {
    issue: 354,
    finding: "G03h",
    group: "ghost",
    tests: ["unknown-card-retry.test.ts"],
    operations: [
      [
        "ghost/core/server/models/base/plugins/events.js",
        "Compare the unchanged retry of a mixed document using the initial revision after discarding a completed response",
      ],
      [
        "ghost/test/legacy/models/model-posts.test.js",
        "Check the saved siblings and private draft after an identical manual retry with a stale timestamp",
      ],
    ],
  },
  {
    issue: 354,
    finding: "G03h",
    group: "koenig/kg-lexical-html-renderer",
    tests: [],
    operations: [
      [
        "koenig/kg-lexical-html-renderer/src/LexicalHTMLRenderer.ts",
        "Separate preservation of an unknown middle node in Lexical from loss of the following button in rendered HTML",
      ],
    ],
  },
  {
    issue: 355,
    finding: "G10c",
    group: "ghost",
    tests: ["newsletter-link-length.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/schema.ts",
        "Place an overlong tagged destination between links of 1,999 and 2,000 characters and repeat at the declared limit",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Compare direct fallback and partial tracking after one destination exceeds the redirect limit",
      ],
      [
        "ghost/test/e2e-api/admin/links.test.js",
        "Compare unused link registrations, two visits per tracked placement and one distinct reader across neighboring links",
      ],
    ],
  },
  {
    issue: 356,
    finding: "G05i",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/frontend/helpers/get.js",
        "Select the second page of a literal tag query inside an index with a separately bounded loop",
      ],
      [
        "ghost/core/frontend/helpers/get.js",
        "Read the second filtered pair in the current viewer context without replacing the enclosing archive pagination",
      ],
      [
        "ghost/test/e2e-api/admin/themes.test.js",
        "Reject invalid page arguments without installing the candidate and preserve the first tag query until activation",
      ],
    ],
  },
  {
    issue: 352,
    finding: "G08h",
    group: "ghost",
    tests: ["newsletter-mailbox.test.ts"],
    operations: [
      [
        "ghost/core/server/services/email-service/sending-service.js",
        "Distinguish a filtered proof recipient from a skipped provider call for three single-mailbox inputs",
      ],
      [
        "ghost/core/server/lib/mailgun/mailgun-client.js",
        "Count a proof submission without a recipient separately from accepted deliveries and raw requests",
      ],
      [
        "ghost/test/e2e-api/admin/email-previews.test.js",
        "Keep a valid unregistered test recipient as a fresh control for consecutive dots, a display name and a group",
      ],
    ],
  },
  {
    issue: 358,
    finding: "G15b",
    group: "clients/admin",
    tests: ["staff-comment-preference.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/general/users/email-notifications-tab.tsx",
        "Open the Comments preference for another Administrator and compare switching it off and back on",
      ],
      [
        "clients/admin/src/settings/general/staff-profile.acceptance.test.tsx",
        "Distinguish discarding a changed staff Comments preference from saving it for one account",
      ],
    ],
  },
  {
    issue: 359,
    finding: "G11c",
    group: "ghost",
    tests: ["backup-refusal.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/db.js",
        "Request one local backup name as Owner, Editor and guest before and after a draft change",
      ],
      [
        "ghost/core/server/data/db/backup.js",
        "Read the original draft snapshot after each refused replacement while the live draft has a different title",
      ],
      [
        "ghost/test/e2e-api/admin/backup.test.js",
        "Separate an absent authenticated backup operation from a role refusal on a disposable database",
      ],
    ],
  },
  {
    issue: 360,
    finding: "G15c",
    group: "ghost",
    tests: ["draft-history-preview.test.ts"],
    operations: [
      [
        "ghost/core/server/lib/post-revisions.ts",
        "Check two independently stored draft snapshots and their ordering before and after viewing the older one",
      ],
      [
        "ghost/core/server/models/post.js",
        "Request the saved revision relation with authors while keeping the current draft and timestamp intact",
      ],
    ],
  },
  {
    issue: 360,
    finding: "G15c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/settings/post-history-modal.tsx",
        "Open the newest draft entry and select the prior title and body without invoking Restore",
      ],
      [
        "clients/admin/src/editor/editor-settings-post-history.acceptance.test.tsx",
        "Dismiss a prior draft preview without a post mutation and reopen the unchanged latest save",
      ],
    ],
  },
  {
    issue: 361,
    finding: "G16d",
    group: "ghost",
    tests: ["tier-trial-edit.test.ts"],
    operations: [
      [
        "ghost/core/server/services/tiers/tiers-api.js",
        "Preserve an omitted trial during a name-only tier edit and distinguish an explicitly present null",
      ],
      [
        "ghost/core/server/services/tiers/tier.js",
        "Normalize a present null trial to numeric zero on an authorized Admin edit",
      ],
      [
        "ghost/test/e2e-api/admin/tiers.test.js",
        "Clear seven trial days with null and compare independent reads, denial and a numeric zero edit",
      ],
    ],
  },
  {
    issue: 357,
    finding: "G10d",
    group: "ghost",
    tests: ["analytics-ingestion-outage.test.ts"],
    operations: [
      [
        "ghost/core/frontend/src/ghost-stats/ghost-stats.js",
        "Observe a visible article after its first valid page hit receives HTTP 503",
      ],
      [
        "ghost/test/unit/frontend/public/ghost-stats.test.js",
        "Separate ingestion refusal from a reporting outage and verify the next two real navigations",
      ],
      [
        "ghost/core/frontend/helpers/ghost_head.js",
        "Preserve the configured site and per-article identity through a collector outage",
      ],
    ],
  },
  {
    issue: 362,
    finding: "G15g",
    group: "clients/admin",
    tests: ["editor-shortcuts-escape.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/editor-settings-keyboard-shortcuts.acceptance.test.tsx",
        "Open a saved post’s shortcut reference with Enter and dismiss it by Escape and Close",
      ],
      [
        "clients/admin/src/editor/settings/settings-subview.tsx",
        "Check exact active controls on shortcut pane entry, dismissal and keyboard re-entry",
      ],
    ],
  },
  {
    issue: 363,
    finding: "G15f",
    group: "clients/admin",
    tests: ["mobile-traffic-metrics.test.ts"],
    operations: [
      [
        "clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx",
        "Compare keyboard opening, cancellation and reselection of Web traffic metrics on a phone",
      ],
      [
        "clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx",
        "Distinguish arrow focus and activation of a desktop Web traffic tab using a known daily bucket",
      ],
    ],
  },
  {
    issue: 364,
    finding: "G16c",
    group: "ghost",
    tests: ["admin-member-session-removal.test.ts"],
    operations: [
      [
        "ghost/core/server/services/members/members-api/services/member-bread-service.js",
        "Check one member’s transient ID rotation through two reader contexts and a separate member",
      ],
      [
        "ghost/test/e2e-api/admin/members.test.js",
        "Verify the exact Admin session deletion, empty response and fresh local sign-in after revocation",
      ],
    ],
  },
  {
    issue: 364,
    finding: "G16c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/members/detail/member-actions-menu.tsx",
        "Locate sign-out for one selected member from the Admin detail page",
      ],
      [
        "clients/admin/src/members/detail/member-logout-modal.tsx",
        "Cancel an all-device sign-out before confirming the same selection again",
      ],
    ],
  },
  {
    issue: 365,
    finding: "G16f",
    group: "ghost",
    tests: ["member-field-refusal.test.ts"],
    operations: [
      [
        "ghost/test/e2e-api/members/custom-fields.test.ts",
        "Compare member access to writable and staff-only short text values before and after refused writes",
      ],
      [
        "ghost/core/server/services/members-metafields/metafields/values-service.ts",
        "Compare the error for a private field with the error for a nonexistent key on a member update",
      ],
    ],
  },
  {
    issue: 368,
    finding: "G02b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/models/api-key.js",
        "Observe a single secret change as a refresh attributed to the verified Owner",
      ],
      [
        "ghost/core/server/api/endpoints/actions.js",
        "Filter actions separately for sibling Admin and Content credentials immediately before and after rotation",
      ],
      [
        "ghost/test/e2e-api/admin/integrations.test.js",
        "Retain revocation and scope checks while comparing the acting user on a refreshed integration key",
      ],
    ],
  },
  {
    issue: 366,
    finding: "G13c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/adapters/upgrade/NoopUpgradeAdapter.ts",
        "Return the unconfigured status and echo an opaque job identifier as unknown without contacting a host",
      ],
      [
        "ghost/core/server/api/endpoints/upgrades.ts",
        "Apply staff authorization and job validation in order for the two default upgrade reads",
      ],
      [
        "ghost/test/e2e-api/admin/upgrades.test.ts",
        "Check default upgrade reads across an Administrator promotion, demotion and independent credentials",
      ],
    ],
  },
  {
    issue: 367,
    finding: "G10c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/lib/link-replacer.ts",
        "Discard every newsletter substitution after an oversized tagged destination while preserving earlier registrations",
      ],
      [
        "ghost/core/server/services/email-service/email-renderer.js",
        "Apply the redirect length boundary after audience selection and destination tagging",
      ],
      [
        "ghost/test/unit/server/lib/link-replacer.test.ts",
        "Exercise whole-message fallback with the first oversized link at three different positions",
      ],
    ],
  },
  {
    issue: 369,
    finding: "G02c",
    group: "clients/admin",
    tests: ["draft-session-cancel.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/editor-session-expiry.acceptance.test.tsx",
        "Observe cancellation and a single explicit retry after a real timed draft refusal",
      ],
      [
        "clients/admin/src/editor/engine/save-engine.ts",
        "Count writes across a three-second debounce, sign-in abandonment, reconnect and successful recovery",
      ],
      [
        "clients/admin/src/editor/session/reauth-dialog.tsx",
        "Compare the availability of in-place sign-in after autosave and Retry",
      ],
    ],
  },
  {
    issue: 371,
    finding: "G09d",
    group: "ghost",
    tests: ["webhook-edit-conflict.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/webhooks.js",
        "Distinguish a duplicate webhook edit from a duplicate creation for the owning integration",
      ],
      [
        "ghost/test/e2e-api/admin/webhooks.test.js",
        "Recover from a collision using a different event and verify removal through a separate staff session",
      ],
    ],
  },
  {
    issue: 373,
    finding: "G02d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/auth/session/session-service.ts",
        "Recheck same-user verification after a second sign-in and independent logout without forcing trust",
      ],
      [
        "ghost/test/e2e-api/admin/session.test.js",
        "Distinguish a newly challenged browser from a previously verified browser after normal sign-out",
      ],
    ],
  },
  {
    issue: 370,
    finding: "G02e",
    group: "ghost",
    tests: ["staff-dislike-details.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/comment-dislikes.js",
        "Distinguish a staff moderation list from a member vote on one comment",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Select only negative scores for the requested comment and include each voter",
      ],
      [
        "ghost/test/e2e-api/admin/comments.test.js",
        "Replay a mixed vote fixture and verify the surrounding reader choices",
      ],
    ],
  },
  {
    issue: 372,
    finding: "G09e",
    group: "ghost",
    tests: ["tag-added-webhook.test.ts"],
    operations: [
      [
        "ghost/core/server/models/tag.js",
        "Distinguish tag creation from a later edit of the same public tag",
      ],
      [
        "ghost/core/server/services/webhooks/listen.js",
        "Observe tag.added separately from the registered post.published control",
      ],
      [
        "ghost/test/e2e-webhooks/tags.test.js",
        "Compare the signed tag payload with the saved public tag and an empty previous object",
      ],
    ],
  },
  {
    issue: 374,
    finding: "G17b",
    group: "ghost",
    tests: ["app-installations-disabled.test.ts"],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Authenticate the installation list request before applying the disabled apps gate",
      ],
      [
        "ghost/core/shared/labs.js",
        "Distinguish a disabled apps feature from a missing installations handler",
      ],
      [
        "ghost/test/e2e-api/admin/app-installations.test.ts",
        "Check the ordinary legacy configuration outside the enabled installation suite",
      ],
    ],
  },
  {
    issue: 375,
    finding: "G15b",
    group: "ghost",
    tests: ["staff-comment-notifications-api.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/schema.ts",
        "Give existing and newly invited staff an enabled Comments preference",
      ],
      [
        "ghost/core/server/data/schema/validator.ts",
        "Validate and normalize the measured comment notification inputs after checking access",
      ],
      [
        "ghost/core/server/api/endpoints/users.js",
        "Exclude a private Comments change from public invalidation while preserving combined profile edits",
      ],
      [
        "ghost/core/server/models/user.js",
        "Read a saved false value through staff profiles and retain the default for setup",
      ],
      [
        "ghost/test/e2e-api/admin/users.test.js",
        "Check the selected staff user after repeated writes, omissions, denied edits and a fresh session",
      ],
    ],
  },
  {
    issue: 376,
    finding: "G15g",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/settings/keyboard-shortcuts.ts",
        "Reuse the four ordered groups and platform-specific shortcut tokens in the post reference",
      ],
      [
        "clients/admin/src/editor/settings/keyboard-shortcuts-section.tsx",
        "Render each shortcut as a read-only label and key sequence with an accessible back control",
      ],
      [
        "clients/admin/src/editor/settings/settings-subview.tsx",
        "Keep Post settings mounted and move focus into and out of the shortcut pane",
      ],
      [
        "clients/admin/src/editor/editor-settings-keyboard-shortcuts.acceptance.test.tsx",
        "Verify all 51 shortcut labels and tokens with scroll, keyboard re-entry and two focus returns",
      ],
    ],
  },
  {
    issue: 377,
    finding: "G15f",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx",
        "Switch the publication traffic metric in an end-aligned compact menu and restore trigger focus",
      ],
      [
        "clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx",
        "Keep the chosen series through the mobile boundary independently of desktop arrow activation",
      ],
      [
        "clients/admin/src/analytics/views/stats/web/components/web-kpis.tsx",
        "Verify the traffic trigger, menu alignment, selection, date and daily tooltip on both sides of 640 pixels",
      ],
    ],
  },
  {
    issue: 379,
    finding: "G15c",
    group: "ghost",
    tests: ["draft-revision-read.test.ts"],
    operations: [
      [
        "ghost/core/server/models/post.js",
        "Read ordered snapshots for a single draft at the requested saved version without applying a webhook cutoff",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/admin/posts.ts",
        "Expose revision fields only on the explicit Admin draft detail relation",
      ],
      [
        "ghost/core/server/models/post-revision.js",
        "Remove the writer reference and include a private profile only for nested author requests",
      ],
      [
        "ghost/test/e2e-api/admin/post-fields.test.ts",
        "Check draft revision projections across sessions, staff keys, a legacy integration and denied readers",
      ],
      [
        "ghost/core/server/lib/post-revisions.ts",
        "Verify oldest-first order of the two stored versions independently of editor preview availability",
      ],
    ],
  },
  {
    issue: 381,
    finding: "G17e",
    group: "ghost",
    tests: ["recommendation-clicks.test.ts"],
    operations: [
      [
        "ghost/core/server/services/recommendations/service/recommendation-controller.ts",
        "Distinguish an anonymous click from a verified free reader on the same recommendation",
      ],
      [
        "ghost/core/server/services/recommendations/service/recommendation-service.ts",
        "Verify recommendation and member identity after each click without adding a subscription",
      ],
      [
        "ghost/test/e2e-api/members/recommendations.test.js",
        "Retain the unrelated directory entry and empty subscription history while measuring missing click writes",
      ],
    ],
  },
  {
    issue: 382,
    finding: "G17c",
    group: "ghost",
    tests: ["free-announcement-dismissal.test.ts"],
    operations: [
      [
        "ghost/core/frontend/helpers/ghost_head.js",
        "Check the announcement bootstrap and same-site endpoint after a free-only Owner edit",
      ],
      [
        "ghost/core/server/api/endpoints/announcements.js",
        "Compare guest and verified free audience responses before and after replacing the announcement body",
      ],
      [
        "ghost/test/e2e-api/members/announcement.test.js",
        "Check the empty guest announcement envelope separately from a missing members route",
      ],
    ],
  },
  {
    issue: 382,
    finding: "G17c",
    group: "clients/announcement-bar",
    tests: [],
    operations: [
      [
        "clients/announcement-bar/src/components/announcement-bar.tsx",
        "Observe session dismissal across a reload and reappearance when only the notice changes",
      ],
      [
        "clients/announcement-bar/test/acceptance/app.test.tsx",
        "Verify a fresh authorized read on reload and separate the absent Worker client from a successful close",
      ],
    ],
  },
  {
    issue: 378,
    finding: "G16c",
    group: "ghost",
    tests: ["admin-member-session-api.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/members.js",
        "Apply logout ID validation and member edit permission in the measured order for the Admin sessions DELETE",
      ],
      [
        "ghost/core/server/services/members/members-api/repositories/member-repository.js",
        "Invalidate only the selected reader’s existing sessions and allow a repeated request",
      ],
      [
        "ghost/test/e2e-api/admin/members.test.js",
        "Exercise session removal with independent staff, reader and token credentials before and after role changes",
      ],
    ],
  },
  {
    issue: 380,
    finding: "G02c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/session/error-mapping.ts",
        "Separate an expired timed draft save from a signed-in author losing write permission",
      ],
      [
        "clients/admin/src/editor/session/reauth-dialog.tsx",
        "Sign the displayed writer back in and handle a new-device challenge without leaving the draft",
      ],
      [
        "clients/admin/src/editor/engine/save-engine.ts",
        "Resume the latest held draft once after checking current writer, draft access and revision",
      ],
      [
        "clients/admin/src/editor/editor-session-expiry.acceptance.test.tsx",
        "Check timed refusal, cancellation, retry, wrong password and verified return against an independent draft reader",
      ],
    ],
  },
  {
    issue: 380,
    finding: "G02c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/posts.js",
        "Refuse a held draft edit if the actual staff identity changes between the editor read and the PUT",
      ],
    ],
  },
  {
    issue: 384,
    finding: "G17b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Recognize only the canonical disabled installation list GET after Admin access checks",
      ],
      [
        "ghost/core/shared/labs.js",
        "Return the private default disabled apps error before any installation browse",
      ],
      [
        "ghost/test/e2e-api/admin/app-installations.test.ts",
        "Distinguish the disabled flag error from a fallback and from denied credentials across all staff roles",
      ],
    ],
  },
  {
    issue: 385,
    finding: "G15b",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/settings/general/user-detail-modal.tsx",
        "Select Email Notifications on reload and preserve a pending Comments change across settings tabs",
      ],
      [
        "clients/admin/src/settings/general/users/email-notifications-tab.tsx",
        "Expose the authorized Comments switch and save just the changed preference",
      ],
      [
        "clients/admin/src/settings/general/staff-profile.acceptance.test.tsx",
        "Check keyboard focus, discard, exact Comments saves and independent profile reads after reload",
      ],
    ],
  },
  {
    issue: 383,
    finding: "G17d",
    group: "ghost",
    tests: ["automation-disable.test.ts"],
    operations: [
      [
        "ghost/core/server/services/automations/service.ts",
        "Verify suppression of the startup poll and both subscriptions before placing any wait steps",
      ],
      [
        "ghost/core/server/api/endpoints/automations.ts",
        "Compare a gated Owner status edit and separate anonymous refusal with the enabled flag",
      ],
      [
        "ghost/test/unit/server/services/automations/database-automations-repository.test.ts",
        "Read all four stored steps after disabling one automation with expired and fresh claims",
      ],
    ],
  },
  {
    issue: 387,
    finding: "G02b",
    group: "ghost",
    tests: ["key-action-access.test.ts"],
    operations: [
      [
        "ghost/core/server/auth/permissions/permissions-data.ts",
        "Observe one filtered refresh through a personal key and an existing session across promotion and demotion",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/middleware.js",
        "Separate legacy integration access to refresh history from anonymous and staff results",
      ],
      [
        "ghost/test/e2e-api/admin/actions.test.js",
        "Check the selected resource and included actor on repeated authorized refresh reads without returning key material",
      ],
    ],
  },
  {
    issue: 388,
    finding: "G08c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/services/email-service/mailgun-email-provider.js",
        "Count message POSTs independently of parses, receipts and unrelated requests at the local provider boundary",
      ],
      [
        "ghost/core/server/services/email-service/batch-sending-service.js",
        "Confirm two distinct submissions and their receipt histories across publication restart and two ticks",
      ],
      [
        "ghost/core/server/services/email-service/sending-status.ts",
        "Distinguish saved edition state from transport and acceptance counts when a receipt is null",
      ],
    ],
  },
  {
    issue: 389,
    finding: "G09e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/tags.js",
        "Notify matching hooks only after successful direct Admin creation of a public tag",
      ],
      [
        "ghost/core/server/services/webhooks/listen.js",
        "Register the added event for direct public tags without widening supported post events",
      ],
      [
        "ghost/core/server/services/webhooks/serialize.js",
        "Serialize the saved public tag with an empty previous record and canonical URL for each matching receiver",
      ],
      [
        "ghost/test/e2e-webhooks/tags.test.js",
        "Verify exact signed tag delivery and the absence of additional requests after a failed creation, rename or removal",
      ],
    ],
  },
  {
    issue: 390,
    finding: "G17e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/recommendations-public.js",
        "Accept a public click for a known recommendation without redirecting the reader",
      ],
      [
        "ghost/core/server/services/recommendations/service/recommendation-controller.ts",
        "Attribute a click only to the optional verified member in the request context",
      ],
      [
        "ghost/core/server/services/recommendations/service/recommendation-service.ts",
        "Check the recommendation and store one event with a nullable member reference",
      ],
      [
        "ghost/test/e2e-api/members/recommendations.test.js",
        "Count anonymous and member clicks independently while leaving subscriptions untouched",
      ],
    ],
  },
  {
    issue: 386,
    finding: "G02e",
    group: "ghost",
    tests: ["report-location.test.ts"],
    operations: [
      [
        "ghost/core/server/services/members/members-ssr.js",
        "Complete two existing member sessions after location lookup refusal on isolated loopback",
      ],
      [
        "ghost/core/server/services/members/members-api/members-api.js",
        "Compare a refused lookup with two successful empty local responses and reread the reporter on disk",
      ],
      [
        "ghost/core/server/api/endpoints/comment-reports.js",
        "Check the Owner report and separate member projection while refusing the reporter, answer author and guest",
      ],
      [
        "ghost/test/e2e-api/admin/comments.test.js",
        "Keep reporter identity separate from the reported author and exclude moderation details from the public discussion",
      ],
    ],
  },
  {
    issue: 391,
    finding: "G17c",
    group: "ghost",
    tests: ["announcement-settings.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/default-settings/default-settings.json",
        "Add announcement defaults after existing locale and staff settings without replacing saved publication metadata",
      ],
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Read the announcement group and replace only supplied fields behind an active Owner or Administrator check",
      ],
      [
        "ghost/core/server/api/endpoints/utils/validators/input/settings.js",
        "Validate the serialized audience, background and announcement body before writing Admin settings",
      ],
      [
        "ghost/test/e2e-api/admin/settings.test.js",
        "Check announcement readback, demotion and public settings exclusion through reset",
      ],
    ],
  },
  {
    issue: 392,
    finding: "G06f",
    group: "ghost",
    tests: ["comment-access-hidden-parent.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Check hidden parent text and related post fields on direct, nested, child and reply-list reads after revocation",
      ],
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Keep a published reply and its counts while revoking the hidden root author’s complimentary grant",
      ],
      [
        "ghost/test/e2e-api/members-comments/post-access.test.js",
        "Verify loss of paid article access and refusal of a further reply independently of the peer, guest and Owner",
      ],
    ],
  },
  {
    issue: 393,
    finding: "G16d",
    group: "ghost",
    tests: ["tier-trial-create.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/tiers.js",
        "Check tier creation permission before validating an explicit null trial on an unconnected publication",
      ],
      [
        "ghost/core/server/services/tiers/tier.js",
        "Distinguish omitted and explicit null trials from numeric zero and seven on tier creation",
      ],
      [
        "ghost/test/e2e-api/admin/tiers.test.js",
        "Verify the exact trial type and benefits on independent Owner reads and preserve the directory after refusal",
      ],
    ],
  },
  {
    issue: 395,
    finding: "G15c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/editor/settings/post-history-section.tsx",
        "Offer saved draft history from Post settings and return focus after Escape",
      ],
      [
        "clients/admin/src/editor/settings/post-history.ts",
        "Read private revisions with the original active writer and order eligible drafts newest first",
      ],
      [
        "clients/admin/src/editor/settings/revision-preview.tsx",
        "Display the chosen title and an inert text preview without mounting an editable document",
      ],
      [
        "clients/admin/src/editor/editor-settings-post-history.acceptance.test.tsx",
        "Select an older version with Enter, dismiss the preview and check the current editor after reload",
      ],
    ],
  },
  {
    issue: 396,
    finding: "G16c",
    group: "clients/admin",
    tests: [],
    operations: [
      [
        "clients/admin/src/members/detail/member-actions-menu.tsx",
        "Open Sign out of all devices from the matching authorized member detail",
      ],
      [
        "clients/admin/src/members/detail/member-logout-modal.tsx",
        "Focus Cancel, guard the selected member and issue one confirmed session deletion",
      ],
    ],
  },
  {
    issue: 396,
    finding: "G16c",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/members.js",
        "Check the single bodyless session DELETE from the dialog independently of an unused member link",
      ],
      [
        "ghost/test/e2e-api/admin/members.test.js",
        "Verify selected and unrelated reader access after Cancel, a held refusal and confirmed sign-out",
      ],
    ],
  },
  {
    issue: 397,
    finding: "G05e",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/shared/settings-cache/public.js",
        "Select only a supported language for guest Source rendering without exposing arbitrary Admin values",
      ],
      [
        "ghost/core/frontend/services/theme-engine/middleware/update-global-template-options.js",
        "Set the built-in document language for guest visits without changing uploaded Source layouts",
      ],
      [
        "ghost/core/frontend/helpers/comments.js",
        "Supply guest discussion language through a revision-bound Source document",
      ],
    ],
  },
  {
    issue: 397,
    finding: "G05e",
    group: "packages/i18n",
    tests: [],
    operations: [
      [
        "packages/i18n/locales/de/comments.json",
        "Use the catalog sign-in name for German guest comments while preserving the existing Portal action",
      ],
    ],
  },
  {
    issue: 398,
    finding: "G15b",
    group: "ghost",
    tests: ["staff-recommendation-notifications.test.ts"],
    operations: [
      [
        "ghost/core/server/data/schema/schema.ts",
        "Check Boolean Recommendations defaults independently for three staff accounts",
      ],
      [
        "ghost/core/server/models/user.js",
        "Check the selected account preference beside an already disabled Comments field across a fresh login",
      ],
      [
        "ghost/core/server/api/endpoints/users.js",
        "Compare Recommendations-only edits, invalidation and guest and Author refusals against independent reads",
      ],
    ],
  },
  {
    issue: 399,
    finding: "G12i",
    group: "ghost",
    tests: ["admin-search-pages.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/search-index.js",
        "Compare a draft and a published page across Owner, Author, promotion and a returning Owner",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/search-index.js",
        "Check exact page row membership, eight projected fields and exclusion of the separate post",
      ],
      [
        "ghost/test/e2e-api/admin/search-index.test.js",
        "Separate ordinary page reads and guest refusal from a missing staff page index",
      ],
    ],
  },
  {
    issue: 394,
    finding: "G15a",
    group: "clients/admin",
    tests: ["admin-site-role.test.ts"],
    operations: [
      [
        "clients/admin/src/layout/app-sidebar/nav-main.tsx",
        "Compare the internal Site link and separate external action for an Owner and an Administrator at two widths",
      ],
      [
        "clients/admin/src/layout/app-sidebar/user-menu.tsx",
        "Check where a Contributor finds the external site action without opening it",
      ],
      [
        "clients/admin/src/view-site/view-site.acceptance.test.tsx",
        "Compare direct Contributor Site navigation with the public headline, frame, Back and keyboard focus",
      ],
    ],
  },
  {
    issue: 400,
    finding: "G15g",
    group: "clients/admin",
    tests: ["shortcut-validation-focus.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/editor-settings-authors.acceptance.test.tsx",
        "Remove the only draft author, invoke Preview and verify the visible error before opening Keyboard shortcuts",
      ],
      [
        "clients/admin/src/editor/settings/post-settings-sidebar.tsx",
        "Check whether a pending author error is revealed from the shortcuts pane after Preview",
      ],
      [
        "clients/admin/src/editor/settings/focus-settings-field.ts",
        "Compare author focus separately from draft writes, recovery and private reads",
      ],
    ],
  },
  {
    issue: 401,
    finding: "G09e",
    group: "ghost",
    tests: ["tag-edited-webhook.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/tags.js",
        "Queue an edit callback only after the direct tag write returns a committed row",
      ],
      [
        "ghost/core/server/models/tag.js",
        "Suppress edit delivery if either saved version is internal or the public fields did not change",
      ],
      [
        "ghost/core/server/services/webhooks/listen.js",
        "Allow tag.edited registration independently of tag.added and keep the existing target checks",
      ],
      [
        "ghost/core/server/services/webhooks/serialize.js",
        "Pair the committed Admin tag with only its changed prior fields and previous timestamp",
      ],
      [
        "ghost/test/e2e-webhooks/tags.test.js",
        "Check separate signed creation and edit receipts for a stable slug and silence after refusal and removal",
      ],
    ],
  },
  {
    issue: 402,
    finding: "G17b",
    group: "ghost",
    tests: ["app-installations-slash.test.ts"],
    operations: [
      [
        "ghost/core/server/web/api/endpoints/admin/routes.js",
        "Exercise only the disabled installation list with and without a trailing slash and query",
      ],
      [
        "ghost/core/server/web/api/endpoints/admin/middleware.js",
        "Verify Owner and Editor identity separately from guest and signed-out denials before canonicalization",
      ],
      [
        "ghost/core/server/web/shared/middleware/pretty-urls.js",
        "Compare exact relative redirects, cache policy, media and body without following an installation redirect",
      ],
    ],
  },
  {
    issue: 404,
    finding: "G16d",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/serializers/input/tiers.js",
        "Normalize an explicit null trial for creation without supplying an omitted edit field",
      ],
      [
        "ghost/core/server/services/tiers/tier.js",
        "Check numeric values, null, absence and nonnumeric refusals in the shared tier input",
      ],
      [
        "ghost/test/e2e-api/admin/tiers.test.js",
        "Require matching null trial creation and reread with independent directory and permission controls",
      ],
    ],
  },
  {
    issue: 403,
    finding: "G13a",
    group: "ghost",
    tests: ["setup-accent.test.ts"],
    operations: [
      [
        "ghost/core/server/auth/setup.ts",
        "Compare the initial accent setting with omission and a second rejected setup",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/site.ts",
        "Read the public accent independently from the Owner settings through restart",
      ],
      [
        "ghost/test/e2e-api/admin/setup.test.ts",
        "Check the original Owner, title, description and local welcome at each setup step",
      ],
    ],
  },
  {
    issue: 405,
    finding: "G17c",
    group: "ghost",
    tests: ["announcement-audiences.test.ts"],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Alternate guest, free and complimentary sessions on direct announcement reads",
      ],
      [
        "ghost/core/server/api/endpoints/announcements.js",
        "Compare visitors, free members and paid members with absent content and an empty audience",
      ],
      [
        "ghost/test/e2e-api/members/announcement.test.js",
        "Recheck the unchanged paid audience after revocation and distinguish a hidden notice from an absent route",
      ],
    ],
  },
  {
    issue: 406,
    finding: "G03c",
    group: "ghost",
    tests: ["markdown-draft.test.ts"],
    operations: [
      [
        "ghost/test/e2e-api/admin/posts.test.ts",
        "Reopen each private Markdown edit, check HTML and use the saved revision for recovery after refusal",
      ],
    ],
  },
  {
    issue: 406,
    finding: "G03c",
    group: "koenig/kg-default-nodes",
    tests: [],
    operations: [
      [
        "koenig/kg-default-nodes/src/nodes/markdown/MarkdownNode.ts",
        "Compare a version one Markdown block before and after moving it across a divider",
      ],
      [
        "koenig/kg-default-nodes/src/nodes/markdown/markdown-renderer.ts",
        "Check the heading and emphasized paragraph as ordered siblings after insertion, movement and removal",
      ],
    ],
  },
  {
    issue: 407,
    finding: "G06f",
    group: "ghost",
    tests: ["comment-access-disabled.test.ts"],
    operations: [
      [
        "ghost/core/server/services/comments/comments-service.js",
        "Compare disabled reads and replies for a revoked author and a paid peer before restoring the site policy",
      ],
      [
        "ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js",
        "Verify the exact staff excerpt after restoration without exposing it through member comment relations",
      ],
      [
        "ghost/test/e2e-api/members-comments/post-access.test.js",
        "Separate article access from the published thread and the disabled policy for four viewers",
      ],
    ],
  },
  {
    issue: 408,
    finding: "G05h",
    group: "clients/admin",
    tests: ["navigation-post-limit.test.ts"],
    operations: [
      [
        "clients/admin/src/settings/hooks/site/use-navigation-link-suggestions.ts",
        "Compare a title and an uppercase slug on both sides of the first hundred published posts",
      ],
      [
        "clients/admin/src/settings/site/navigation/url-suggestion-input.tsx",
        "Check the displayed destination, keyboard selection and separately typed path in the primary menu",
      ],
      [
        "clients/admin/src/settings/site/navigation.acceptance.test.tsx",
        "Check saved navigation and guest visits while excluding a draft matching both queries",
      ],
    ],
  },
  {
    issue: 409,
    finding: "G17e",
    group: "ghost",
    tests: ["recommendation-click-path.test.ts"],
    operations: [
      [
        "ghost/core/server/web/members/app.js",
        "Check the exact clicked path for the same canonical and percent-encoded recommendation ID",
      ],
      [
        "ghost/core/server/api/endpoints/recommendations-public.js",
        "Compare the response and cache directives for both ID spellings with redirects disabled",
      ],
      [
        "ghost/core/server/services/recommendations/service/recommendation-service.ts",
        "Count anonymous and verified clicks after each request while excluding the peer and subscriptions",
      ],
    ],
  },
  {
    issue: 410,
    finding: "G15b",
    group: "ghost",
    tests: [],
    operations: [
      [
        "ghost/core/server/data/schema/schema.ts",
        "Default Recommendations to enabled on both existing staff rows and new invitations",
      ],
      [
        "ghost/core/server/data/schema/validator.ts",
        "Validate Recommendations alongside Comments before saving any private or public change",
      ],
      [
        "ghost/core/server/models/user.js",
        "Check the active actor and both roles when persisting an authorized Recommendations edit",
      ],
      [
        "ghost/core/server/api/endpoints/users.js",
        "Return the saved Recommendations value without invalidating public profiles for a private edit",
      ],
      [
        "ghost/test/e2e-api/admin/users.test.js",
        "Verify refused combined writes and both users’ saved preferences after fresh sign-in",
      ],
    ],
  },
  {
    issue: 411,
    finding: "G05e",
    group: "clients/comments-ui",
    tests: ["discussion-invitation-locale.test.ts"],
    operations: [
      [
        "clients/comments-ui/src/components/content/cta-box.tsx",
        "Invite a signed-out reader by publication name on an empty German all-member discussion",
      ],
      [
        "clients/comments-ui/test/e2e/cta.test.ts",
        "Compare accessible actions and local Portal destinations across language changes on a warm article",
      ],
    ],
  },
  {
    issue: 411,
    finding: "G05e",
    group: "packages/i18n",
    tests: [],
    operations: [
      [
        "packages/i18n/locales/de/comments.json",
        "Use the German heading, membership invitation, signup action and existing-member question for an empty guest thread",
      ],
    ],
  },
  {
    issue: 412,
    finding: "G15c",
    group: "clients/admin",
    tests: ["draft-history-emphasis.test.ts"],
    operations: [
      [
        "clients/admin/src/editor/settings/revision-preview.tsx",
        "Show saved bold and italic runs as inert text within supported read-only paragraphs",
      ],
      [
        "clients/admin/src/editor/settings/post-history.ts",
        "Verify selection of the older formatted draft while keeping the latest draft and both stored versions unchanged",
      ],
      [
        "clients/admin/src/editor/editor-settings-post-history.acceptance.test.tsx",
        "Check computed emphasis boundaries, Escape focus, reload, guest denials and zero preview writes",
      ],
    ],
  },
  {
    issue: 414,
    finding: "G11a",
    group: "ghost",
    tests: ["route-export-filename.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/utils/csv-export-filename.js",
        "Compare the saved site title and UTC day in routing ZIP names across three scripts and restoration",
      ],
      [
        "ghost/core/server/api/endpoints/exports.js",
        "Check routing attachment headers and prevent title or archive disclosure on Editor and guest refusals",
      ],
      [
        "ghost/test/e2e-api/admin/exports-download.test.js",
        "Check the exact two routing entries against independent attachment reads after each title change",
      ],
    ],
  },
];

// A later finding can have separate tickets for different reader flows.
export function laterAssignments(register, proposals) {
  const pairs = new Set();
  for (const [, id, issue] of register.matchAll(
    /^\*\*(G\d{2}[a-z]) · \[#(\d+)\]\(https:\/\/github\.com\/lukonik\/ghostflare\/issues\/\2\)/gm,
  )) {
    const pair = id + " #" + issue;
    assert.ok(!proposals.has(id) && !pairs.has(pair), pair);
    pairs.add(pair);
  }
  return pairs;
}

// Return only the original records for the historical audit. Any extra
// reference, even in a group with a known assignment, must still fail.
export function checkRemediation(modules, files, baselineTests, proposals, laterFindings) {
  const original = structuredClone(modules);
  const remaining = new Set(files);
  const expected = new Set();
  for (const { issue, finding, group, tests, operations } of assignments) {
    if (!proposals.has(finding)) {
      const pair = finding + " #" + issue;
      assert.ok(laterFindings.has(pair), "Missing assignment " + pair);
      expected.add(pair);
    }
    const { work } = original.find(({ id }) => id === group);
    assert.equal(work.issues.filter((n) => n === issue).length, 1, "assignment #" + issue);
    work.issues = work.issues.filter((n) => n !== issue);
    for (const [path, operation] of operations) {
      const index = work.operations.findIndex(
        (op) => op.path === path && op.operation === operation,
      );
      assert.ok(index >= 0, operation);
      const [op] = work.operations.splice(index, 1);
      assert.deepEqual(op.issues, [issue], operation);
      assert.ok(op.gaps.includes(finding.slice(0, 3)), operation);
    }
    for (const file of tests) {
      assert.ok(!baselineTests.has(file) && remaining.delete(file), file);
    }
  }
  assert.deepEqual(laterFindings, expected, "later assignments");
  assert.deepEqual([...remaining].sort(), [...baselineTests].sort(), "published comparison files");
  return original;
}
