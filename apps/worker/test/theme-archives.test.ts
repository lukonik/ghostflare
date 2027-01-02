import { expect, test } from "vitest";
import { compileUpload } from "../src/themes/bundle";

const loop = "{% for item in posts %}{% render 'card', post: item %}{% endfor %}";
const templates = {
  index: loop,
  post: "{{ post.title }}",
  partials: { card: "{{ post.title }}" },
};

test("the configured archive size bounds every repeated partial", () => {
  // Eight copies fit the 1 MiB markup budget. Nine exceed it.
  const files = { ...templates, partials: { card: "x".repeat(120 * 1024) } };
  expect(() => compileUpload(files, { config: { posts_per_page: 8 } })).not.toThrow();
  expect(() => compileUpload(files, { config: { posts_per_page: 9 } })).toThrow(
    "Template expansion too large",
  );
  expect(() => compileUpload(files, { config: { posts_per_page: "9" } })).toThrow(
    "Template expansion too large",
  );
  expect(() => compileUpload({ ...files, index: "{% get posts, limit: 12 %}" + loop }, {})).toThrow(
    "Template expansion too large",
  );
});

test("an index loop cannot change its budget later or expose new fields", () => {
  for (const index of [
    loop + "{% get posts, limit: 12 %}",
    "{% for item in posts %}" + loop + "{% endfor %}",
    "{{ pagination.internal }}",
    "{{ pagination.total | raw }}",
  ]) {
    expect(() => compileUpload({ ...templates, index }, {})).toThrow("Unsupported Liquid");
  }
  expect(() => compileUpload({ ...templates, post: loop }, {})).toThrow("Unsupported Liquid tag");
});

test("the second literal tag page retains the archive size and loop budget", () => {
  const index = "{% get posts, tag: 'south', limit: 2, page: 2 %}" + loop;
  const files = { ...templates, index, partials: { card: "x".repeat(120 * 1024) } };
  const theme = compileUpload(files, { config: { posts_per_page: 9 } });
  expect(theme.archiveLimit).toBe(9);
  expect(theme.index.query).toMatchObject({ tag: "south", limit: 2, page: 2 });
  expect(() =>
    compileUpload({ ...files, index: index.replace("limit: 2", "limit: 9") }, {}),
  ).toThrow("Template expansion too large");
});

test("only a literal index tag query can request the measured second page", () => {
  const query = "tag: 'south', limit: 2, page: 2";
  for (const args of [
    "limit: 2, page: 2",
    "tag: post.primary_tag.slug, limit: 2, page: 2",
    "tag: 'south', page: 2",
    "tag: 'south', limit: 13, page: 2",
    query + ", page: 2",
    query + ", status: 'draft'",
    ...["0", "-1", "02", "2.0", "3", "'2'", "pagination.page", "9007199254740993"].map(
      (value) => "tag: 'south', limit: 2, page: " + value,
    ),
  ]) {
    const index = `{% get posts, ${args} %}` + loop;
    expect(() => compileUpload({ ...templates, index }, {}), args).toThrow("Invalid posts query");
  }
  const post = `{% get posts, ${query} %}` + loop;
  expect(() => compileUpload({ ...templates, post }, {})).toThrow("Invalid posts query");
});

test("a layout receives archive metadata and the partial escapes each title", () => {
  const { index } = compileUpload(
    {
      ...templates,
      index: "{% layout 'site' %}" + loop,
      layouts: { site: "{{ pagination.page }}/{{ pagination.pages }} {% block %}{% endblock %}" },
    },
    {},
  );
  const html = index.render({
    site: { title: "Harbor" },
    pagination: { page: 2, pages: 2, limit: 5, total: 6, prev: 1, next: null },
    posts: [
      {
        title: "<Port>",
        slug: "port",
        url: "/port/",
        author: "",
        html: "",
        excerpt: "",
        access: true,
      },
    ],
  });
  expect(html).toBe("2/2 &lt;Port&gt;");
});
