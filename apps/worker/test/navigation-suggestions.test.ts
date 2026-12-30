import { expect, test } from "vitest";
import { pageSuggestions } from "../src/admin/navigation-settings";

const site = new URL("https://publication.test/");
const page = { title: "Harbour", status: "published", url: site.href + "harbour/" };

test("retain the full selection URL, display a relative page path and omit unpublished or unavailable destinations", () => {
  const pages = [
    { ...page, status: "draft" },
    { ...page, status: "scheduled" },
    { ...page, url: "" },
    { ...page, url: site.href + "404/" },
    { ...page, url: site.href + "/another.test/" },
    { ...page, url: "https://another.test/harbour/" },
    { ...page, url: "https://reader@publication.test/harbour/" },
    { ...page, url: "https://:sample@publication.test/harbour/" },
    { ...page, url: "https://publication.test:444/harbour/" },
    { ...page, url: "http://publication.test/harbour/" },
    { ...page, url: "javascript:alert(1)" },
    page,
  ];
  expect(pageSuggestions(pages, site)).toEqual([
    { title: page.title, url: page.url, description: "/harbour/" },
  ]);
});
