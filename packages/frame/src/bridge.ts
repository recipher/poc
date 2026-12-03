import { locationType } from "./message";
import { shellParam } from "./shell";

export interface BridgeOptions {
  /** The shell's origin, e.g. `https://poc-platform.qa.testglobal.net`. */
  platformOrigin: string;
  /** The app's slug in the shell, e.g. `worker` for `/worker/*`. */
  slug: string;
}

interface BridgeArgs extends BridgeOptions {
  param: string;
  messageType: string;
}

/**
 * Turns the current document into the bridge: a full-window frame of the shell
 * at this app's location, whose address bar and title follow the app as the
 * shell relays them. Runs in the browser from an inline script, serialised with
 * `toString`, so it must not refer to anything outside itself.
 */
function bridge(args: BridgeArgs) {
  const { pathname, search, hash } = window.location;
  const path = pathname === "/" ? "" : pathname;
  const src = new URL(`/${args.slug}${path}${search}`, args.platformOrigin);
  src.searchParams.set(args.param, "bridge");
  src.hash = hash;

  const head = document.createElement("head");
  const charset = document.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  const viewport = document.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  const style = document.createElement("style");
  // The theme's --background (packages/ui/src/styles/globals.css), so the
  // page doesn't flash while the shell loads.
  style.textContent =
    "html,body{margin:0;height:100%;background:oklch(1 0 0)}" +
    "iframe{display:block;width:100%;height:100%;border:0}";
  head.append(charset, viewport, style);

  const body = document.createElement("body");
  const frame = document.createElement("iframe");
  frame.title = document.title || args.slug;
  frame.src = src.href;
  body.append(frame);

  document.documentElement.replaceChildren(head, body);

  window.addEventListener("message", (event) => {
    if (event.origin !== args.platformOrigin) return;
    if (event.source !== frame.contentWindow) return;
    const message = event.data;
    if (!message || message.type !== args.messageType) return;
    history.replaceState(
      null,
      "",
      message.path + message.search + message.hash,
    );
    if (message.title) document.title = message.title;
  });
}

function bridgeCall(options: BridgeOptions) {
  const args: BridgeArgs = {
    platformOrigin: options.platformOrigin,
    slug: options.slug,
    param: shellParam,
    messageType: locationType,
  };
  // Escapes `<` so nothing in the arguments can close the script element.
  const json = JSON.stringify(args).replace(/</g, "\\u003c");
  return `(${bridge.toString()})(${json});`;
}

/** The bridge page the server sends for a top-level load of an app. */
export function bridgeDocument(options: BridgeOptions): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><script>${bridgeCall(options)}</script></body></html>`;
}

/**
 * For the app's `<head>`, straight after its meta tags: the fallback for when
 * the server couldn't tell the load was top-level, because the browser sent no
 * `Sec-Fetch-Dest`. Stops the app loading and becomes the bridge instead.
 * Each app needs a catch-all route so that its middleware and root loader, and
 * so this script, also run for paths it has no page for.
 */
export function bridgeFallbackScript(options: BridgeOptions): string {
  return `if (window.top === window.self) { window.stop(); ${bridgeCall(options)} }`;
}
