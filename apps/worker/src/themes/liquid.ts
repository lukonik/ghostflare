import { Liquid, Parser, Tokenizer, TypeGuards } from "liquidjs";

export interface Templates {
  index: string;
  post: string;
  page?: string;
  layouts?: Record<string, string>;
  partials?: Record<string, string>;
}

interface ThemePost {
  title: string;
  slug: string;
  url: string;
  html: string;
  excerpt: string;
  author: string;
  access: boolean;
}

export interface ThemeContext {
  site: { title: string };
  post?: ThemePost;
  posts: ThemePost[];
  pagination?: {
    page: number;
    limit: number;
    pages: number;
    total: number;
    prev: number | null;
    next: number | null;
  };
}

export interface PostQuery {
  excludeCurrent: boolean;
  tag?: string;
  page?: 2;
  limit: number;
}

// A declaration in a view, resolved once against the current reader before
// Liquid runs. Never interpolate a title, URL or template string into a filter.
function postQuery(args: string, index: boolean): PostQuery {
  const match =
    /^posts(?:,\s*(exclude:\s*post\.id))?(?:,\s*tag:\s*(post\.primary_tag\.slug|'[\p{L}\p{N}_-]+'))?,\s*limit:\s*([1-9]|1[0-2])(?:,\s*page:\s*(2))?$/u.exec(
      args,
    );
  if (!match || (index && (match[1] || match[2] === "post.primary_tag.slug"))) {
    throw new Error("Invalid posts query");
  }
  const [, exclude, tag, limit, page] = match;
  // Only an independent, literal tag listing can page inside the archive.
  if (page && (!index || !tag)) throw new Error("Invalid posts query");
  return {
    excludeCurrent: !!exclude,
    tag: tag?.replaceAll("'", ""),
    limit: Number(limit),
    page: page ? 2 : undefined,
  };
}

const output =
  /^(?:site\.title|pagination\.(?:page|limit|pages|total|prev|next)|(?:post|item)\.(?:title|slug|url|html|excerpt|author|access))(?:\s*\|\s*(?:upcase|downcase|capitalize|strip)){0,3}$/;
const layout = /^(['"])([a-z][a-z0-9_-]{0,63})\1$/;
const partial = /^(['"])([a-z][a-z0-9_-]{0,63})\1(?:,\s*(?:post:\s*(item|post)|site:\s*site))?$/;

// Liquid's in-memory filesystem has one namespace. Layouts can only wrap
// views, and partials are leaves. No path lookup can leave this R2 object.
export function compileTheme(
  { layouts = {}, partials = {}, ...views }: Templates,
  postsPerPage: number,
) {
  const files: Record<string, string> = Object.create(null);
  for (const group of [layouts, partials]) {
    for (const [name, text] of Object.entries(group)) {
      if (Object.hasOwn(files, name)) throw new Error("Duplicate template name");
      files[name] = text;
    }
  }
  const engine = new Liquid({
    templates: files,
    strictFilters: true,
    ownPropertyOnly: true,
    outputEscape: "escape",
    parseLimit: 128 * 1024,
    memoryLimit: 1024 * 1024,
    cache: true,
  });

  // The engine's memory limit covers dynamic values but not repeated
  // literal markup. Count the largest possible expansion before installation.
  type Cost = { tokens: number; length: number };
  const costs = new Map<string, Cost>();

  function compile(text: string, role: "index" | "post" | "page" | "layout" | "partial") {
    const view = role !== "layout" && role !== "partial";
    if (!text.trim() || text.length > 128 * 1024) throw new Error("Invalid template");
    let query: PostQuery | undefined;
    let loop = false;
    let hasLoop = false;
    let block = false;
    const cost = { tokens: 0, length: 0 };
    function charge({ tokens, length }: Cost) {
      const copies = loop ? (query?.limit ?? postsPerPage) : 1;
      cost.tokens += tokens * copies;
      cost.length += length * copies;
      if (cost.tokens > 4096 || cost.length > 1024 * 1024) {
        throw new Error("Template expansion too large");
      }
    }
    // Inspect Liquid's own tokens, including unused files and loop bodies.
    // Consume the query declaration here, keeping data access out of the VM.
    const tokens = new Tokenizer(text).readTopLevelTokens(engine.options);
    if (tokens.length > 513) throw new Error("Too many template tokens");
    const parts = tokens.filter((token) => {
      charge({ tokens: 1, length: token.size() });
      if (!TypeGuards.isTagToken(token)) {
        if (TypeGuards.isOutputToken(token) && !output.test(token.content)) {
          throw new Error("Unsupported Liquid output");
        }
        return true;
      }
      const { name, args } = token;
      if (name === "layout" && view && !text.slice(0, token.begin).trim()) {
        const file = layout.exec(args)?.[2];
        if (file && Object.hasOwn(layouts, file)) {
          charge(costs.get(file)!);
          return true;
        }
      }
      if (role === "layout" && !args) {
        if (name === "block" && !block) {
          block = true;
          return true;
        }
        if (name === "endblock") return true;
      }
      if (name === "render" && role !== "partial") {
        const match = partial.exec(args);
        if (match && Object.hasOwn(partials, match[2]) && (match[3] !== "item" || loop)) {
          charge(costs.get(match[2])!);
          return true;
        }
      }
      // A later declaration must never change the size of an already costed loop.
      if (view && name === "get" && !query && !hasLoop) {
        query = postQuery(args, role === "index");
        return false;
      }
      if ((query || role === "index") && name === "for" && args === "item in posts" && !loop) {
        loop = true;
        hasLoop = true;
        return true;
      }
      if (loop && name === "endfor" && !args) {
        loop = false;
        return true;
      }
      if (loop && name === "else" && !args) return true;
      throw new Error("Unsupported Liquid tag");
    });
    if (role === "layout" && !block) throw new Error("Layout needs a body");
    const compiled = new Parser(engine).parseTokens(parts);
    return {
      cost,
      query,
      hasLoop,
      render: (context: ThemeContext) => engine.renderSync(compiled, context) as string,
    };
  }

  for (const [name, text] of Object.entries(partials))
    costs.set(name, compile(text, "partial").cost);
  for (const [name, text] of Object.entries(layouts)) costs.set(name, compile(text, "layout").cost);
  const index = compile(views.index, "index");
  return {
    index,
    // Existing index themes declare their archive with an unfiltered get.
    // A literal tag requests a separate list, independent of the route.
    archiveLimit: index.query && !index.query.tag ? index.query.limit : postsPerPage,
    post: compile(views.post, "post"),
    page: views.page === undefined ? undefined : compile(views.page, "page"),
  };
}
