import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
await Promise.all(["A", "B", "C"].map(async (v) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.log(v, "ERR", e.message));
  const cell = (n) => p.locator("tr", { has: p.locator("th", { hasText: n }) }).last().getByRole("button");
  const d = p.getByRole("dialog");
  try {
    // Carer's leave, inherited: switch it to per Occasion with a list, add a Case, save.
    await p.goto(`http://localhost:5997/prototype-harness/index.html?variant=${v}&world=gb&layer=2`);
    await cell("Carer").click();
    if (v === "C") {
      await d.getByLabel("Counts").click(); await p.getByRole("option", { name: "Per Occasion" }).click();
      await d.getByLabel("Allowance").first().click(); await p.getByRole("option", { name: "a list of Cases" }).click();
    } else { await d.getByLabel(/^Per Occasion/).check(); await d.getByLabel(/^A list of Cases/).check(); }
    if (v === "B") await d.getByRole("button", { name: "Next: list the Cases" }).click();
    if (v === "C") await d.getByRole("button", { name: /New Case/ }).click();
    await d.getByLabel("Case’s name").first().fill("Hospital stay");
    await d.getByRole("button", { name: "Add a Case" }).click();
    await d.getByLabel("Case’s name").last().fill("Moving home");
    await p.screenshot({ path: `${out}/${v}-switch.png` });
    await d.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/${v}-saved.png` });
    console.log(v, JSON.stringify(await cell(v === "B" ? "Cases" : "Carer").innerText()));
    await p.goto(`http://localhost:5997/prototype-harness/index.html?variant=${v}&world=es&layer=2`);
    await p.screenshot({ path: `${out}/${v}-es-grid.png`, fullPage: true });
    console.log(v, JSON.stringify(await cell(v === "B" ? "Cases" : "Family").innerText()));
  } catch (e) { console.log(v, "FAIL", e.message.slice(0, 400)); await p.screenshot({ path: `${out}/${v}-fail.png` }); }
}));
await b.close();
