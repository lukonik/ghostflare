import { expect, test } from "vitest";
import type { Author, Tag } from "@ghostflare/database";
import {
  installedSource,
  matchesSource,
  renderSource,
  type SourceOptions,
  type SourcePost,
} from "../src/source";
import layout from "../src/source/default.liquid?raw";
import listing from "../src/source/index.liquid?raw";
import article from "../src/source/post.liquid?raw";
import standalone from "../src/source/page.liquid?raw";
import signup from "../src/source/signup.liquid?raw";
import { sourceDefaults } from "../src/themes/settings";

const origin = "https://example.test";
const updatedAt = "2026-04-18T12:34:56.000Z";
const author: Author = {
  id: "1",
  slug: "avery",
  name: "Avery",
  profile_image: null,
  cover_image: null,
  website: null,
  bio: null,
  location: null,
  facebook: null,
  twitter: null,
  threads: null,
  bluesky: null,
  mastodon: null,
  tiktok: null,
  youtube: null,
  instagram: null,
  linkedin: null,
  meta_title: null,
  meta_description: null,
};
const tag: Tag = {
  id: "1",
  slug: "news",
  name: "News",
  visibility: "public",
  description: null,
  meta_title: null,
  meta_description: null,
  og_title: null,
  og_description: null,
  twitter_title: null,
  twitter_description: null,
  canonical_url: null,
  og_image: null,
  twitter_image: null,
  createdAt: updatedAt,
  updatedAt,
};

function makePosts(count: number): SourcePost[] {
  return Array.from({ length: count }, (_, index) => ({
    title: `Post ${index + 1}`,
    slug: `post-${index + 1}`,
    visibility: "public",
    html: `<p>Body ${index + 1}</p>`,
    tags: [tag],
    primaryTag: tag,
    authors: [author],
    publishedAt: updatedAt,
    updatedAt,
  }));
}

function renderBody(
  policy: "all" | "paid" | "invite" | "none",
  overrides: Partial<SourceOptions> = {},
) {
  const html = renderSource({
    view: "index",
    origin,
    key: "test",
    posts: makePosts(7),
    featured: [],
    custom: sourceDefaults,
    site: {
      title: "Harbor",
      description: "Daily notes",
      navigation: [],
      secondary_navigation: [],
      members_signup_access: policy,
      members_support_address: "noreply",
      portal_name: true,
      editor_default_email_recipients: "visibility",
      default_content_visibility: "public",
      default_content_visibility_tiers: "[]",
      comments_enabled: "all",
      web_analytics: false,
    },
    ...overrides,
  });
  const scriptStart = html.indexOf("<script>");
  return html.slice(html.indexOf("<body"), scriptStart >= 0 ? scriptStart : undefined);
}

test("Source omits member controls and signup sections only when subscription access is none", () => {
  for (const policy of ["all", "paid", "invite", "none"] as const) {
    const guest = renderBody(policy, { member: false });
    expect(guest).toContain(`data-signup-access="${policy}"`);
    const enabled = policy !== "none";
    expect(guest.includes("gh-navigation-members")).toBe(enabled);
    expect(guest.includes("gh-header is-classic")).toBe(enabled);
    expect(guest.includes("gh-footer-signup")).toBe(enabled);
    if (policy === "invite") {
      expect(guest).toContain(
        '<a class="gh-button" href="/members/portal/#/portal/signin">Sign in</a>',
      );
      expect(guest).not.toContain(
        '<a class="gh-button" href="/members/portal/#/portal/signup">Subscribe</a>',
      );
    } else if (enabled) {
      expect(guest).toContain('<a href="/members/portal/#/portal/signin">Sign in</a>');
      expect(guest).toContain(
        '<a class="gh-button" href="/members/portal/#/portal/signup">Subscribe</a>',
      );
    }

    const member = renderBody(policy, { member: true });
    expect(member.includes("gh-navigation-members")).toBe(enabled);
    expect(member.includes("gh-account")).toBe(enabled);
    expect(member.includes("gh-header is-classic")).toBe(false);
    expect(member.includes("gh-footer-signup")).toBe(false);
  }
});

