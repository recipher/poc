import { chromium } from "playwright";
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1700, height: 1000 } });
p.on("pageerror", (e) => console.log("ERR", e.message)); p.on("console", (m) => m.type() === "error" && console.log("ERR", m.text()));
for (const v of process.argv[3]?.split(",") ?? ["today", "A", "B", "C"]) {
  await p.goto(`http://localhost:5199/?variant=${v}&theme=both`); await p.waitForSelector("[data-ratio]"); await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/${v}.png`, fullPage: true });
  for (const t of ["light", "dark"]) console.log(v, t, (await p.locator(`[data-panel=${t}] [data-ratio]`).allInnerTexts()).map((x) => x.replace(/\n/g, " ")).filter((x) => /FAILS/.test(x)).join(" | ") || "all pass", "\n   ", (await p.locator(`[data-panel=${t}] [data-cats] li`).allInnerTexts()).join("\n    "));
}
await b.close();
