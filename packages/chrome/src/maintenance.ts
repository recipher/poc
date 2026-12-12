import { apps, findApp } from "./apps";
import {
  escapeHtml as escape,
  statusPageFrame,
  statusPageStyles,
} from "./status-page";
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
<style>${statusPageStyles}</style>
</head>
<body class="status-page">
${statusPageFrame({
  top: { label: "Pock", detail: "Status", icon: wrench },
  content: `<main>
<h1 aria-label="${escape(heading)}"><span>${escape(name)}</span> <span class="pill"><span class="dot"></span>Under maintenance</span></h1>
${progress(started, back)}
<section aria-labelledby="updates">
<h2 id="updates">Updates</h2>
<ol aria-labelledby="updates" class="updates"><li>${started ? time(started) : ""}<p>${escape(message ?? "Closed until maintenance work is completed.")}</p></li></ol>
</section>
${app ? "" : appList()}
${app ? `<p class="elsewhere">The rest of Pock is still open — pick another App from the menu.</p>` : ""}
${local ? `<p class="note"><code>POC_MAINTENANCE</code> on this server shut it, so <code>npm run maintenance</code> can’t reopen it: restart the server without <code>POC_MAINTENANCE</code>.</p>` : ""}
</main>
<footer hidden>This page checks again every minute and opens ${escape(name)} when it’s back. Next check in <span data-next>60</span> s.</footer>`,
})}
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

/** Heroicons' 20/solid wrench-screwdriver. */
const wrench = `<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" width="20" height="20"><path fill-rule="evenodd" d="M14.5 10a4.5 4.5 0 0 0 4.284-5.882c-.105-.324-.51-.391-.752-.15L15.34 6.66a.454.454 0 0 1-.493.11 3.01 3.01 0 0 1-1.618-1.616.455.455 0 0 1 .11-.494l2.694-2.692c.24-.241.174-.647-.15-.752a4.5 4.5 0 0 0-5.873 4.575c.055.873-.128 1.808-.8 2.368l-7.23 6.024a2.724 2.724 0 1 0 3.837 3.837l6.024-7.23c.56-.672 1.495-.855 2.368-.8.096.007.193.01.291.01ZM5 16a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" clip-rule="evenodd"/><path d="M14.5 11.5c.173 0 .345-.007.514-.022l3.754 3.754a2.5 2.5 0 0 1-3.536 3.536l-4.41-4.41 2.172-2.607c.052-.063.147-.138.342-.196.202-.06.469-.087.777-.067.128.008.257.012.387.012ZM6 4.586l2.33 2.33a.452.452 0 0 1-.08.09L6.8 8.214 4.586 6H3.309a.5.5 0 0 1-.447-.276l-1.7-3.402a.5.5 0 0 1 .093-.577l.49-.49a.5.5 0 0 1 .577-.094l3.402 1.7A.5.5 0 0 1 6 3.31v1.277Z"/></svg>`;