test("Source mid-page CTA and sidebar subscribe button follow members_enabled", () => {
  const highlightCustom = { ...sourceDefaults, header_style: "Highlight" as const };
  expect(renderBody("all", { custom: highlightCustom }).includes('class="gh-cta"')).toBe(true);
  expect(renderBody("invite", { custom: highlightCustom }).includes('class="gh-cta"')).toBe(true);
  expect(renderBody("none", { custom: highlightCustom }).includes('class="gh-cta"')).toBe(false);

  const searchCustom = {
    ...sourceDefaults,
    header_style: "Search" as const,
    show_publication_info_sidebar: true,
  };
  const searchNone = renderBody("none", { custom: searchCustom });
  expect(searchNone.includes("gh-header is-classic")).toBe(true);
  expect(searchNone.includes("gh-about")).toBe(true);
  expect(searchNone.includes('href="#/portal/signup"')).toBe(false);
  expect(renderBody("paid", { custom: searchCustom }).includes('href="#/portal/signup"')).toBe(
    true,
  );
});

test("Source escapes the welcome name only on the member homepage", () => {
  const member = { member: true, welcomeName: 'Niala<b>&"' };
  expect(renderBody("all", member)).toContain('data-welcome-name="Niala&lt;b&gt;&amp;&#34;"');
  for (const changes of [{ member: false }, { page: 2 }, { preview: true }, { welcomeName: "" }]) {
    expect(renderBody("all", { ...member, ...changes })).not.toContain("data-welcome-name");
  }
  expect(renderBody("none", member)).not.toContain("Niala");
});

const beforeWelcome = layout.replace(
  '{% if welcomeName %} data-welcome-name="{{ welcomeName }}"{% endif %}',
  "",
);

test("installedSource upgrades only the complete 73a92cc layout set for named welcomes", async () => {
  const previous = {
    default: beforeWelcome,
    index: listing,
    post: article,
    page: standalone,
    signup,
  };
  expect(matchesSource(previous)).toBe(false);
  expect((await installedSource(previous))?.default).toBe(layout);
  expect(await installedSource({ ...previous, default: beforeWelcome + " " })).toBeNull();
});

const beforeSupport = article.replace(
  '          {% if commentsDisabled %}data-support="{{ commentsSupport }}"{% endif %}\n',
  "",
);

test("installedSource upgrades only the complete c226313 package for support links", async () => {
  const previous = {
    default: beforeWelcome,
    index: listing,
    post: beforeSupport,
    page: standalone,
    signup,
  };
  expect(matchesSource(previous)).toBe(false);
  expect((await installedSource(previous))?.post).toBe(article);
  expect(await installedSource({ ...previous, post: beforeSupport + " " })).toBeNull();
});

const beforeComposer = beforeSupport.replace(
  '          {% if composer %}data-name="{{ composer.name }}" data-expertise="{{ composer.expertise }}"{% endif %}\n',
  "",
);

test("installedSource upgrades the f5581ac discussion template only with its matching files", async () => {
  const previous = {
    default: beforeWelcome,
    index: listing,
    post: beforeComposer,
    page: standalone,
    signup,
  };
  expect(matchesSource(previous)).toBe(false);
  expect((await installedSource(previous))?.post).toBe(article);
  expect(await installedSource({ ...previous, post: beforeComposer + " " })).toBeNull();
});

test("Source escapes the current reader's details and omits them outside the composer", () => {
  const [post] = makePosts(1);
  const discussion = {
    postId: "post",
    member: "subscriber",
    name: 'Reader "Lee"',
    expertise: "<Coach>",
    paid: false,
    disabled: false,
  };
  const options = { view: "post" as const, post, member: true };
  const body = renderBody("all", { ...options, discussion });
  expect(body).toContain('data-name="Reader &#34;Lee&#34;" data-expertise="&lt;Coach&gt;"');
  for (const changes of [{ member: undefined }, { disabled: true }]) {
    const hidden = renderBody("all", { ...options, discussion: { ...discussion, ...changes } });
    expect(hidden).not.toContain("Coach");
    expect(hidden).not.toContain("Lee");
  }
});

