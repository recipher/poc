import { chromium } from "playwright";
const out = process.argv[2];
const b = await chromium.launch();
const only = process.argv[3]?.split(",");
const jobs = ["A", "B", "C", "D"].flatMap((v) => [["accounts", "list"], ["runs", "list"], ["runs", "record"], ["team", "list"], ["runs", "no-match"], ["accounts", "nothing"], ["accounts", "failed"], ["team", "not-found"]].map(([page, state]) => ({ v, page, state, name: `${v}-${page}-${state}` }))).filter((j) => !only || only.includes(j.name));
await Promise.all(Array.from({ length: 2 }, async () => {
  const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  p.on("pageerror", (e) => console.log("ERR", e.message)); p.on("console", (m) => m.type() === "error" && console.log("ERR", m.text()));
  for (let j; (j = jobs.shift()); ) {
    await p.goto(`http://localhost:5201/?variant=${j.v}&page=${j.page}&state=${j.state}&width=both&theme=${j.state === "record" ? "dark" : "light"}`);
    for (const f of ["wide", "phone"]) await p.frameLocator(`[data-width=${f}]`).locator("h1").waitFor({ timeout: 45000 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/${j.name}.png` });
  }
}));
await b.close();
