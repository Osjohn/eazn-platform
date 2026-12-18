const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

test("sign-in keeps the desktop split and stacks graphics above credentials on mobile", () => {
  const css = readFileSync("frontend/assets/workspace-refresh.css", "utf8");
  const html = readFileSync("frontend/index.html", "utf8");
  const narrow = css.indexOf("@media(max-width:760px)");
  assert.ok(narrow > 0);
  assert.match(css.slice(0,narrow), /#login\{[^}]*grid-template-areas:"scene access"/);
  assert.match(css.slice(narrow), /#login\{[^}]*grid-template-areas:"scene" "access"/);
  const login = html.slice(html.indexOf('<section id="login">'),html.indexOf('<main id="desk"'));
  assert.ok(login.indexOf('class="routeVisual"') < login.indexOf('class="access"'));
  assert.match(login, /id="auth"[\s\S]+id="email"[\s\S]+id="pass"/);
  assert.match(login, /Start your day<br> knowing what<br> <em>needs you/);
});