test("Source resolves the support address only on the disabled notice", () => {
  const [post] = makePosts(1);
  const discussion = { postId: "post", member: "subscriber", paid: false, disabled: true };
  const options = {
    view: "post" as const,
    post,
    member: true,
    discussion,
    origin: "https://www.harbor.example:8080",
  };
  expect(renderBody("all", options)).toContain('data-support="noreply@harbor.example"');
  expect(
    renderBody("all", { ...options, discussion: { ...discussion, disabled: false } }),
  ).not.toContain("data-support=");
});

const previousArticle = beforeComposer.replace(
  "{% if preview and post.access and commentsMode != 'off' %} data-preview-comments{% endif %}",
  "",
);

test("installedSource upgrades the 87da172 Source templates as a set", async () => {
  const previous = {
    default: beforeWelcome,
    index: listing,
    post: previousArticle,
    page: standalone,
    signup,
  };
  expect(matchesSource(previous)).toBe(false);
  const upgraded = await installedSource(previous);
  expect(upgraded?.post).toBe(article);
  expect(await installedSource({ ...previous, post: previousArticle + " " })).toBeNull();
});

test("installedSource upgrades the previous 5e2ea80 Source template set and rejects modified uploads", async () => {
  const previousDefault = beforeWelcome
    .replace(' data-signup-access="{{ membersSignupAccess }}"', "")
    .replace(
      `        {% if membersEnabled %}
          <div class="gh-navigation-members">
            {% if member %}
              <a class="gh-button gh-account" href="/members/portal/#/portal/account">Account</a>
            {% elsif membersInviteOnly %}
              <a class="gh-button" href="/members/portal/#/portal/signin">Sign in</a>
            {% else %}
              <a href="/members/portal/#/portal/signin">Sign in</a>
              <a class="gh-button" href="/members/portal/#/portal/signup">Subscribe</a>
            {% endif %}
          </div>
        {% endif %}`,
      `        <div class="gh-navigation-members">
          {% if member %}
            <a class="gh-button gh-account" href="/members/portal/#/portal/account">Account</a>
          {% else %}
            <a href="/members/portal/#/portal/signin">Sign in</a>
            <a class="gh-button" href="/members/portal/#/portal/signup">Subscribe</a>
          {% endif %}
        </div>`,
    )
    .replace(
      `    {% if membersEnabled %}
      {% unless member %}
        <section class="gh-footer-signup">
          <h2 class="gh-footer-signup-header is-title">{{ custom.signup_heading | default: title }}</h2>
          <p class="gh-footer-signup-subhead is-body">{{ custom.signup_subheading | default: description }}</p>
          {% include 'signup' %}
        </section>
      {% endunless %}
    {% endif %}`,
      `    {% unless member %}
      <section class="gh-footer-signup">
        <h2 class="gh-footer-signup-header is-title">{{ custom.signup_heading | default: title }}</h2>
        <p class="gh-footer-signup-subhead is-body">{{ custom.signup_subheading | default: description }}</p>
        {% include 'signup' %}
      </section>
    {% endunless %}`,
    );
  const previousIndex = listing.replace(
    '{% if membersEnabled %}{% unless member %}<a class="gh-button" href="#/portal/signup">Subscribe</a>{% endunless %}{% endif %}',
    '{% unless member %}<a class="gh-button" href="#/portal/signup">Subscribe</a>{% endunless %}',
  );
  const previousFiles = {
    default: previousDefault,
    index: previousIndex,
    post: previousArticle,
    page: standalone,
    signup,
  };
  expect(matchesSource(previousFiles)).toBe(false);
  const upgraded = await installedSource(previousFiles);
  expect(upgraded).not.toBeNull();
  expect(matchesSource(upgraded!)).toBe(true);

  const rejected = await installedSource({
    ...previousFiles,
    default: previousDefault + "\n<!-- modified -->",
  });
  expect(rejected).toBeNull();
});
