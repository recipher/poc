import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const open = async (v, w, l) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => console.log("ERR", e.message));
  await p.goto(
    `http://localhost:5997/prototype-harness/index.html?variant=${v}&world=${w}&layer=${l}`,
  );
  await p.getByRole("rowheader", { name: "Leave year starts" }).waitFor();
  return p;
};
const cell = (p, row) =>
  p.getByRole("row").filter({ hasText: row }).getByRole("button").last();
const jobs = {
  refused: async () => {
    const p = await open("A", "gb", 2);
    await cell(p, /^Annual leave/).click();
    await p.getByLabel("Step 2, Allowance, hours").fill("100");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.getByText(/More than the 202h 30m/).waitFor();
    await p.screenshot({ path: `${out}/x-refused.png` });
  },
  rule: async () => {
    const p = await open("B", "kr", 2);
    await cell(p, /^Steps/).click();
    await p.getByRole("button", { name: /Fill in from a rule/ }).click();
    for (const [name, to] of [
      ["Every", 2],
      ["From", 3],
      ["Up to", 25],
    ])
      await p.getByLabel(name, { exact: true }).fill(String(to));
    await p.getByRole("button", { name: "Replace the Steps" }).click();
    await p.getByLabel("Step 10, Allowance").waitFor();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    console.log(
      "rule:",
      (await cell(p, /^Steps/).innerText()).replaceAll("\n", " | "),
    );
  },
  move: async () => {
    const p = await open("B", "at", 2);
    await cell(p, "Leave year starts").click();
    await p.getByRole("button", { name: "Use Austria" }).click();
    console.log("handed back:", await cell(p, "Leave year starts").innerText());
  },
  ledger: async () => {
    const p = await open("C", "jp", 2);
    await cell(p, /^Annual leave/).click();
    await p.getByText("What someone would get", { exact: true }).waitFor();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/C-leave.png` });
  },
};
await Promise.all(
  Object.entries(jobs).map(([name, job]) =>
    job().catch((e) => console.log(name, "FAILED", e.message.slice(0, 300))),
  ),
);
await b.close();
