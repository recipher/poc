// PROTOTYPE, throwaway (#1630): WCAG contrast and distance between category colours, from what's drawn.
type RGB = [number, number, number];
const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;

/** Paints the colours over white in order, so translucent ones composite as on the page. */
function paint(colours: string[]): RGB {
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1, 1);
  for (const c of colours) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r!, g!, b!];
}
const linear = (c: RGB) => c.map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as RGB;
const luminance = (c: RGB) => { const [r, g, b] = linear(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

export function contrast(el: HTMLElement) {
  const under: string[] = [];
  for (let e: HTMLElement | null = el; e; e = e.parentElement) under.unshift(getComputedStyle(e).backgroundColor);
  const a = luminance(paint(under)), b = luminance(paint([...under, getComputedStyle(el).color]));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Machado et al. 2009, full severity, on linear RGB.
const sight: Record<string, number[][]> = {
  "typical sight": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};
function oklab([r, g, b]: RGB): RGB {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function categoryReport(root: HTMLElement) {
  const dots = [...root.querySelectorAll<HTMLElement>("[data-category]")];
  const colours = dots.map((d) => linear(paint([getComputedStyle(d).backgroundColor])));
  const bg = luminance(paint([getComputedStyle(root).backgroundColor]));
  const lines = Object.entries(sight).map(([name, m]) => {
    const labs = colours.map((c) => oklab(m.map((row) => Math.max(0, Math.min(1, row[0]! * c[0] + row[1]! * c[1] + row[2]! * c[2]))) as RGB));
    let closest = { d: 9, pair: "" };
    labs.forEach((a, i) => labs.slice(0, i).forEach((b, j) => {
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (d < closest.d) closest = { d, pair: `${j + 1} and ${i + 1}` };
    }));
    return `Closest categories, ${name}: ${closest.pair}, ${(closest.d * 100).toFixed(0)} apart (OKLab × 100)`;
  });
  const against = colours.map((c) => { const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05); });
  lines.push(`Categories against the page: ${against.map((r, i) => `${i + 1}: ${r.toFixed(1)}`).join(", ")} (3 is the minimum for a graphic)`);
  return lines;
}
