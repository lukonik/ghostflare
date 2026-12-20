import { archive } from "./theme-helpers";
import { worker } from "./member-helpers";

export const relatedTheme = "crossing-journal";

export function relatedArchive() {
  const shell = (title: string, head: string, body: string, foot = "") => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; color: #172f3a; background: #f7f6f0; font: 1rem/1.55 Georgia, serif; }
    header, main { max-width: 72rem; margin: auto; padding: 1.25rem; }
    .journal-name { border-bottom: 1px solid #c4d1cf; font-size: 1.35rem; }
    a { color: #155567; }
    h1, h2, h3, p { margin: 0 0 .5rem; }
    .related { margin-top: 2rem; }
    .related-grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr)); }
    .related-card { padding: 1rem; background: #fff; border-top: 3px solid #43837f; }
    .byline { margin: .75rem 0 0; font: .8rem system-ui, sans-serif; }
  </style>
  ${head}
</head>
<body>
  <header class="journal-name"><a href="/">${title}</a></header>
  <main>${body}</main>
  ${foot}
</body>
</html>`;
  const section = (heading: string, excerpt: string, rows: string) => `
    <h1>${heading}</h1>
    <p>${excerpt}</p>
    <section class="related" aria-labelledby="related-title">
      <h2 id="related-title">Related crossings</h2>
      <div class="related-grid">${rows}</div>
    </section>`;
  const card = (
    slug: string,
    access: string,
    url: string,
    title: string,
    excerpt: string,
    author: string,
    html: string,
  ) => `
    <article class="related-card" data-slug="${slug}" data-access="${access}">
      <h3><a href="${url}">${title}</a></h3>
      <p class="summary">${excerpt}</p>
      <p class="byline">${author}</p>
      <span class="escaped-html" hidden>${html}</span>
    </article>`;
  const files: Record<string, string> = worker
    ? {
        "layouts/default.liquid": shell("{{ site.title }}", "", "{% block %}{% endblock %}"),
        "index.liquid": "{% layout 'default' %}<h1>Crossing reports</h1>",
        "post.liquid":
          "{% layout 'default' %}" +
          section(
            "{{ post.title }}",
            "{{ post.excerpt }}",
            "{% get posts, exclude: post.id, tag: post.primary_tag.slug, limit: 4 %}" +
              "{% for item in posts %}{% render 'card', post: item %}{% endfor %}",
          ),
        "partials/card.liquid": card(
          "{{ post.slug }}",
          "{{ post.access }}",
          "{{ post.url }}",
          "{{ post.title }}",
          "{{ post.excerpt }}",
          "{{ post.author }}",
          "{{ post.html }}",
        ),
      }
    : {
        "default.hbs": shell("{{@site.title}}", "{{ghost_head}}", "{{{body}}}", "{{ghost_foot}}"),
        "index.hbs": "{{!< default}}<h1>Crossing reports</h1>",
        "post.hbs":
          "{{!< default}}" +
          section(
            "{{#post}}{{title}}{{/post}}",
            "{{#post}}{{excerpt}}{{/post}}",
            '{{#get "posts" include="authors" formats="html" filter="id:-{{post.id}}+tag:{{post.primary_tag.slug}}" limit="4" as |related|}}' +
              '{{#foreach related}}{{> "card"}}{{/foreach}}{{/get}}',
          ),
        "partials/card.hbs": card(
          "{{slug}}",
          "{{#if access}}true{{else}}false{{/if}}",
          "{{url}}",
          "{{title}}",
          "{{excerpt}}",
          '{{authors autolink="false"}}',
          "{{html}}",
        ),
      };
  return archive(relatedTheme, relatedTheme, true, files);
}
