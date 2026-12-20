import { expect, test } from "vitest";
import { commentHtml, commentSnippet } from "../src/comments/content";

test("comment markup is sanitized on the server before storage", () => {
  const html = commentHtml(
    '<p></p><blockquote style="display:none">Ferry &amp; pier</blockquote>' +
      '<p onmouseover="alert(1)"><img src=x><strong>Stop</strong><br>' +
      '<a href="java&#x09;script:alert(1)" onclick="alert(1)">here</a></p>' +
      "<script>alert(1)</script><p> </p>",
  );
  expect(html).toBe(
    '<blockquote>Ferry &amp; pier</blockquote><p>Stop<br /><a target="_blank" rel="ugc noopener noreferrer nofollow">here</a></p>',
  );
  expect(commentSnippet(html)).toBe("Ferry & pier Stop here");
  expect(commentSnippet("<p>Meet &lt;here&gt; &amp; bring &amp;lt;this&amp;gt;</p>")).toBe(
    "Meet <here> & bring &lt;this&gt;",
  );
});

test("empty comments stay empty and paragraph padding does not create extra replies", () => {
  expect(commentHtml("<p></p><p> </p><img src=x>")).toBe("");
  const blank = "<p></p>".repeat(1000);
  expect(commentHtml(blank + "<p>First</p>" + blank + "<p>Last</p>" + blank)).toBe(
    "<p>First</p><p></p><p>Last</p>",
  );
});
