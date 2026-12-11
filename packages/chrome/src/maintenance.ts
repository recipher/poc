import { apps, findApp } from "./apps";
import { themeScript } from "./theme-script";

/**
 * The maintenance page (ADR 0048): what every request to an App under
 * Maintenance, or to the Shell while the whole suite is, gets with its 503.
 * A whole document as a string, plain and server-rendered, needing no User
 * and no stylesheet, since `@poc/auth`'s middleware answers with it before
 * sign-in. A status page: the App `slug`, or the whole suite without one
 * (listing every App), under maintenance since `since`, with a bar to
 * `until` when given, and `message` as its one update.
 *
 * Its times are in UTC, which its inline script rewrites in the browser's
 * time zone, the server knowing no User's; the script also keeps the bar
 * current and checks again each minute, opening the App once it's back.
 * Framed by the Shell, it drops its own header, starts where an App's
 * pages do (1.5rem in from the top and left) and, for an App, points to the
 * rest of the suite. The only
 * Content-Security-Policy on its responses is `frame-ancestors`, which lets
 * the scripts run. With `local`, it says that `POC_MAINTENANCE` on the server
 * shut it, which `npm run maintenance` can't change: that's only ever set in
 * Isolation, e2e and tests.
 */
export function maintenancePage({
  slug,
  since,
  until,
  message,
  local = false,
}: {
  slug?: string;
  since: string;
  until?: string;
  message?: string;
  /** Whether `POC_MAINTENANCE` on the server, not the switch, shut it. */
  local?: boolean;
}): string {
  const app = slug === undefined ? undefined : findApp(slug);
  const name = app?.label ?? "Pock";
  const heading = `${name} is under maintenance`;
  const started = date(since);
  const back = date(until);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(heading)}</title>
<script>${themeScript}</script>
<script>${framedScript}</script>
<style>${styles}</style>
</head>
<body>
<header class="top">${wrench} Pock <span>/ Status</span></header>
<div class="column">
<main>
<h1 aria-label="${escape(heading)}"><span>${escape(name)}</span> <span class="pill"><span class="dot"></span>Under maintenance</span></h1>
${progress(started, back)}
<section aria-labelledby="updates">
<h2 id="updates">Updates</h2>
<ol aria-labelledby="updates" class="updates"><li>${started ? time(started) : ""}<p>${escape(message ?? "It’s closed while work is carried out on it.")}</p></li></ol>
</section>
${app ? "" : appList()}
${app ? `<p class="elsewhere">The rest of Pock is still open — pick another App from the menu.</p>` : ""}
${local ? `<p class="note"><code>POC_MAINTENANCE</code> on this server shut it, so <code>npm run maintenance</code> can’t reopen it: restart the server without <code>POC_MAINTENANCE</code>.</p>` : ""}
</main>
<footer hidden>This page checks again every minute and opens ${escape(name)} when it’s back. Next check in <span data-next>60</span> s.</footer>
</div>
<script>${behaviour}</script>
</body>
</html>`;
}

/** `text` as a date, or undefined when it's missing or isn't one. */
function date(text: string | undefined) {
  if (text === undefined) return undefined;
  const value = new Date(text);
  return Number.isNaN(value.getTime()) ? undefined : value;
}

/**
 * When it started and when it's expected back, with a bar between them
 * filled as far as now; without `back`, no bar and no end.
 */
function progress(started: Date | undefined, back: Date | undefined) {
  const start = started
    ? `<span>Started ${time(started)}</span>`
    : "<span></span>";
  if (!back) {
    return `<div class="ends">${start}<span>No end time given</span></div>`;
  }
  const done = started ? fraction(started, back, Date.now()) : 0;
  const percent = Math.round(done * 100);
  return `<div class="track" role="progressbar" aria-label="Time until it’s expected back" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"${started ? ` data-since="${started.toISOString()}"` : ""} data-until="${back.toISOString()}"><div class="fill" style="width:${percent}%"></div></div>
<div class="ends">${start}<span>Expected back ${time(back)}<span data-in></span></span></div>`;
}

/** How far `now` is from `start` to `end`, between 0 and 1. */
function fraction(start: Date, end: Date, now: number) {
  const span = end.getTime() - start.getTime();
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (now - start.getTime()) / span));
}

/** The whole suite's Apps, each under maintenance with it. */
function appList() {
  const rows = apps
    .map(
      ({ label }) =>
        `<li><span>${escape(label)}</span><span class="state">Under maintenance</span></li>`,
    )
    .join("");
  return `<section aria-labelledby="apps">
