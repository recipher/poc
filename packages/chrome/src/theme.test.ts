import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readTheme, themeScript } from "./theme";

describe("readTheme", () => {
  it("has no choice without a theme cookie", () => {
    expect(readTheme(null)).toBeUndefined();
    expect(readTheme("sidebar_state=true")).toBeUndefined();
  });

  it("reads the chosen theme", () => {
    expect(readTheme("theme=dark")).toBe("dark");
    expect(readTheme("sidebar_state=true; theme=light")).toBe("light");
  });

  it("ignores anything but light or dark", () => {
    expect(readTheme("theme=purple")).toBeUndefined();
    expect(readTheme("mytheme=dark")).toBeUndefined();
  });
});

/** A stand-in for the system's `prefers-color-scheme`, which can change. */
function system(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  };
  const matchMedia = window.matchMedia;
  window.matchMedia = vi.fn(() => query as unknown as MediaQueryList);
  return {
    listeners,
    change(to: boolean) {
      dark = to;
      for (const listener of listeners) listener();
    },
    restore() {
      window.matchMedia = matchMedia;
    },
  };
}

const html = document.documentElement;

function runScript() {
  // The script as the browser runs it: a plain string in `<head>`.
  new Function(themeScript)();
}

function setCookie(value: string) {
  document.cookie = value;
}

describe("the head script", () => {
  let media: ReturnType<typeof system>;
  const added: [string, EventListenerOrEventListenerObject][] = [];

  beforeEach(() => {
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, "addEventListener").mockImplementation(
      (type, listener, options) => {
        added.push([type, listener as EventListenerOrEventListenerObject]);
        add(type, listener, options);
      },
    );
  });

  afterEach(() => {
    for (const [type, listener] of added.splice(0)) {
      document.removeEventListener(type, listener);
    }
    vi.restoreAllMocks();
    media.restore();
    setCookie("theme=; Max-Age=0; Path=/");
    html.className = "";
    html.style.colorScheme = "";
  });

  it("shows the chosen theme from the cookie, whatever the system", () => {
    media = system(false);
    setCookie("theme=dark; Path=/");

    runScript();

    expect(html).toHaveClass("dark");
    expect(html.style.colorScheme).toBe("dark");
  });

  it("follows the system without a choice, and when the system changes", () => {
    media = system(true);

    runScript();
    expect(html).toHaveClass("dark");
    expect(html.style.colorScheme).toBe("dark");

    media.change(false);
    expect(html).not.toHaveClass("dark");
    expect(html.style.colorScheme).toBe("light");
  });

  it("catches up with a choice made in another tab when looked at again", () => {
    media = system(false);
    runScript();
    expect(html).not.toHaveClass("dark");

    setCookie("theme=dark; Path=/");
    document.dispatchEvent(new Event("visibilitychange"));

    expect(html).toHaveClass("dark");
  });

  it("in a frame, applies the theme once and listens for nothing", () => {
    media = system(true);
    vi.spyOn(window, "parent", "get").mockReturnValue({} as Window);

    runScript();

    expect(html).toHaveClass("dark");
    expect(media.listeners.size).toBe(0);
    expect(added).toEqual([]);
  });
});
