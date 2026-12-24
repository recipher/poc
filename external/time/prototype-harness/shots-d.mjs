import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const url = (q) =>
  `http://localhost:5997/prototype-harness/index.html?variant=D&${q}`;
const open = async () => {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.log("ERR", e.message));
  return p;
};
await Promise.all([
  (async () => {
    const p = await open();
    await p.goto(url("person=es"));
    await p.screenshot({ path: `${out}/D-2026.png` });
    await p.getByRole("button", { name: "2027", exact: true }).click();
    await p.screenshot({ path: `${out}/D-2027.png` });
  })(),
  (async () => {
    const p = await open();
    await p.goto(url("person=es"));
    await p.getByRole("button", { name: "Request time off" }).click();
    const d = p.getByRole("dialog");
    await d.getByLabel("Type").click();
    await p.getByRole("option", { name: /Family/ }).click();
    await d.getByLabel(/something new/).check();
    await p.screenshot({ path: `${out}/D-new.png` });
    console.log(
      "says Occasion or Case:",
      /occasion|\bcase\b/i.test(await d.innerText()),
    );
  })(),
  (async () => {
    const p = await open();
    await p.goto(url("person=es&view=team"));
    await p.screenshot({ path: `${out}/D-team.png`, fullPage: true });
  })(),
]);
await b.close();
