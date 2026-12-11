// PROTOTYPE — throwaway. Three designs for the maintenance page (ADR 0048),
// switchable with ?variant=A|B|C, to pick one before folding it into
// `maintenance.ts`. Run: `npm run prototype:maintenance`, then open
// http://localhost:5299. Not imported by anything; lives on the
// `prototype/maintenance-page` branch only.
//
// Each variant is, like the real page, one HTML string with inline CSS and
// a little inline script: no React, no stylesheet, no User. The viewer wraps
// it in an iframe, full-page or inside a mock Shell, to judge both.

import { createServer } from "node:http";

type Target = "worker" | "suite";
type Entry = { since: string; until?: string; message?: string };
type Props = { target: Target; entry: Entry; theme: string };

const port = 5299;
const variants = {
  A: "Status card",
  B: "Status page",
  C: "Big type",
} as const;
type Variant = keyof typeof variants;

// ---------------------------------------------------------------- shared

/** `@poc/ui`'s tokens, light and dark, as the real page would inline them. */
const tokens = `
:root{--bg:oklch(1 0 0);--fg:oklch(0.145 0 0);--card:oklch(1 0 0);--muted:oklch(0.97 0 0);--muted-fg:oklch(0.556 0 0);--border:oklch(0.922 0 0);--primary:oklch(0.205 0 0);--primary-fg:oklch(0.985 0 0);--amber:oklch(0.77 0.16 70);--amber-bg:oklch(0.97 0.05 85);--amber-fg:oklch(0.45 0.1 60);--radius:0.625rem;color-scheme:light}
:root.dark{--bg:oklch(0.145 0 0);--fg:oklch(0.985 0 0);--card:oklch(0.205 0 0);--muted:oklch(0.269 0 0);--muted-fg:oklch(0.708 0 0);--border:oklch(1 0 0 / 10%);--primary:oklch(0.922 0 0);--primary-fg:oklch(0.205 0 0);--amber:oklch(0.8 0.15 75);--amber-bg:oklch(0.3 0.06 70);--amber-fg:oklch(0.88 0.1 80);color-scheme:dark}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{background:var(--bg);color:var(--fg);font-family:"Inter Variable",ui-sans-serif,system-ui,sans-serif;line-height:1.5;-webkit-font-smoothing:antialiased}
button{font:inherit;cursor:pointer}
`;

/** The theme: the prototype's ?theme=, else the system, as `themeScript`. */
function themeScript(theme: string) {
  return `(function(){var t=${JSON.stringify(theme)};var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);})();`;
}

/**
 * Behaviour every variant shares, not layout: local times into
 * `[data-local]`, a relative "in 1 h 35 min" into `[data-until]`, and
 * a quiet recheck each minute that reloads once the App answers again.
 */
const behaviour = `(function(){
var fmt=function(d,o){return new Date(d).toLocaleString(undefined,o)};
document.querySelectorAll("[data-local]").forEach(function(el){var k=el.getAttribute("data-local");el.textContent=fmt(el.getAttribute("datetime"),k==="time"?{hour:"2-digit",minute:"2-digit"}:k==="day"?{weekday:"long",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",timeZoneName:"short"}:{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",timeZoneName:"short"})});
function rel(ms){if(ms<=0)return"any moment now";var m=Math.round(ms/60000);if(m<60)return"in "+m+" min";var h=Math.floor(m/60);m=m%60;return"in "+h+" h"+(m?" "+m+" min":"")}
function tick(){var now=Date.now();
document.querySelectorAll("[data-until]").forEach(function(el){el.textContent=rel(Date.parse(el.getAttribute("data-until"))-now)});
document.querySelectorAll("[data-progress]").forEach(function(el){var a=Date.parse(el.getAttribute("data-since")),b=Date.parse(el.getAttribute("data-progress"));var p=Math.max(0,Math.min(1,(now-a)/(b-a)));el.style.setProperty("--p",(p*100).toFixed(1)+"%");var l=el.querySelector("[data-pct]");if(l)l.textContent=Math.round(p*100)+"%"});
document.querySelectorAll("[data-next]").forEach(function(el){el.textContent=String(60-Math.floor((now/1000)%60))});}
tick();setInterval(tick,1000);
setInterval(function(){fetch(location.href,{method:"HEAD",cache:"no-store"}).then(function(r){if(r.status!==503)location.reload()}).catch(function(){})},60000);
document.querySelectorAll("[data-framed]").forEach(function(el){el.hidden=window.parent===window});
document.querySelectorAll("[data-top]").forEach(function(el){el.hidden=window.parent!==window});
document.querySelectorAll("[data-reload]").forEach(function(el){el.addEventListener("click",function(){location.reload()})});
})();`;

