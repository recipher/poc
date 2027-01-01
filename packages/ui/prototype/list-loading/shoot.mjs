import { chromium } from "playwright";
const out = process.argv[2], b = await chromium.launch();
const jobs = ["A", "B", "C", "D", "T"].flatMap((v) => [["open", "light"], ["next", "dark"]].map(([act, theme]) => ({ v, act, theme })));
await Promise.all(Array.from({ length: 5 }, async () => {
  const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  p.on("pageerror", (e) => console.log("ERR", e.message)); p.on("console", (m) => m.type() === "error" && console.log("ERR", m.text()));
  for (let j; (j = jobs.shift()); ) {
    await p.goto(`http://localhost:5202/?variant=${j.v}&speed=2000&theme=${j.theme}`);
    for (const f of ["wide", "phone"]) await p.frameLocator(`[data-width=${f}]`).locator("nav[aria-label=Pages]").waitFor({ timeout: 10000 });
    await p.getByRole("button", { name: j.act === "open" ? "Open the list" : "Next page" }).first().click();
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${out}/${j.v}-${j.act}.png` });
    await p.waitForTimeout(1900);
    console.log(j.v, j.act, await p.locator("[data-heard]").innerText());
  }
}));
await b.close();
