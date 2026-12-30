// PROTOTYPE: node shots.mjs <dir>
import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const jobs = ["A", "B", "C", "D"].flatMap((v) => [
  [`${v}-setup`, `variant=${v}&as=priya&view=approvals`, "AD".includes(v) ? "Change the steps" : v === "C" ? "Edit" : undefined],
  [`${v}-setup-admin`, `variant=${v}&as=ada&view=approvals&account=fabrikam`],
  [`${v}-team`, `variant=${v}&as=hana&view=team&worker=elena`],
  [`${v}-override`, `variant=${v}&as=ada&view=team&worker=hana&id=${"AD".includes(v) ? "" : "r3"}`, v === "C" ? /All open/ : "Override…"],
  [`${v}-mine`, `variant=${v}&as=elena&view=mine&id=${"AD".includes(v) ? "r1" : ""}`],
  [`${v}-ask`, `variant=${v}&as=elena&view=mine&dialog=leave&worker=elena`],
  [`${v}-record`, `variant=${v}&as=ada&view=team&dialog=leave&worker=jonas`],
  [`${v}-change`, `variant=${v}&as=elena&view=mine&dialog=change&change=r1`],
]);
const shot = async ([name, query, click]) => {
  const p = await b.newPage({ viewport: { width: 1360, height: 900 } });
  p.on("pageerror", (e) => console.log(name, "ERR", e.message));
  p.on("console", (m) => m.type() === "error" && console.log(name, "console", m.text().slice(0, 200)));
  try {
    await p.goto(`http://localhost:5996/?${query}`);
    await p.getByText(/^PROTOTYPE/).waitFor({ timeout: 20000 });
    if (click) await p.getByRole("button", { name: click }).first().click();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/${name}.png` });
  } catch (e) { console.log(name, "FAILED", e.message.slice(0, 200)); }
  await p.close();
};
await shot(jobs[0]);
for (let i = 1; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(shot));
await b.close();
