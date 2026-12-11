import { findApp } from "./apps";

/**
 * The maintenance page (ADR 0048): what every request to an App under
 * Maintenance, or to the Shell while the whole suite is, gets with its 503.
 * A whole document as a string, plain and server-rendered, needing no User
 * and no stylesheet, since `@poc/auth`'s middleware answers with it before
 * sign-in. It names the App `slug`, or the whole suite without one, and
 * shows the entry's `message` and `until` when given: `until` in UTC, which
 * a one-line inline script rewrites in the browser's time zone, the server
 * knowing no User's. The only Content-Security-Policy on its responses is
 * `frame-ancestors`, which lets the script run. With `local`, it says that
 * `POC_MAINTENANCE` on the server shut it, which `npm run maintenance`
 * can't change: that's only ever set in Isolation, e2e and tests.
 */
export function maintenancePage({
  slug,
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
  const name = (slug && findApp(slug)?.label) ?? "Pock";
  const heading = `${name} is under maintenance`;
  const back = until === undefined ? undefined : new Date(until);
  const expected =
    back && !Number.isNaN(back.getTime())
      ? `<p>Expected back by <time datetime="${back.toISOString()}">${escape(utc(back))}</time>.</p>`
      : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escape(heading)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:4rem 1rem;line-height:1.5}h1{font-size:1.5rem}</style>
</head>
<body>
<main>
<h1>${escape(heading)}</h1>
<p>${escape(message ?? "It’s shut while work is done on it. Try again later.")}</p>
${expected}
${local ? `<p><small><code>POC_MAINTENANCE</code> on this server shut it, so <code>npm run maintenance</code> can’t reopen it: restart the server without <code>POC_MAINTENANCE</code>.</small></p>` : ""}
</main>
${expected && `<script>${localTimes}</script>`}
</body>
</html>`;
}

/**
 * Rewrites each `<time datetime>` in the browser's locale and time zone,
 * naming the zone, as "1 January 2099 at 09:30 GMT+9".
 */
const localTimes = `for (const time of document.querySelectorAll("time[datetime]")) time.textContent = new Date(time.getAttribute("datetime")).toLocaleString(undefined, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });`;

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
