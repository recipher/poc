import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
p.on("pageerror", (e) => console.log("ERR", e.message));
p.on("console", (m) => m.type() === "error" && console.log("console", m.text().slice(0, 300)));
const url = (v, w, l = 2) => `http://localhost:5997/prototype-harness/index.html?variant=${v}&world=${w}&layer=${l}`;
const shot = (n, full = false) => p.screenshot({ path: `${out}/${n}.png`, fullPage: full });
const row = (name) => p.getByRole("row").filter({ has: p.getByRole("rowheader", { name, exact: true }).or(p.locator("th", { hasText: name })) }).first().getByRole("button");
for (const v of ["A", "B", "C"]) {
  for (const w of ["es", "nl", "gb"]) { await p.goto(url(v, w)); await p.waitForSelector("table"); await shot(`${v}-${w}-grid`, true); }
  await p.goto(url(v, "es")); await row(v === "B" ? "Cases" : "Family and personal leave").click(); await p.waitForTimeout(300); await shot(`${v}-es-dialog`);
  await p.goto(url(v, "nl")); await row("Short-term care leave").click(); await p.waitForTimeout(300); await shot(`${v}-nl-dialog`);
}
await b.close();
