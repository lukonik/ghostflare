// Keep observable inputs fixed. Each publication issues its own session, post ID and API key.
export const fixture = {
  site: "Ferry journal",
  name: "Test Editor",
  email: "editor@example.test",
  title: "Harbor notes",
  slug: "harbor-notes",
  body: "The morning ferry leaves at seven.",
  html: "<p>The morning ferry leaves at seven.</p>",
} as const;
