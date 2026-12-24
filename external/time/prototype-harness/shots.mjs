import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const url = (v, w, l) =>
  `http://localhost:5997/prototype-harness/index.html?variant=${v}&world=${w}&layer=${l}`;
const run = async (name, v, w, l, act) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => console.log(name, "ERR", e.message));
  p.on(
    "console",
    (m) => m.type() === "error" && console.log(name, m.text().slice(0, 300)),
  );
  try {
    await p.goto(url(v, w, l));
    await p.getByRole("rowheader", { name: "Leave year starts" }).waitFor();
    await act?.(p);
  } catch (e) {
    console.log(name, "FAILED", e.message.slice(0, 300));
  }
  await p.screenshot({ path: `${out}/${name}.png` });
  await p.close();
};
const cell = (row) => (p) =>
  p
    .getByRole("row")
    .filter({ hasText: row })
    .getByRole("button")
    .last()
    .click();
await run("warm", "A", "jp", 2);
await Promise.all(
  ["A", "B", "C"].flatMap((v) => [
    run(`${v}-grid`, v, "jp", 2),
    run(`${v}-year`, v, "jp", 1, async (p) => {
      await cell("Leave year starts")(p);
      if (v === "C") {
        await p.getByRole("combobox", { name: "Starts" }).click();
        await p.getByRole("option", { name: "3 months after" }).click();
      } else {
        await p.getByRole("combobox", { name: "Months after" }).click();
        await p.getByRole("option", { name: "3 months after" }).click();
      }
    }),
    run(`${v}-leave`, v, "jp", 2, cell(/^Annual leave/)),
    run(`${v}-wizard`, v, "jp", 1, (p) =>
      p.getByRole("button", { name: /the wizard/ }).click(),
    ),
    run(`${v}-hours`, v, "gb", 2, cell(v === "B" ? /^Steps/ : /^Annual leave/)),
  ]),
);
await run("B-steps", "B", "jp", 2, async (p) => {
  await cell(/^Steps/)(p);
  await p.getByRole("button", { name: /Fill in from a rule/ }).click();
});
await b.close();
