// PROTOTYPE, throwaway. Spike for "Does silent sign-in work inside the Shell's
// frame in Chrome, Safari and Firefox?" (recipher/poc#9). Not production code.
//
// Two roles, told apart by Host:
//   SHELL_ORIGIN  top-level page. Signs in top-level, and frames APP_ORIGIN/app.
//   APP_ORIGIN    framed page. Sends its own frame through
//                 AUTH0_DOMAIN/authorize?prompt=none (redirect mode, query),
//                 and its /callback shows whether Auth0 returned a code or an error.
//
// No token exchange: a code proves Auth0 saw its session cookie in the frame.
// No dependencies; run with node. See README.md.

import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { randomUUID } from "node:crypto";

const env = (name, fallback) => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Set ${name}`);
  return value;
};

const AUTH0_DOMAIN = env("AUTH0_DOMAIN"); // e.g. poc-auth.qa.testglobal.net
const CLIENT_ID = env("AUTH0_CLIENT_ID");
const SHELL = new URL(env("SHELL_ORIGIN")); // e.g. https://spike-shell.qa.testglobal.net:8443
const APP = new URL(env("APP_ORIGIN")); // e.g. https://spike-app.qa.testglobal.net:8443
const SCOPE = env("SCOPE", "openid profile email");
const tls = process.env.TLS_CERT
  ? {
      cert: readFileSync(process.env.TLS_CERT),
      key: readFileSync(env("TLS_KEY")),
    }
  : undefined;

const authorize = (origin, extra) => {
  const url = new URL(`https://${AUTH0_DOMAIN}/authorize`);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    response_mode: "query",
    scope: SCOPE,
    redirect_uri: `${origin}/callback`,
    state: randomUUID(),
    ...extra,
  }).toString();
  return url.toString();
};

const page = (title, body) => `<!doctype html>
<meta charset="utf-8"><title>${title}</title>
<style>
  body { font: 14px/1.5 system-ui; margin: 1rem; }
  pre { background: #f4f4f4; padding: .5rem; white-space: pre-wrap; }
  iframe { width: 100%; height: 22rem; border: 2px dashed #888; }
  .ok { color: #0a0; } .bad { color: #c00; }
  a.button { display: inline-block; padding: .3rem .6rem; border: 1px solid #333; margin-right: .5rem; }
</style>
<h1>PROTOTYPE · ${title}</h1>
${body}`;

const escape = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

const callback = (role, url) => {
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const result = {
    role,
    verdict: code ? "CODE" : (error ?? "nothing"),
    error_description: url.searchParams.get("error_description") ?? undefined,
    host: url.host,
    framed: "(see below)",
    auth0Domain: AUTH0_DOMAIN,
    scope: SCOPE,
  };
  return page(
    `${role} callback`,
    `<p class="${code ? "ok" : "bad"}"><strong>${escape(result.verdict)}</strong>
      ${result.error_description ? `: ${escape(result.error_description)}` : ""}</p>
    <pre id="result"></pre>
    <p><a class="button" href="/${role === "app" ? "app" : ""}">Back</a></p>
    <script>
      const result = ${JSON.stringify(result)};
      result.framed = window.top !== window.self;
      result.userAgent = navigator.userAgent;
      result.at = new Date().toISOString();
      document.getElementById("result").textContent = JSON.stringify(result, null, 2);
      if (result.framed) parent.postMessage({ spike: result }, ${JSON.stringify(SHELL.origin)});
    </script>`,
  );
};

const shellHome = () =>
  page(
    "Shell (top level)",
    `<p>Top level on <code>${SHELL.origin}</code>. Auth0 on <code>${AUTH0_DOMAIN}</code>.</p>
    <p>
      <a class="button" href="${escape(authorize(SHELL.origin))}">1. Sign in top-level</a>
      <a class="button" href="${escape(authorize(SHELL.origin, { prompt: "none" }))}">Silent sign-in, top-level</a>
      <a class="button" href="https://${AUTH0_DOMAIN}/v2/logout?client_id=${CLIENT_ID}&amp;returnTo=${encodeURIComponent(SHELL.origin)}">Sign out of Auth0</a>
      <a class="button" href="/">Reload</a>
    </p>
    <p>2. The frame below (<code>${APP.origin}/app</code>) runs silent sign-in on load.</p>
    <iframe src="${APP.origin}/app?auto=1"></iframe>
    <h2>Last result posted from the frame</h2>
    <pre id="posted">(none yet)</pre>
    <script>
      addEventListener("message", (e) => {
        if (e.origin !== ${JSON.stringify(APP.origin)} || !e.data?.spike) return;
        document.getElementById("posted").textContent = JSON.stringify(e.data.spike, null, 2);
      });
    </script>`,
  );

const appHome = (url) =>
  page(
    "App (framed)",
    `<p>On <code>${APP.origin}</code>. Framed: <strong id="framed"></strong></p>
    <p><a class="button" href="${escape(authorize(APP.origin, { prompt: "none" }))}">Silent sign-in in this frame</a></p>
    <script>
      document.getElementById("framed").textContent = window.top !== window.self;
      ${url.searchParams.get("auto") ? `location.replace(${JSON.stringify(authorize(APP.origin, { prompt: "none" }))});` : ""}
    </script>`,
  );

const handler = (req, res) => {
  const url = new URL(
    req.url,
    `${tls ? "https" : "http"}://${req.headers.host}`,
  );
  const role =
    url.host === SHELL.host
      ? "shell"
      : url.host === APP.host
        ? "app"
        : undefined;
  let html;
  if (role === "shell" && url.pathname === "/") html = shellHome();
  else if (role === "app" && url.pathname === "/app") html = appHome(url);
  else if (role && url.pathname === "/callback") html = callback(role, url);
  if (!html) {
    res
      .writeHead(404, { "content-type": "text/plain" })
      .end(`No route for ${url.host}${url.pathname}`);
    return;
  }
  res
    .writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    })
    .end(html);
  console.log(
    new Date().toISOString(),
    role,
    url.pathname,
    url.searchParams.get("error") ??
      (url.searchParams.has("code") ? "code" : ""),
  );
};

const ports = new Set(
  [SHELL.port || (tls ? 443 : 80), APP.port || (tls ? 443 : 80)].map(Number),
);
for (const port of ports) {
  (tls ? https.createServer(tls, handler) : http.createServer(handler)).listen(
    port,
    () => console.log(`PROTOTYPE listening on ${port}. Open ${SHELL.origin}/`),
  );
}
