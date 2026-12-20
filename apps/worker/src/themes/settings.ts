// Source 1.7.7. The order also determines the order of controls in Admin.
type Definition = {
  type: "select" | "boolean" | "color" | "text";
  default?: string | boolean;
  options?: readonly string[];
  group?: "homepage" | "post";
  description?: string;
  visibility?: string;
};

const descriptionFallback = "Defaults to site description when empty";
const landingOrSearch = "header_style:[Landing, Search]";
const fonts = ["Modern sans-serif", "Elegant serif"];

export const sourceDefinitions = {
  navigation_layout: {
    type: "select",
    options: ["Logo in the middle", "Logo on the left", "Stacked"],
    default: "Logo in the middle",
  },
  site_background_color: { type: "color", default: "#ffffff" },
  header_and_footer_color: {
    type: "select",
    options: ["Background color", "Accent color"],
    default: "Background color",
  },
  title_font: { type: "select", options: [...fonts, "Consistent mono"], default: fonts[0] },
  body_font: { type: "select", options: fonts, default: fonts[0] },
  signup_heading: {
    type: "text",
    description: "Used in your footer across your theme, defaults to site title when empty",
  },
  signup_subheading: { type: "text", description: descriptionFallback },
  header_style: {
    type: "select",
    options: ["Landing", "Highlight", "Magazine", "Search", "Off"],
    description:
      "Landing is recommended for all sites, Highlight & Magazine for those with more content",
    default: "Landing",
    group: "homepage",
  },
  header_text: {
    type: "text",
    group: "homepage",
    description: descriptionFallback,
    visibility: landingOrSearch,
  },
  background_image: {
    type: "boolean",
    default: true,
    description: "Use the publication cover set on the Brand tab as your background",
    group: "homepage",
    visibility: landingOrSearch,
  },
  show_featured_posts: {
    type: "boolean",
    default: false,
    group: "homepage",
    visibility: "header_style:[Highlight, Magazine]",
  },
  post_feed_style: {
    type: "select",
    options: ["List", "Grid"],
    default: "List",
    group: "homepage",
  },
  show_images_in_feed: {
    type: "boolean",
    default: true,
    group: "homepage",
    visibility: "post_feed_style:List",
  },
  show_author: { type: "boolean", default: true, group: "homepage" },
  show_publish_date: { type: "boolean", default: true, group: "homepage" },
  show_publication_info_sidebar: { type: "boolean", default: false, group: "homepage" },
  show_post_metadata: { type: "boolean", default: true, group: "post" },
  enable_drop_caps_on_posts: { type: "boolean", default: false, group: "post" },
  show_related_articles: { type: "boolean", default: true, group: "post" },
} satisfies Record<string, Definition>;

export type SourceKey = keyof typeof sourceDefinitions;
export type SourceSettings = {
  [K in SourceKey]: (typeof sourceDefinitions)[K]["type"] extends "boolean"
    ? boolean | ((typeof sourceDefinitions)[K] extends { visibility: string } ? null : never)
    : (typeof sourceDefinitions)[K]["type"] extends "text"
      ? string | number | null
      : string;
};

export type CustomThemeSetting = Definition & {
  id: string;
  key: SourceKey;
  value: SourceSettings[SourceKey];
};

export const sourceKeys = Object.keys(sourceDefinitions) as SourceKey[];
export const sourceDefaults = Object.fromEntries(
  sourceKeys.map((key) => {
    const definition = sourceDefinitions[key];
    return [key, definition.type === "text" ? null : definition.default];
  }),
) as SourceSettings;

// Only these three visibility rules are present in bundled Source.
export function isVisible(key: SourceKey, values: Partial<SourceSettings>) {
  const definition = sourceDefinitions[key];
  if (!("visibility" in definition)) return true;
  switch (definition.visibility) {
    case landingOrSearch:
      return values.header_style === "Landing" || values.header_style === "Search";
    case "header_style:[Highlight, Magazine]":
      return values.header_style === "Highlight" || values.header_style === "Magazine";
    case "post_feed_style:List":
      return values.post_feed_style === "List";
    default:
      return false;
  }
}
