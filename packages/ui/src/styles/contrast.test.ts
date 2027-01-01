import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The contrast that axe, over the gallery's examples, can't measure, as it
 * only measures text: worked out from `globals.css`'s own values. 3 is WCAG
 * 2.2 AA's least for a focus mark or a control's edge, and 4.5 for text.
 */
const css = readFileSync(resolve(import.meta.dirname, "globals.css"), "utf8");

function declared(selector: string) {
  const start = css.indexOf(`\n${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name!,
      value!,
    ]),
  );
}

const light = declared(":root");
const themes = { light, dark: { ...light, ...declared(".dark") } };

type Rgb = readonly [number, number, number];

/** An `oklch()` colour as sRGB, each channel 0 to 1, by CSS Color 4's sums. */
function rgb(lightness: number, chroma: number, hue: number): Rgb {
  const angle = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channel = (linear: number) => {
    const value = Math.min(1, Math.max(0, linear));
    return value <= 0.0031308
      ? 12.92 * value
      : 1.055 * value ** (1 / 2.4) - 0.055;
  };
  return [
    channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function luminance(colour: Rgb) {
  const [r, g, b] = colour.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(one: Rgb, other: Rgb) {
  const [dark, pale] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (pale! + 0.05) / (dark! + 0.05);
}

describe.each(["light", "dark"] as const)("the %s theme", (theme) => {
  const colour = (name: string): Rgb => {
    const value = themes[theme][name] ?? `no --${name}`;
    const alias = /^var\(--([\w-]+)\)$/.exec(value);
    if (alias) return colour(alias[1]!);
    const parts = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value);
    if (!parts) throw new Error(`Can’t read ${value}`);
    return rgb(Number(parts[1]), Number(parts[2]), Number(parts[3]));
  };
  const blend = (name: string, surface: string, opacity: number): Rgb => {
    const under = colour(surface);
    return colour(name).map(
      (value, at) => value * opacity + under[at]! * (1 - opacity),
    ) as [number, number, number];
  };
  /** How `name`, at `opacity`, stands out from the `surface` under it. */
  const contrast = (name: string, surface: string, opacity = 1) =>
    ratio(blend(name, surface, opacity), colour(surface));

  const surfaces = ["background", "card", "popover", "muted", "sidebar"];

  it.each(surfaces)("shows the focus mark on %s", (surface) => {
    expect(contrast("ring", surface)).toBeGreaterThanOrEqual(3);
    // Its soft part, `ring-ring/50`: some parts have no more than that.
    expect(contrast("ring", surface, 0.5)).toBeGreaterThanOrEqual(3);
  });

  it("shows the focus mark in the sidebar", () => {
    for (const surface of ["sidebar", "sidebar-accent"])
      expect(contrast("sidebar-ring", surface)).toBeGreaterThanOrEqual(3);
  });

  it.each(surfaces)("shows what’s invalid on %s, focused or not", (surface) => {
    expect(contrast("critical-mark", surface)).toBeGreaterThanOrEqual(3);
    // `ring-critical-mark/80`, around an invalid control with focus.
    expect(contrast("critical-mark", surface, 0.8)).toBeGreaterThanOrEqual(3);
  });

  it.each(surfaces)("has muted text that can be read on %s", (surface) => {
    expect(contrast("muted-foreground", surface)).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the mark on the row that's open in a list", () => {
    for (const surface of ["background", "muted"])
      expect(contrast("primary", surface)).toBeGreaterThanOrEqual(3);
  });

  // `highlight-mark`: it's the colour of the item's text, on each fill.
  it.each([
    ["accent-foreground", "accent"],
    ["foreground", "muted"],
    ["critical-text", "critical-fill"],
  ])("shows the mark on a highlighted item, %s on %s", (mark, fill) => {
    for (const surface of ["popover", fill])
      expect(contrast(mark, surface)).toBeGreaterThanOrEqual(3);
  });

  it("shows the focus ring of the chosen time against its own fill", () => {
    // Drawn on the popover, which it's measured against above.
    expect(
      ratio(blend("ring", "popover", 0.5), colour("primary")),
    ).toBeGreaterThanOrEqual(3);
  });

  // Axe can't measure text on a Closure's stripes.
  it("has a date that can be read on every kind of day", () => {
    for (const surface of ["background", "muted", "hatch"])
      expect(contrast("foreground", surface)).toBeGreaterThanOrEqual(4.5);
  });
});

it("works a contrast out as WCAG does", () => {
  const white = rgb(1, 0, 0);
  expect(ratio(white, rgb(0, 0, 0))).toBeCloseTo(21, 5);
  // The palest grey that passes on white.
  expect(ratio(white, [118 / 255, 118 / 255, 118 / 255])).toBeCloseTo(4.54, 2);
  // Pure red in oklch.
  expect(ratio(white, rgb(0.62796, 0.25768, 29.2339))).toBeCloseTo(4, 1);
});
