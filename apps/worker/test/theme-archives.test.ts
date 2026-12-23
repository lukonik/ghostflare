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
