import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { statusPageFrame, statusPageStyles } from "./status-page";

/** Every selector in `css`'s style rules, `@media` blocks included. */
function selectors(css: string) {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  const found: string[] = [];
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        found.push(...rule.selectorText.split(",").map((s) => s.trim()));
      } else if (rule instanceof CSSMediaRule) {
        walk(rule.cssRules);
      }
    }
  };
  walk(style.sheet!.cssRules);
  style.remove();
  return found;
}

describe("the status page's stylesheet", () => {
  it("applies nothing outside the status page's root class", () => {
    const all = selectors(statusPageStyles);

    expect(all.length).toBeGreaterThan(20);
    for (const selector of all) {
      // Rooted at `.status-page`, or descending from it under `<html>`'s
      // `.dark` or `.framed`: never `h1 .status-page` or `.status-page, h1`.
      expect(selector).toMatch(
        /^(?:(?:html)?\.(?:dark|framed) )?\.status-page(?:$|[\s:>~+.[])/,
      );
    }
  });

  it("styles the root and what's inside it, but not the page around it", () => {
    document.body.innerHTML = `<style>${statusPageStyles}</style>
<h1>Outside</h1><div class="status-page"><h1>Inside</h1></div>`;

    const [outside, inside] = screen.getAllByRole("heading", { level: 1 });
    expect(getComputedStyle(outside!).fontWeight).not.toBe("600");
    expect(getComputedStyle(inside!).fontWeight).toBe("600");
  });
});

/** The custom properties `selector`'s block in `css` sets, by name. */
function properties(css: string, selector: string) {
  const start = css.indexOf(`${selector} {`) + selector.length + 2;
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );
}

/** The custom properties the status page sets for `selector`, by name. */
function statusProperties(selector: string) {
  const style = document.createElement("style");
  style.textContent = statusPageStyles;
  document.head.append(style);
  const rule = [...style.sheet!.cssRules].find(
    (rule): rule is CSSStyleRule =>
      rule instanceof CSSStyleRule && rule.selectorText === selector,
  );
  style.remove();
  const values: Record<string, string> = {};
  for (const name of rule ? [...rule.style] : []) {
    if (name.startsWith("--")) {
      values[name.slice(2)] = rule!.style.getPropertyValue(name).trim();
    }
  }
  return values;
}

describe("the status page's theme", () => {
  const globals = readFileSync(
    resolve(import.meta.dirname, "../../ui/src/styles/globals.css"),
    "utf8",
  );

  it("has @poc/ui's light and dark tokens", () => {
    const light = properties(globals, ":root");
    const dark = properties(globals, ".dark");
    const ours = statusProperties(".status-page");
    const oursDark = statusProperties(".dark .status-page");

    for (const name of [
      "background",
      "foreground",
      "muted",
      "muted-foreground",
      "border",
    ]) {
      expect(ours[name]).toBe(light[name]);
      expect(oursDark[name]).toBe(dark[name]);
    }
  });

  it("has Tailwind's amber and red, light and dark", () => {
    expect(statusProperties(".status-page")).toMatchObject({
      amber: "oklch(0.769 0.188 70.08)",
      red: "oklch(0.637 0.237 25.331)",
      "red-background": "oklch(0.936 0.032 17.717)",
      "red-foreground": "oklch(0.444 0.177 26.899)",
    });
    expect(statusProperties(".dark .status-page")).toMatchObject({
      amber: "oklch(0.828 0.189 84.429)",
      red: "oklch(0.704 0.191 22.216)",
      "red-background": "oklch(0.258 0.092 26.042)",
      "red-foreground": "oklch(0.885 0.062 18.334)",
    });
  });
});

describe("the status page's frame", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("has a top bar with its label, and the content below it", () => {
    document.body.innerHTML = statusPageFrame({
      top: { label: "Pock", detail: "Status", icon: "<svg></svg>" },
      content: "<main><p>Hello</p></main>",
    });

    expect(screen.getByRole("banner")).toHaveTextContent("Pock / Status");
    expect(screen.getByRole("banner").querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("main")).toHaveTextContent("Hello");
  });

  it("has a plain label, with no icon", () => {
    document.body.innerHTML = statusPageFrame({
      top: { label: "Pock" },
      content: "<main></main>",
    });

    expect(screen.getByRole("banner")).toHaveTextContent(/^Pock$/);
    expect(screen.getByRole("banner").querySelector("svg")).toBeNull();
  });

  it("shows its label as text, never as markup", () => {
    document.body.innerHTML = statusPageFrame({
      top: { label: "<b>Pock</b>" },
      content: "",
    });

    expect(screen.getByRole("banner")).toHaveTextContent("<b>Pock</b>");
  });

  it("has no top bar without one", () => {
    document.body.innerHTML = statusPageFrame({ content: "<main></main>" });

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });
});
