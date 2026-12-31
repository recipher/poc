import { chromium } from "playwright";
const out = process.argv[2]; const b = await chromium.launch();
const go = async (q, name, act) => { const p = await b.newPage({ viewport: { width: 1600, height: 950 } }); p.on("pageerror", (e) => console.log("ERR", name, e.message)); await p.goto(`http://localhost:5201/?${q}&width=both`); const f = (w) => p.frameLocator(`[data-width=${w}]`); await f("wide").locator("h1").waitFor(); await f("phone").locator("h1").waitFor(); await act(f); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/${name}.png` }); };
await Promise.all([
  go("variant=B&page=runs", "open-B", async (f) => { for (const w of ["wide", "phone"]) { await f(w).getByRole("button", { name: /^Filter/ }).click(); await f(w).getByRole("switch", { name: "Overdue only" }).click(); await f(w).getByRole("combobox", { name: "Status" }).click(); await f(w).getByRole("option", { name: "Blocked" }).click(); } }),
  go("variant=C&page=runs", "open-C", async (f) => { await f("wide").getByRole("button", { name: "Status" }).click(); await f("wide").getByRole("button", { name: "Blocked", exact: true }).click(); await f("phone").getByRole("button", { name: /Spain Weekly/ }).first().click(); }),
]);
await b.close();
