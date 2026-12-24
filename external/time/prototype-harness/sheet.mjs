import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [, , out, name, ...files] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1800, height: 1300 } });
await p.setContent(
  `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${files.map((f) => `<img style="width:100%;border:1px solid #000" src="data:image/png;base64,${readFileSync(`${out}/${f}.png`).toString("base64")}">`).join("")}</div>`,
);
await p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
await b.close();