function doc(title: string, css: string, body: string, theme: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><script>${themeScript(theme)}</script><style>${tokens}${css}</style></head><body>${body}<script>${behaviour}</script></body></html>`;
}

const name = (t: Target) => (t === "suite" ? "Pock" : "Worker");

/** Heroicons 20/solid wrench-screwdriver, inline. */
const wrench = `<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" width="20" height="20"><path fill-rule="evenodd" d="M14.5 10a4.5 4.5 0 0 0 4.284-5.882c-.105-.324-.51-.391-.752-.15L15.34 6.66a.454.454 0 0 1-.493.11 3.01 3.01 0 0 1-1.618-1.616.455.455 0 0 1 .11-.494l2.694-2.692c.24-.241.174-.647-.15-.752a4.5 4.5 0 0 0-5.873 4.575c.055.873-.128 1.808-.8 2.368l-7.23 6.024a2.724 2.724 0 1 0 3.837 3.837l6.024-7.23c.56-.672 1.495-.855 2.368-.8.096.007.193.01.291.01ZM5 16a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" clip-rule="evenodd"/><path d="M14.5 11.5c.173 0 .345-.007.514-.022l3.754 3.754a2.5 2.5 0 0 1-3.536 3.536l-4.41-4.41 2.172-2.607c.052-.063.147-.138.342-.196.202-.06.469-.087.777-.067.128.008.257.012.387.012ZM6 4.586l2.33 2.33a.452.452 0 0 1-.08.09L6.8 8.214 4.586 6H3.309a.5.5 0 0 1-.447-.276l-1.7-3.402a.5.5 0 0 1 .093-.577l.49-.49a.5.5 0 0 1 .577-.094l3.402 1.7A.5.5 0 0 1 6 3.31v1.277Z"/></svg>`;

const defaultMessage = "It’s shut while work is done on it.";

// ------------------------------------------------- A: status card (centred)

function variantA({ target, entry, theme }: Props) {
  const n = name(target);
  const css = `
body{display:grid;place-items:center;min-height:100vh;padding:1.5rem;background:var(--muted)}
.card{width:100%;max-width:28rem;background:var(--card);border:1px solid var(--border);border-radius:calc(var(--radius)*1.4);padding:2rem;box-shadow:0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.12)}
.badge{display:inline-grid;place-items:center;width:2.75rem;height:2.75rem;border-radius:999px;background:var(--amber-bg);color:var(--amber-fg);margin-bottom:1.25rem}
.eyebrow{font-size:.75rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--amber-fg);margin:0 0 .25rem}
h1{font-size:1.375rem;line-height:1.3;margin:0 0 .75rem;font-weight:600;letter-spacing:-.01em}
.msg{color:var(--muted-fg);margin:0 0 1.5rem}
dl{display:grid;grid-template-columns:auto 1fr;gap:.5rem 1rem;margin:0 0 1.5rem;padding:1rem;border-radius:var(--radius);background:var(--muted);font-size:.875rem}
dt{color:var(--muted-fg)}dd{margin:0;font-weight:500;text-align:right}
.rel{color:var(--muted-fg);font-weight:400}
.actions{display:flex;gap:.75rem;align-items:center;justify-content:space-between;flex-wrap:wrap}
.btn{border:0;border-radius:var(--radius);background:var(--primary);color:var(--primary-fg);padding:.5rem 1rem;font-weight:500;font-size:.875rem}
.hint{font-size:.75rem;color:var(--muted-fg)}
.note{margin:1.25rem 0 0;padding-top:1.25rem;border-top:1px solid var(--border);font-size:.8125rem;color:var(--muted-fg)}
`;
  const until = entry.until
    ? `<dt>Back by</dt><dd><time data-local="day" datetime="${entry.until}">${entry.until}</time><br><span class="rel" data-until="${entry.until}"></span></dd>`
    : `<dt>Back by</dt><dd>As soon as we can</dd>`;
  return doc(
    `${n} is under maintenance`,
    css,
    `<main class="card">
<span class="badge">${wrench}</span>
<p class="eyebrow">Maintenance</p>
<h1>${n} is down for maintenance</h1>
<p class="msg">${esc(entry.message ?? defaultMessage)}</p>
<dl><dt>Started</dt><dd><time data-local="time" datetime="${entry.since}">${entry.since}</time></dd>${until}</dl>
<div class="actions"><button class="btn" data-reload>Try again</button><span class="hint">We’ll reload this page when it’s back.</span></div>
${target === "suite" ? "" : `<p class="note" data-framed hidden>Everything else in Pock is still open: pick it from the menu.</p>`}
</main>`,
    theme,
  );
}

// ----------------------------------------- B: status page (left, timeline)

function variantB({ target, entry, theme }: Props) {
  const n = name(target);
  const css = `
body{padding:0}
header{display:flex;align-items:center;gap:.5rem;padding:1rem 1.5rem;border-bottom:1px solid var(--border);font-weight:600;font-size:.9375rem}
header span{color:var(--muted-fg);font-weight:400}
main{max-width:44rem;margin:0 auto;padding:2.5rem 1.5rem}
.status{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:2rem}
h1{font-size:1.75rem;line-height:1.2;margin:0;font-weight:600;letter-spacing:-.02em}
.pill{display:inline-flex;align-items:center;gap:.5rem;padding:.25rem .75rem;border-radius:999px;background:var(--amber-bg);color:var(--amber-fg);font-size:.8125rem;font-weight:500}
.dot{width:.5rem;height:.5rem;border-radius:999px;background:var(--amber);animation:pulse 2s infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
.track{--p:0%;position:relative;height:.5rem;border-radius:999px;background:var(--muted);overflow:hidden}
.track::after{content:"";position:absolute;inset:0 auto 0 0;width:var(--p);background:var(--amber);border-radius:inherit;transition:width 1s linear}
.ends{display:flex;justify-content:space-between;margin-top:.5rem;font-size:.8125rem;color:var(--muted-fg)}
.ends strong{color:var(--fg);font-weight:500}
section{margin-top:2.5rem}
h2{font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--muted-fg);margin:0 0 1rem}
ol{list-style:none;margin:0;padding:0;border-left:2px solid var(--border)}
li{position:relative;padding:0 0 1.25rem 1.25rem}
li::before{content:"";position:absolute;left:-.4375rem;top:.375rem;width:.75rem;height:.75rem;border-radius:999px;background:var(--bg);border:2px solid var(--amber)}
li time{display:block;font-size:.8125rem;color:var(--muted-fg)}
li p{margin:.125rem 0 0}
table{width:100%;border-collapse:collapse;font-size:.875rem}
td{padding:.625rem 0;border-bottom:1px solid var(--border)}td:last-child{text-align:right;color:var(--amber-fg)}
footer{margin-top:2.5rem;font-size:.8125rem;color:var(--muted-fg)}
.elsewhere{margin:2rem 0 0;padding:.75rem 1rem;border-radius:var(--radius);background:var(--muted);font-size:.875rem}
header[hidden]{display:none}
`;
  const timeline = entry.until
    ? `<div class="track" data-since="${entry.since}" data-progress="${entry.until}"></div>
<div class="ends"><span>Started <strong><time data-local="time" datetime="${entry.since}">${entry.since}</time></strong></span><span>Expected back <strong><time data-local="time" datetime="${entry.until}">${entry.until}</time></strong> · <span data-until="${entry.until}"></span></span></div>`
    : `<div class="ends"><span>Started <strong><time data-local="time" datetime="${entry.since}">${entry.since}</time></strong></span><span>No end time given</span></div>`;
  const apps =
    target === "suite"
      ? `<section><h2>Apps</h2><table>${["Home", "Worker", "Account", "Access", "Settings", "Inbox", "Holidays", "Entities"].map((a) => `<tr><td>${a}</td><td>Under maintenance</td></tr>`).join("")}</table></section>`
      : "";
  return doc(
    `${n} is under maintenance`,
    css,
    `<header data-top>${wrench} Pock <span>/ Status</span></header>
<main>
<div class="status"><h1>${n}</h1><span class="pill"><span class="dot"></span>Under maintenance</span></div>
${timeline}
<section><h2>Updates</h2><ol><li><time data-local="day" datetime="${entry.since}">${entry.since}</time><p>${esc(entry.message ?? defaultMessage)}</p></li></ol></section>
${apps}
${target === "suite" ? "" : `<p class="elsewhere" data-framed hidden>The rest of Pock is still open: pick another App from the menu.</p>`}
<footer>This page checks again every minute and opens ${n} when it’s back. Next check in <span data-next>60</span> s.</footer>
</main>`,
    theme,
  );
}

// ------------------------------------------ C: big type (split, editorial)

function variantC({ target, entry, theme }: Props) {
  const n = name(target);
  const css = `
body{min-height:100vh;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
@media (max-width:48rem){body{grid-template-columns:1fr}}
.hero{display:flex;flex-direction:column;justify-content:space-between;padding:clamp(1.5rem,5vw,4rem);background:var(--fg);color:var(--bg)}
.app{display:flex;align-items:center;gap:.5rem;font-weight:600;opacity:.8}
.big{font-size:clamp(2.75rem,8vw,6rem);line-height:.95;letter-spacing:-.04em;font-weight:700;margin:2rem 0}
.big small{display:block;font-size:.3em;letter-spacing:0;font-weight:500;opacity:.65;margin-top:1rem;line-height:1.3}
.ring{display:inline-flex;align-items:center;gap:.5rem;font-size:.8125rem;opacity:.7}
.ring i{width:.875rem;height:.875rem;border-radius:999px;border:2px solid currentColor;border-right-color:transparent;animation:spin 1.4s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.detail{padding:clamp(1.5rem,5vw,4rem);display:flex;flex-direction:column;justify-content:center;gap:2rem}
.detail h1{font-size:1.25rem;margin:0 0 .5rem;font-weight:600}
.detail p{margin:0;color:var(--muted-fg)}
ul{margin:0;padding:0;list-style:none;display:grid;gap:.875rem}
li{display:grid;grid-template-columns:1.25rem 1fr;gap:.75rem;font-size:.9375rem}
li b{display:grid;place-items:center;width:1.25rem;height:1.25rem;border-radius:999px;background:var(--muted);font-size:.75rem}
.btn{align-self:flex-start;border:1px solid var(--border);border-radius:var(--radius);background:transparent;color:var(--fg);padding:.5rem 1rem;font-weight:500;font-size:.875rem}
`;
  const big = entry.until
    ? `Back at <time data-local="time" datetime="${entry.until}">${entry.until}</time><small><span data-until="${entry.until}"></span> · <time data-local="date" datetime="${entry.until}">${entry.until}</time></small>`
    : `Back soon.<small>We’ll open it again as soon as the work is done.</small>`;
  const scope =
    target === "suite"
      ? `<li><b>!</b><span>All of Pock is paused, every App with it.</span></li>`
      : `<li data-framed hidden><b>→</b><span>The rest of Pock is still open: pick another App from the menu.</span></li>`;
  return doc(
    `${n} is under maintenance`,
    css,
    `<section class="hero"><span class="app">${wrench} ${n}</span><p class="big">${big}</p><span class="ring"><i></i>Checking again in <span data-next>60</span> s</span></section>
<main class="detail">
<div><h1>${n} is under maintenance</h1><p>${esc(entry.message ?? defaultMessage)}</p></div>
<ul><li><b>✓</b><span>Nothing you’ve saved is lost.</span></li><li><b>✓</b><span>Changes made elsewhere catch up when it’s back.</span></li>${scope}</ul>
<button class="btn" data-reload>Try again now</button>
</main>`,
    theme,
  );
}

// ------------------------------------------------------------- viewer

const render: Record<Variant, (p: Props) => string> = {
  A: variantA,
  B: variantB,
  C: variantC,
};

/** The prototype's controls and an iframe: full-page, or in a mock Shell. */
function viewer(q: URLSearchParams) {
  const v = (q.get("variant") ?? "A") as Variant;
  const keys = Object.keys(variants) as Variant[];
  const at = keys.indexOf(v);
  const link = (over: Record<string, string>) => {
    const next = new URLSearchParams(q);
    for (const [k, val] of Object.entries(over)) next.set(k, val);
    return `?${next}`;
  };
  const prev = keys[(at + keys.length - 1) % keys.length]!;
  const nextV = keys[(at + 1) % keys.length]!;
  const framed = q.get("framed") === "1";
  const page = `/page?${q}`;
  const toggle = (key: string, label: string, on: string, off: string) =>
    `<a href="${link({ [key]: q.get(key) === on ? off : on })}" class="${q.get(key) === on ? "on" : ""}">${label}</a>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Maintenance page prototype</title><style>
html,body{margin:0;height:100%;font-family:system-ui,sans-serif}
.full{border:0;width:100%;height:100%;display:block}
.shell{display:grid;grid-template-columns:15rem 1fr;grid-template-rows:3rem 1fr;height:100%;background:#fafafa}
.shell header{grid-column:1/3;border-bottom:1px solid #e5e5e5;display:flex;align-items:center;padding:0 1rem;font-weight:600;background:#fff}
.shell nav{border-right:1px solid #e5e5e5;padding:1rem;display:grid;align-content:start;gap:.25rem;font-size:.875rem;background:#fff}
.shell nav span{padding:.375rem .5rem;border-radius:.375rem;color:#555}.shell nav .cur{background:#f0f0f0;color:#111;font-weight:500}
.shell iframe{border:0;width:100%;height:100%}
.bar{position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);display:flex;align-items:center;gap:.25rem;background:#111;color:#fff;padding:.375rem;border-radius:999px;box-shadow:0 8px 30px rgb(0 0 0/.35);font-size:.8125rem;z-index:10;white-space:nowrap}
.bar a{color:#fff;text-decoration:none;padding:.375rem .75rem;border-radius:999px;opacity:.6}.bar a:hover{opacity:1;background:#333}.bar a.on{opacity:1;background:#444}
.bar b{padding:0 .75rem;min-width:9rem;text-align:center}.bar .sep{width:1px;height:1.25rem;background:#444;margin:0 .25rem}
</style></head><body>
${
  framed
    ? `<div class="shell"><header>Pock</header><nav><span>Home</span><span class="cur">Worker 🔧</span><span>Account</span><span>Access</span><span>Settings</span><span>Inbox</span></nav><iframe src="${page}"></iframe></div>`
    : `<iframe class="full" src="${page}"></iframe>`
}
<div class="bar"><a href="${link({ variant: prev })}" id="prev">←</a><b>${v} (${variants[v]})</b><a href="${link({ variant: nextV })}" id="next">→</a><span class="sep"></span>
${toggle("framed", "In the Shell", "1", "0")}${toggle("target", "Whole suite", "suite", "worker")}${toggle("until", "No end time", "0", "1")}${toggle("message", "No message", "0", "1")}${toggle("theme", "Dark", "dark", "light")}</div>
<script>addEventListener("keydown",function(e){var t=e.target;if(t&&(t.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(t.tagName)))return;if(e.key==="ArrowLeft")location.href=document.getElementById("prev").href;if(e.key==="ArrowRight")location.href=document.getElementById("next").href});</script>
</body></html>`;
}

function esc(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  const q = url.searchParams;
  if (url.pathname === "/page") {
    const now = Date.now();
    const entry: Entry = {
      since: new Date(now - 25 * 60_000).toISOString(),
      ...(q.get("until") !== "0" && {
        until: new Date(now + 95 * 60_000).toISOString(),
      }),
      ...(q.get("message") !== "0" && {
        message:
          "We’re moving Worker to a new database, to make search faster.",
      }),
    };
    const v = (q.get("variant") ?? "A") as Variant;
    const html = (render[v] ?? variantA)({
      target: q.get("target") === "suite" ? "suite" : "worker",
      entry,
      theme: q.get("theme") ?? "",
    });
    res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" });
    res.end(req.method === "HEAD" ? undefined : html);
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(viewer(q));
}).listen(port, () => {
  console.log(`Maintenance page prototype: http://localhost:${port}/?variant=A`);
});
