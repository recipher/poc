// PROTOTYPE: node shots.mjs <dir>: every variant's pages, all at once.
import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const jobs = ["A", "B", "C"].flatMap((v) => [
  ...["step", "first", "fixed", "service", "moved"].flatMap((w) => [
    [`${v}-${w}`, `variant=${v}&who=${w}`],
    [`${v}-${w}-book`, `variant=${v}&who=${w}&book=1`],
  ]),
  [`${v}-worker`, `variant=${v}&who=step&view=worker`],
  [`${v}-team`, `variant=${v}&view=team`],
]);
const shot = async ([name, query]) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  p.on("pageerror", (e) => console.log(name, "ERR", e.message));
  try {
    await p.goto(`http://localhost:5997/prototype-harness/index.html?${query}`);
    await p.getByText("PROTOTYPE · today").waitFor({ timeout: 15000 });
    if (query.includes("book"))
      await p.getByRole("dialog").waitFor({ timeout: 5000 });
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${out}/${name}.png` });
  } catch (e) {
    console.log(name, "FAILED", e.message.slice(0, 200));
  }
  await p.close();
};
await shot(jobs[0]);
for (let i = 0; i < jobs.length; i += 6)
  await Promise.all(jobs.slice(i, i + 6).map(shot));
await b.close();
