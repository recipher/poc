/**
 * The status page's look, shared by the Maintenance page (ADR 0048), the
 * error pages and the Shell's loading page, so they can't drift apart: its stylesheet, its frame (a top
 * bar and a column) and its heading. Strings, not components, so the Maintenance page
 * stays a whole document needing no stylesheet and no React.
 *
 * Every rule is scoped under the root class `.status-page`, tokens included,
 * so injecting the stylesheet into an App's page neither overrides
 * `globals.css` nor restyles anything around it. The theme's `.dark` and the
 * Maintenance page's `.framed` still apply from `<html>`; an error page
 * inside an App's chrome puts `.framed` on its root instead, for the same
 * left-aligned column.
 */

/**
 * `@poc/ui`'s tokens, light and `.dark` (`globals.css`, which a test checks
 * these against).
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

/**
 * Tailwind's amber and red, for the accent and its pill: 500, 100 and 800 in
 * light; 400, 950 and 200 in dark.
 */
const accents = {
  light: {
    amber: "oklch(0.769 0.188 70.08)",
    "amber-background": "oklch(0.962 0.059 95.617)",
    "amber-foreground": "oklch(0.473 0.137 46.201)",
    red: "oklch(0.637 0.237 25.331)",
    "red-background": "oklch(0.936 0.032 17.717)",
    "red-foreground": "oklch(0.444 0.177 26.899)",
  },
  dark: {
    amber: "oklch(0.828 0.189 84.429)",
    "amber-background": "oklch(0.279 0.077 45.635)",
    "amber-foreground": "oklch(0.924 0.12 95.746)",
    red: "oklch(0.704 0.191 22.216)",
    "red-background": "oklch(0.258 0.092 26.042)",
    "red-foreground": "oklch(0.885 0.062 18.334)",
  },
};

/**
 * The status page heading's type, which an App header's heading takes too
 * (`AppHeader`), so the loaded App's heading is the loading and error pages'.
 */
export const statusHeadingType = {
  fontSize: "1.75rem",
  lineHeight: "1.2",
  fontWeight: "600",
  letterSpacing: "-0.02em",
} as const;

/**
 * How far the framed status page's heading sits in from the top and left of
 * its frame, as an App header's heading does; also the status page column's
 * padding.
 */
export const statusHeadingInset = "1.5rem";

/**
 * The status page heading row's padding, which an App header's heading row
 * takes too (`AppHeader`): the inset above and to each side, and below, to
 * the line, its end.
 */
export const statusHeadingPadding = {
  top: statusHeadingInset,
  inline: statusHeadingInset,
  bottom: "1rem",
} as const;

function variables(values: Record<string, string>) {
  return Object.entries(values)
    .map(([name, value]) => `--${name}:${value}`)
    .join(";");
}

/**
 * The status page's stylesheet, every rule under `.status-page`: the root
 * (`<body>` for the Maintenance page) and everything in it.
 */
