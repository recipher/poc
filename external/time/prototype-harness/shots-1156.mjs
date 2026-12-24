import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
p.setDefaultTimeout(6000);
p.on("pageerror", (e) => console.log("ERR", e.message));
p.on(
  "console",
  (m) => m.type() === "error" && console.log("console", m.text().slice(0, 300)),
);
for (const v of ["A", "B", "C"]) {
  for (const w of ["es", "gb", "nl"]) {
    for (const view of ["worker", "team"]) {
      await p.goto(
        `http://localhost:5997/prototype-harness/index.html?variant=${v}&person=${w}&view=${view}`,
      );
      await p.waitForSelector("main");
      await p.screenshot({ path: `${out}/${v}-${w}-${view}.png` });
    }
  }
  await p.goto(
    `http://localhost:5997/prototype-harness/index.html?variant=${v}&person=es`,
  );
  await p.getByRole("button", { name: "Request time off" }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/${v}-form.png` });
}
await b.close();
