// PROTOTYPE: screenshots of every variant and persona, and a run through the main flows.
import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const shoot = async (name, query, act, width = 1360) => {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.log(name, "ERR", e.message.slice(0, 300)));
  p.on(
    "console",
    (m) => m.type() === "error" && console.log(name, m.text().slice(0, 300)),
  );
  try {
    await p.goto(`http://localhost:5998/?${query}`);
    await p.locator("h1", { hasText: "Files" }).waitFor();
    await act?.(p);
    await p.waitForTimeout(400);
  } catch (e) {
    console.log(name, "FAILED", e.message.slice(0, 400));
  }
  await p.screenshot({ path: `${out}/${name}.png` });
  await p.close();
};
const queue = [];
const run = (...args) => void queue.push(args);
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const add = async (p) => {
  await click(p, "Marcus Bell payslip.pdf");
  await p.getByRole("combobox", { name: /What Marcus/ }).click();
  await p.getByRole("option", { name: "payslip" }).click();
  await p.getByLabel("Title").fill("December payslip");
};
await shoot("warm", "variant=A");
for (const v of ["A", "B", "C"]) {
  for (const as of ["ops", "admin", "provider", "worker"])
    run(`${v}-${as}`, `variant=${v}&as=${as}`);
  run(`${v}-ops-reported`, `variant=${v}&as=ops&view=transfer&id=t5`);
  run(`${v}-worker-misdelivery`, `variant=${v}&as=worker&view=transfer&id=t6`);
  run(`${v}-worker-phone`, `variant=${v}&as=worker`, undefined, 390);
  run(`${v}-provider-recalled`, `variant=${v}&as=provider&view=transfer&id=t8`);
}
run("admin-misdeliveries", "variant=A&as=admin&view=misdeliveries&id=t8");
run("admin-downloads", "variant=A&as=admin&view=downloads&q=ines");
const pick = async (p) => {
  await p.getByRole("combobox", { name: "Legal entity" }).click();
  await p.getByRole("option", { name: "Brightwater UK Ltd" }).click();
  await p.getByRole("radio", { name: /e.rossi@brightwater/ }).check();
};
run("A-send", "variant=A&view=send", async (p) => {
  await pick(p);
  await add(p);
});
run("A-review", "variant=A&view=send", async (p) => {
  await pick(p);
  await add(p);
  await click(p, "Review");
});
run("B-review", "variant=B&view=send", async (p) => {
  await pick(p);
  await click(p, "Next");
  await add(p);
  await click(p, "Next");
});
run("B-sent", "variant=B&view=send", async (p) => {
  await pick(p);
  await click(p, "Next");
  await add(p);
  await click(p, "Next");
  await click(p, "Send to Elena Rossi");
});
run("C-review", "variant=C&cp=elena2", async (p) => {
  await click(p, "Send files");
  await add(p);
  await click(p, "Review");
});
run("B-answer", "variant=B&view=transfer&id=t5", async (p) => {
  await click(p, "Answer");
  await click(p, "No, a mistake");
});
run("A-recall", "variant=A&view=transfer&id=t1", async (p) => {
  await click(p, "Recall");
  await p.getByRole("radio", { name: /Wrong file/ }).check();
});
run("A-ask", "variant=A&view=requests", (p) => click(p, "Ask for files"));
run("B-worker-send", "variant=B&as=worker&view=send&request=r2");
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let next; (next = queue.shift());) await shoot(...next);
  }),
);
await b.close();