export const statusPageStyles = `
.status-page{${variables({ ...tokens.light, ...accents.light })};--radius:0.625rem}
.dark .status-page{${variables({ ...tokens.dark, ...accents.dark })}}
.status-page,.status-page *{box-sizing:border-box}
.status-page{margin:0;background:var(--background);color:var(--foreground);font-family:"Inter Variable",ui-sans-serif,system-ui,sans-serif;line-height:1.5;-webkit-font-smoothing:antialiased}
.status-page .top{display:flex;align-items:center;gap:.5rem;padding:1rem 1.5rem;border-bottom:1px solid var(--border);font-weight:600;font-size:.9375rem}
.status-page .top span{color:var(--muted-foreground);font-weight:400}
.status-page .top svg{width:1.25rem;height:1.25rem;flex:none}
.status-page .column{max-width:44rem;margin:0 auto;padding:2.5rem ${statusHeadingInset}}
.status-page .head{padding:${statusHeadingPadding.top} ${statusHeadingPadding.inline} ${statusHeadingPadding.bottom};border-bottom:1px solid var(--border)}
.status-page .head h1{max-width:41rem;margin:0}
.status-page h1{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin:0 0 2rem;font-size:${statusHeadingType.fontSize};line-height:${statusHeadingType.lineHeight};font-weight:${statusHeadingType.fontWeight};letter-spacing:${statusHeadingType.letterSpacing}}
.status-page .pill{display:inline-flex;align-items:center;gap:.5rem;padding:.25rem .75rem;border-radius:999px;background:var(--amber-background);color:var(--amber-foreground);font-size:.8125rem;font-weight:500;letter-spacing:0}
.status-page .dot{width:.5rem;height:.5rem;border-radius:999px;background:var(--amber);animation:status-page-pulse 2s infinite}
@keyframes status-page-pulse{50%{opacity:.35}}
.status-page .pill.neutral{background:var(--muted);color:var(--muted-foreground)}
.status-page .pill.neutral .dot{background:var(--muted-foreground);animation:none}
.status-page .pill.loading{background:var(--muted);color:var(--muted-foreground)}
.status-page .pill.loading .dot{background:var(--muted-foreground);animation-duration:1.2s}
.status-page .pill.red{background:var(--red-background);color:var(--red-foreground)}
.status-page .pill.red .dot{background:var(--red);animation:none}
.status-page .sentence{margin:0}
.status-page .links{display:flex;align-items:center;gap:1.5rem;flex-wrap:wrap;margin:1.5rem 0 0;font-size:.875rem}
.status-page .links a,.status-page .links button{padding:0;border:0;background:none;color:var(--foreground);font:inherit;font-weight:500;text-decoration:underline;text-decoration-color:var(--border);text-underline-offset:.25rem;cursor:pointer}
.status-page .links a:hover,.status-page .links button:hover{text-decoration-color:currentColor}
.status-page .stack{margin:2rem 0 0;padding:1rem;overflow-x:auto;border-radius:var(--radius);background:var(--muted);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.75rem;line-height:1.6;white-space:pre}
.status-page .track{height:.5rem;border-radius:999px;background:var(--muted);overflow:hidden}
.status-page .fill{height:100%;background:var(--amber);border-radius:inherit;transition:width 1s linear}
.status-page .ends{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-top:.5rem;font-size:.8125rem;color:var(--muted-foreground)}
.status-page .ends time{color:var(--foreground);font-weight:500}
.status-page section{margin-top:2.5rem}
.status-page h2{margin:0 0 1rem;font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--muted-foreground)}
.status-page .updates{list-style:none;margin:0;padding:0;border-left:2px solid var(--border)}
.status-page .updates li{position:relative;padding:0 0 1.25rem 1.25rem}
.status-page .updates li::before{content:"";position:absolute;left:-.4375rem;top:.375rem;width:.75rem;height:.75rem;border-radius:999px;background:var(--background);border:2px solid var(--amber)}
.status-page .updates time{display:block;font-size:.8125rem;color:var(--muted-foreground)}
.status-page .updates p{margin:.125rem 0 0}
.status-page .apps{list-style:none;margin:0;padding:0;font-size:.875rem}
.status-page .apps li{display:flex;justify-content:space-between;gap:1rem;padding:.625rem 0;border-bottom:1px solid var(--border)}
.status-page .state{color:var(--amber-foreground)}
.status-page .elsewhere,.status-page .note{margin:2rem 0 0;padding:.75rem 1rem;border-radius:var(--radius);background:var(--muted);font-size:.875rem}
.status-page .elsewhere{display:none}
.status-page footer{margin-top:2.5rem;font-size:.8125rem;color:var(--muted-foreground)}
.status-page footer[hidden]{display:none}
.framed .status-page .top{display:none}
.framed .status-page .column,.status-page.framed .column{margin:0;padding-top:${statusHeadingInset}}
.framed .status-page .elsewhere{display:block}
@media (prefers-reduced-motion:reduce){.status-page .dot{animation:none}.status-page .fill{transition:none}}
`;

/** The status page's top bar: `label`, then `/ detail` in muted text. */
export interface StatusTopBar {
  label: string;
  detail?: string;
  /** An inline SVG before the label, as markup. */
  icon?: string;
}

/**
 * The status page's frame, to go inside its `.status-page` root: the top bar
 * when given, then `content` (markup) in the column. `heading`, given, goes
 * above the column in a row of its own the frame's full width, closed by a
 * 1px line where an App header's line is: for a framed status page (an App's
 * loading and error pages), never one with the top bar.
 */
export function statusPageFrame({
  top,
  heading,
  content,
}: {
  top?: StatusTopBar;
  heading?: string;
  content: string;
}): string {
  const head =
    heading === undefined ? "" : `<div class="head">${heading}</div>\n`;
  return `${top ? topBar(top) : ""}${head}<div class="column">
${content}
</div>`;
}

/**
 * The status page's heading: `name` (an App's label, or "Pock") with a pill
 * saying its state, amber unless `tone` says otherwise (`loading` is neutral,
 * its dot pulsing). Its accessible name
 * is `label`, which says the state too where the pill matters to it ("Worker
 * is under maintenance"), or only `name` by default.
 */
export function statusPageHeading({
  name,
  pill,
  tone,
  label = name,
}: {
  name: string;
  pill: string;
  tone?: "neutral" | "red" | "loading";
  label?: string;
}): string {
  const pillClass = tone ? `pill ${tone}` : "pill";
  return `<h1 aria-label="${escapeHtml(label)}"><span>${escapeHtml(name)}</span> <span class="${pillClass}"><span class="dot"></span>${escapeHtml(pill)}</span></h1>`;
}

function topBar({ label, detail, icon }: StatusTopBar) {
  const after =
    detail === undefined ? "" : ` <span>/ ${escapeHtml(detail)}</span>`;
  return `<header class="top">${icon ? `${icon} ` : ""}${escapeHtml(label)}${after}</header>\n`;
}

/** `text` made safe to put in markup, in text or a quoted attribute. */
export function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
