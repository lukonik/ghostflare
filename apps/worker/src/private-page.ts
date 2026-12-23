import { escapeHtml } from "./posts/card-html";
import styles from "./private-page.css?raw";
import script from "./private-page-client.js?raw";

function accessForm(incorrectCode: boolean) {
  return `<form class="access-form" method="post" novalidate>
    <div class="private-fields">
      <div class="code-field">
        <input name="password" type="password" placeholder="Access code" aria-label="Access code" autofocus data-1p-ignore${incorrectCode ? ' aria-invalid="true" aria-describedby="code-error"' : ""}>
        ${incorrectCode ? '<p id="code-error" role="alert">Incorrect access code.</p>' : ""}
      </div>
      <button type="submit">Enter &rarr;</button>
    </div>
  </form>`;
}

const signupForm = `<form id="subscribe" class="subscribe-form" novalidate data-state="idle">
  <div class="private-fields">
    <input type="email" placeholder="Your email address" aria-label="Your email address" autocomplete="email" required>
    <button type="submit" aria-label="Subscribe">
      <span class="subscribe-label">Subscribe</span>
      <span class="subscribe-loading" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="subscribe-success" aria-hidden="true">✓</span>
    </button>
  </div>
  <p class="subscribe-feedback" aria-live="polite"></p>
</form>`;

function accessDialog(form: string, incorrectCode: boolean) {
  return `<dialog id="access" aria-labelledby="access-title"${incorrectCode ? " data-auto-open" : ""}>
    <div class="access-panel">
      <button class="close-dialog" type="button" aria-label="Close"></button>
      <h2 id="access-title">Enter access code</h2>
      ${form}
    </div>
  </dialog>`;
}

export function privatePage(
  site: { title: string; description: string },
  showSignup: boolean,
  incorrectCode: boolean,
) {
  const title = escapeHtml(site.title);
  const description = escapeHtml(site.description);
  const code = accessForm(incorrectCode);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="generator" content="Ghost 6.85">
  ${description ? `<meta name="description" content="${description}">` : ""}
  <title>${title}</title>
  <style>${styles}</style>
  ${showSignup ? "<noscript><style>#access { display: block; position: static; width: 100%; box-shadow: none; } .access-panel { padding: 0; } .close-dialog, .subscribe-form, nav { display: none; }</style></noscript>" : ""}
</head>
<body>
  <main>
    <h1>${title}</h1>
    ${description ? `<p class="description">${description}</p>` : ""}
    ${showSignup ? signupForm + accessDialog(code, incorrectCode) : code}
  </main>
  <nav aria-label="Publication links">
    <a class="powered" href="https://ghost.org" target="_blank" rel="noopener noreferrer"><span aria-hidden="true"></span>Powered by Ghost</a>
    <span class="separator" aria-hidden="true">|</span>
    ${showSignup ? '<a class="access-trigger" href="#access">Enter access code</a><span class="access-trigger separator" aria-hidden="true">|</span>' : ""}
    <a href="/ghost/">Site owner login</a>
  </nav>
  ${showSignup ? `<script>${script}</script>` : ""}
</body>
</html>`;
}