<h2 id="apps">Apps</h2>
<ul aria-labelledby="apps" class="apps">${rows}</ul>
</section>`;
}

/** `date` as a `<time>`, in UTC until the script shows it in local time. */
function time(date: Date) {
  return `<time datetime="${date.toISOString()}">${escape(utc(date))}</time>`;
}

/** `date` in UTC, as "11:30 UTC on 10 December 2026". */
function utc(date: Date) {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
  const day = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(date);
  return `${time} UTC on ${day}`;
}

function escape(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Marks `<html>` `framed` inside the Shell's frame, before anything paints,
 * so the page lays itself out for the frame without a jump.
 */
const framedScript = `if (window.parent !== window) document.documentElement.classList.add("framed");`;

/**
 * The page's behaviour, kept small and inline: each `<time datetime>` in the
 * browser's locale and time zone, naming it (the time alone when it's today);
 * then, each second, the bar and how long is left, and the countdown to the
 * next check. Each minute it asks for this page again with `HEAD` and opens
 * it once the answer isn't a server error: back, or redirecting to sign-in,
 * which `redirect: "manual"` shows as status 0, rather than following it to
 * Auth0, where CORS would fail it. A failed check, or a 502 in a deploy,
 * waits for the next.
 */
const behaviour = `(function () {
  var full = { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" };
  var short = { hour: "2-digit", minute: "2-digit", timeZoneName: "short" };
  var today = new Date().toDateString();
  for (var time of document.querySelectorAll("time[datetime]")) {
    var at = new Date(time.getAttribute("datetime"));
    time.textContent = at.toLocaleString(undefined, at.toDateString() === today ? short : full);
  }
  var bar = document.querySelector("[role=progressbar]");
  var fill = bar && bar.firstElementChild;
  var left = document.querySelector("[data-in]");
  var next = document.querySelector("[data-next]");
  var footer = document.querySelector("footer");
  var until = bar ? Date.parse(bar.getAttribute("data-until")) : NaN;
  var since = bar ? Date.parse(bar.getAttribute("data-since")) : NaN;
  var check = Date.now() + 60000;
  function inTime(ms) {
    if (ms <= 0) return "any moment now";
    var minutes = Math.ceil(ms / 60000);
    if (minutes < 60) return "in " + minutes + " min";
    var rest = minutes % 60;
    return "in " + Math.floor(minutes / 60) + " h" + (rest ? " " + rest + " min" : "");
  }
  function recheck() {
    fetch(location.href, { method: "HEAD", cache: "no-store", redirect: "manual" })
      .then(function (response) { if (response.status < 500) location.reload(); })
      .catch(function () {});
  }
  function tick() {
    var now = Date.now();
    if (now >= check) {
      check += 60000;
      recheck();
    }
    if (bar && since < until) {
      var percent = String(Math.round(Math.min(1, Math.max(0, (now - since) / (until - since))) * 100));
      bar.setAttribute("aria-valuenow", percent);
      fill.style.width = percent + "%";
    }
    if (left) left.textContent = " · " + inTime(until - now);
    next.textContent = String(Math.ceil((check - now) / 1000));
  }
  footer.hidden = false;
  tick();
  setInterval(tick, 1000);
})();`;

/**
 * `@poc/ui`'s tokens, light and `.dark` (`globals.css`, which a test checks
 * these against), with an amber accent from Tailwind's palette.
 */
const tokens = {
  light: {
    background: "oklch(1 0 0)",
    foreground: "oklch(0.145 0 0)",
    muted: "oklch(0.97 0 0)",
    "muted-foreground": "oklch(0.556 0 0)",
    border: "oklch(0.922 0 0)",
  },
  dark: {
    background: "oklch(0.145 0 0)",
    foreground: "oklch(0.985 0 0)",
    muted: "oklch(0.269 0 0)",
    "muted-foreground": "oklch(0.708 0 0)",
    border: "oklch(1 0 0 / 10%)",
  },
};

/** Tailwind's amber: 500, 100 and 800 in light; 400, 950 and 200 in dark. */
const amber = {
  light: {
    amber: "oklch(0.769 0.188 70.08)",
    "amber-background": "oklch(0.962 0.059 95.617)",
    "amber-foreground": "oklch(0.473 0.137 46.201)",
  },
  dark: {
    amber: "oklch(0.828 0.189 84.429)",
    "amber-background": "oklch(0.279 0.077 45.635)",
    "amber-foreground": "oklch(0.924 0.12 95.746)",
  },
};

function variables(values: Record<string, string>) {
  return Object.entries(values)
    .map(([name, value]) => `--${name}:${value}`)
    .join(";");
}

const styles = `
:root{${variables({ ...tokens.light, ...amber.light })};--radius:0.625rem}
:root.dark{${variables({ ...tokens.dark, ...amber.dark })}}
*{box-sizing:border-box}
body{margin:0;background:var(--background);color:var(--foreground);font-family:"Inter Variable",ui-sans-serif,system-ui,sans-serif;line-height:1.5;-webkit-font-smoothing:antialiased}
.top{display:flex;align-items:center;gap:.5rem;padding:1rem 1.5rem;border-bottom:1px solid var(--border);font-weight:600;font-size:.9375rem}
.top span{color:var(--muted-foreground);font-weight:400}
.top svg{width:1.25rem;height:1.25rem;flex:none}
.column{max-width:44rem;margin:0 auto;padding:2.5rem 1.5rem}
h1{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin:0 0 2rem;font-size:1.75rem;line-height:1.2;font-weight:600;letter-spacing:-.02em}
.pill{display:inline-flex;align-items:center;gap:.5rem;padding:.25rem .75rem;border-radius:999px;background:var(--amber-background);color:var(--amber-foreground);font-size:.8125rem;font-weight:500;letter-spacing:0}
.dot{width:.5rem;height:.5rem;border-radius:999px;background:var(--amber);animation:pulse 2s infinite}
@keyframes pulse{50%{opacity:.35}}
.track{height:.5rem;border-radius:999px;background:var(--muted);overflow:hidden}
.fill{height:100%;background:var(--amber);border-radius:inherit;transition:width 1s linear}
.ends{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-top:.5rem;font-size:.8125rem;color:var(--muted-foreground)}
.ends time{color:var(--foreground);font-weight:500}
section{margin-top:2.5rem}
h2{margin:0 0 1rem;font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--muted-foreground)}
.updates{list-style:none;margin:0;padding:0;border-left:2px solid var(--border)}
.updates li{position:relative;padding:0 0 1.25rem 1.25rem}
.updates li::before{content:"";position:absolute;left:-.4375rem;top:.375rem;width:.75rem;height:.75rem;border-radius:999px;background:var(--background);border:2px solid var(--amber)}
.updates time{display:block;font-size:.8125rem;color:var(--muted-foreground)}
.updates p{margin:.125rem 0 0}
.apps{list-style:none;margin:0;padding:0;font-size:.875rem}
.apps li{display:flex;justify-content:space-between;gap:1rem;padding:.625rem 0;border-bottom:1px solid var(--border)}
.state{color:var(--amber-foreground)}
.elsewhere,.note{margin:2rem 0 0;padding:.75rem 1rem;border-radius:var(--radius);background:var(--muted);font-size:.875rem}
.elsewhere{display:none}
footer{margin-top:2.5rem;font-size:.8125rem;color:var(--muted-foreground)}
footer[hidden]{display:none}
.framed .top{display:none}
.framed .column{margin:0;padding-top:1.5rem}
.framed .elsewhere{display:block}
@media (prefers-reduced-motion:reduce){.dot{animation:none}.fill{transition:none}}
`;

/** Heroicons' 20/solid wrench-screwdriver. */
const wrench = `<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" width="20" height="20"><path fill-rule="evenodd" d="M14.5 10a4.5 4.5 0 0 0 4.284-5.882c-.105-.324-.51-.391-.752-.15L15.34 6.66a.454.454 0 0 1-.493.11 3.01 3.01 0 0 1-1.618-1.616.455.455 0 0 1 .11-.494l2.694-2.692c.24-.241.174-.647-.15-.752a4.5 4.5 0 0 0-5.873 4.575c.055.873-.128 1.808-.8 2.368l-7.23 6.024a2.724 2.724 0 1 0 3.837 3.837l6.024-7.23c.56-.672 1.495-.855 2.368-.8.096.007.193.01.291.01ZM5 16a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" clip-rule="evenodd"/><path d="M14.5 11.5c.173 0 .345-.007.514-.022l3.754 3.754a2.5 2.5 0 0 1-3.536 3.536l-4.41-4.41 2.172-2.607c.052-.063.147-.138.342-.196.202-.06.469-.087.777-.067.128.008.257.012.387.012ZM6 4.586l2.33 2.33a.452.452 0 0 1-.08.09L6.8 8.214 4.586 6H3.309a.5.5 0 0 1-.447-.276l-1.7-3.402a.5.5 0 0 1 .093-.577l.49-.49a.5.5 0 0 1 .577-.094l3.402 1.7A.5.5 0 0 1 6 3.31v1.277Z"/></svg>`;
