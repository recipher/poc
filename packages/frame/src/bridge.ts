import {
  locationType,
  navigatePatterns,
  navigateType,
  signInRequiredType,
  signInUrlPrefix,
  signOutRequiredType,
} from "./message";
import { shellParam } from "./shell";

export interface BridgeOptions {
  /** The shell's origin, e.g. `https://platform.poc.qa.testglobal.net`. */
  shellOrigin: string;
  /** The app's slug in the shell, e.g. `worker` for `/worker/*`. */
  slug: string;
  /**
   * Auth0's sign-out for the shell's client, where the bridge sends its
   * window to finish an abandoned sign-out (ADR 0005).
   */
  signOutUrl?: string;
  /**
   * Every App's slug in the Shell, this one's included: the Apps a link may
   * leave the Bridge for. Each App passes `@poc/chrome`'s `apps`' slugs,
   * which keeps `@poc/frame` from depending on `@poc/chrome`.
   */
  appSlugs: readonly string[];
}

interface BridgeArgs extends BridgeOptions {
  param: string;
  messageType: string;
  signInRequiredType: string;
  signInUrlPrefix: string;
  signOutRequiredType: string;
  navigateType: string;
  navigatePatterns: typeof navigatePatterns;
}

// Coverage can't see `bridge` run: its tests run it as the browser does,
// from `bridgeDocument`'s script, which v8 counts as a script of its own.
/* v8 ignore start */
/**
 * Turns the current document into the bridge: a full-window frame of the shell
 * at this app's location, whose address bar and title follow the app as the
 * shell relays them. Runs in the browser from an inline script, serialised with
 * `toString`, so it must not refer to anything outside itself.
 */
function bridge(args: BridgeArgs) {
  const { pathname, search, hash } = window.location;
  const path = pathname === "/" ? "" : pathname;
  const src = new URL(`/${args.slug}${path}${search}`, args.shellOrigin);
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

  /** A top-level sign-in at `origin`, coming back to an Own URL. */
  function signIn(origin: string, path: string, search: string) {
    const returnTo = window.location.origin + path + search;
    window.location.assign(
      origin + args.signInUrlPrefix + encodeURIComponent(returnTo),
    );
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== args.shellOrigin) return;
    if (event.source !== frame.contentWindow) return;
    const message = event.data;
    if (!message) return;

    if (message.type === args.messageType) {
      history.replaceState(
        null,
        "",
        message.path + message.search + message.hash,
      );
      if (message.title) document.title = message.title;
      return;
    }

    if (
      message.type === args.signInRequiredType &&
      typeof message.path === "string" &&
      typeof message.search === "string"
    ) {
      // The app's silent sign-in failed, passed up by the bridged shell: sign
      // in here, as the app, on its own origin.
      if (message.client === "app") {
        signIn("", message.path, message.search);
      }
      // The bridged shell's own failed: sign in as the shell, coming back to
      // the Own URL for the shell's path.
      if (message.client === "shell") {
        const prefix = "/" + args.slug;
        const rest = message.path.slice(prefix.length);
        const path =
          message.path.startsWith(prefix) && (!rest || rest[0] === "/")
            ? rest || "/"
            : "/";
        const params = new URLSearchParams(message.search);
        params.delete(args.param);
        const search = params.toString();
        signIn(args.shellOrigin, path, search ? "?" + search : "");
      }
    }

    // The app followed a link to another App, passed up by the bridged
    // shell: leave for the target's Shell URL, so the Bridge doesn't keep
    // showing this App. Only to an App the Shell has, at a well-formed path
    // on the Shell's origin, as the Shell checks too.
    if (message.type === args.navigateType) {
      const patterns = args.navigatePatterns;
      if (
        typeof message.slug !== "string" ||
        !args.appSlugs.includes(message.slug) ||
        typeof message.path !== "string" ||
        !new RegExp(patterns.path).test(message.path) ||
        typeof message.search !== "string" ||
        !new RegExp(patterns.search).test(message.search) ||
        typeof message.hash !== "string" ||
        !new RegExp(patterns.hash).test(message.hash)
      ) {
        return;
      }
      const path = message.path === "/" ? "" : message.path;
      const target = new URL(
        "/" + message.slug + path + message.search + message.hash,
        args.shellOrigin,
      );
      if (target.origin === args.shellOrigin) {
        window.location.assign(target.href);
      }
      return;
    }

    // An app's callback found its Session signed out, passed up by the
    // bridged shell, or the bridged shell's own callback did: finish the
    // sign-out at Auth0 (ADR 0005).
    if (message.type === args.signOutRequiredType && args.signOutUrl) {
      window.location.assign(args.signOutUrl);
    }
  });
}
/* v8 ignore stop */

function bridgeCall(options: BridgeOptions) {
  const args: BridgeArgs = {
    shellOrigin: options.shellOrigin,
    slug: options.slug,
    signOutUrl: options.signOutUrl,
    param: shellParam,
    messageType: locationType,
    signInRequiredType,
    signInUrlPrefix,
    signOutRequiredType,
    navigateType,
    navigatePatterns,
    appSlugs: options.appSlugs,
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
