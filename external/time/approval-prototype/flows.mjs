// PROTOTYPE: clicks through the main flows. node flows.mjs
import { chromium } from "@playwright/test";
const b = await chromium.launch();
const flow = async (name, query, steps) => {
  const p = await b.newPage({ viewport: { width: 1360, height: 1000 } });
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => console.log(name, "ERR", e.message));
  const click = (n) => p.getByRole("button", { name: n, exact: typeof n === "string" }).first().click();
  const see = (t) => p.getByText(t).first().waitFor();
  const pick = async (label, day) => { await click(label); await p.getByRole("gridcell").getByRole("button", { name: day }).first().click(); };
  try { await p.goto(`http://localhost:5996/?${query}`); await steps({ p, click, see, pick }); console.log("ok  ", name); }
  catch (e) { console.log("FAIL", name, e.message.slice(0, 250)); await p.screenshot({ path: `/tmp/1553/fail-${name}.png` }); }
  await p.close();
};
await Promise.all(["A", "B", "C", "D"].flatMap((v) => [
  flow(`${v}-approve`, `variant=${v}&as=hana&view=team&worker=elena&id=${"BD".includes(v) ? "r1" : ""}`, async ({ click, see }) => { await click("Approve"); await see(/Step 2 approved. It now waits for the Account Owner or the HR team/); }),
  flow(`${v}-race`, `variant=${v}&as=priya&view=team&worker=jonas&id=${"BD".includes(v) ? "r2" : ""}`, async ({ p, click, see }) => { await p.getByLabel("Someone acts before").check(); await click("Approve"); if (v !== "C") await see(/while you had this open/); else await p.waitForTimeout(300); }),
  flow(`${v}-record-hrm`, `variant=${v}&as=hana&view=team&dialog=leave&worker=jonas`, async ({ click, see }) => { await see(/You can’t approve the first step/); await click("Record leave"); await see(/Recorded. It waits for/); }),
  flow(`${v}-restart`, `variant=${v}&as=elena&view=mine&dialog=change&change=r1`, async ({ see, pick }) => { await pick("Last day", /February 24/); await see(/starts this request again at step 1/); }),
  flow(`${v}-refused`, `variant=${v}&as=elena&view=mine&dialog=change&change=r5`, async ({ see, pick }) => { await pick("Last day", /April 16/); await see(/already Approved, and more need every step/); }),
  flow(`${v}-admin-adds`, `variant=${v}&as=ada&view=team&dialog=change&change=r5`, async ({ click, see, pick }) => { await pick("Last day", /April 16/); await click("Save"); await see("Give a reason."); }),
]));
await b.close();
