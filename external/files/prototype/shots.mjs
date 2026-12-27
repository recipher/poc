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
for (const v of ["A", "B", "C", "D"]) {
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
run("D-person", "variant=D", async (p) => {
  await click(p, "Northway Payroll");
  await p.getByRole("button", { name: "Back", exact: true }).waitFor();
});
run("D-person-from-panel", "variant=D&view=transfer&id=t3", async (p) => {
  await click(p, "Elena Rossi");
  await p.getByRole("button", { name: "Send files" }).waitFor();
  await click(p, "Back");
  await p.locator("h2", { hasText: "Your employment contract" }).waitFor();
});
run(
  "D-person-send",
  "variant=D&view=person&cp=elena2&from=everything",
  async (p) => {
    await click(p, "Send files");
    await add(p);
    await click(p, "Review");
    await click(p, "Send to Elena Rossi");
  },
);
run("D-person-back", "variant=D&view=person&cp=elena&from=everything", (p) =>
  click(p, "Back"),
);
run("D-person-ask", "variant=D&view=person&cp=marcus", async (p) => {
  await click(p, "Ask for files");
  await p.getByLabel("contract", { exact: true }).click();
  await p.getByLabel("Title").fill("New contract");
  await click(p, "Ask Marcus Bell");
});
run("D-request", "variant=D&view=everything", async (p) => {
  await p
    .getByRole("row", { name: /Asked December payroll results/ })
    .getByRole("button", { name: "December payroll results" })
    .click();
  await p.locator("h3", { hasText: "Received" }).waitFor();
});
run("D-misdelivery", "variant=D&view=transfer&id=t8");
run("D-answered", "variant=D", async (p) => {
  await click(p, "Answer");
  await click(p, "Answer");
  await click(p, "No, a mistake");
  await p.getByRole("radio", { name: /Wrong recipient/ }).check();
  await click(p, "Recall it");
  await p.locator("h3", { hasText: "Copies to be deleted" }).waitFor();
});
run("D-phone", "variant=D&view=transfer&id=t5", undefined, 390);
const tick = async (p, column, ...names) => {
  await p
    .getByRole("button", { name: new RegExp(`^Filter by ${column}`) })
    .click();
  for (const name of names) await p.getByRole("checkbox", { name }).click();
};
const count = async (p, n) => {
  await p.waitForTimeout(200);
  const rows = await p.locator("tbody tr").count();
  if (rows !== n) throw new Error(`expected ${n} rows, got ${rows}`);
};
run("D-filter-type", "variant=D&view=everything", async (p) => {
  await tick(p, "type", /Received/);
  await count(p, 3);
});
run("D-filter-who", "variant=D&view=everything", (p) =>
  tick(p, "who", /Northway/),
);
run("D-filter-status", "variant=D&view=everything", async (p) => {
  await tick(p, "status", /Recalled/, /Overdue/);
  await count(p, 4);
});
run(
  "D-filter-back",
  "variant=D&view=everything&f-who=northway&f-way=Sent",
  async (p) => {
    await count(p, 3);
    await click(p, "December payroll inputs");
    await p.locator("h3", { hasText: "What happened" }).waitFor();
    await click(p, "Back");
    await count(p, 3);
  },
);
run(
  "D-filter-none",
  "variant=D&view=everything&f-who=marcus&f-way=Received",
  async (p) => {
    await p.getByText("0 found").waitFor();
    await p.waitForTimeout(200);
  },
);
run("D-filter-admin", "variant=D&as=admin&view=everything", (p) =>
  tick(p, "status", /Needs a team/),
);
run("D-filter-entity", "variant=D&view=everything", async (p) => {
  await tick(p, "legal entity", /Recipher Employment/);
  await count(p, 4);
});
run("D-filter-entity-none", "variant=D&as=admin&view=everything", async (p) => {
  await tick(p, "legal entity", /None/);
  await count(p, 1);
});
const seeAs = (p, as) =>
  p.getByRole("combobox", { name: "See it as" }).selectOption(as);
const unable = async (p) => {
  await click(p, "I can't confirm this");
  await p
    .getByLabel("What happened to the copies?")
    .fill("I forwarded it to my accountant.");
  await click(p, "Tell the Administrators");
  await p.getByText("You've told us you can't confirm this").waitFor();
};
run("D-unable", "variant=D&as=worker", unable);
run("D-unable-phone", "variant=D&as=worker", undefined, 390);
run("D-unable-admin", "variant=D&as=worker", async (p) => {
  await unable(p);
  await seeAs(p, "admin");
  await p.getByText("Can't confirm that copies were deleted").waitFor();
  if (await p.getByText("Expiring before anyone").count())
    throw new Error("admin sees expiring");
});
run("D-unable-misdeliveries", "variant=D&as=worker", async (p) => {
  await unable(p);
  await seeAs(p, "admin");
  await click(p, "Misdeliveries");
  await click(p, "Details");
  await p.getByText("forwarded it").waitFor();
});
run("D-unable-ops", "variant=D&as=worker", async (p) => {
  await unable(p);
  await seeAs(p, "ops");
  await p
    .getByRole("listitem")
    .filter({ hasText: "Can't confirm" })
    .getByRole("button", { name: "See who" })
    .click();
  await p.getByText("Administrators have been told why").waitFor();
  if (await p.getByText("forwarded it").count())
    throw new Error("ops sees the note");
});
run("D-settled", "variant=D&as=admin&view=transfer&id=t8", async (p) => {
  await click(p, "Mark settled");
  await p
    .getByLabel("What was agreed?")
    .fill("Phoned Ines on 27 Dec. She never kept a copy.");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Mark settled" })
    .click();
  await p.getByText("Settled outside Files", { exact: true }).waitFor();
  await click(p, "Back");
  if (await p.getByText("recalled 10 Dec").count())
    throw new Error("still in to do");
  await click(p, "Misdeliveries");
  await p.getByRole("button", { name: "Details" }).last().click();
  await p.getByText("All settled").waitFor();
});
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let next; (next = queue.shift());) await shoot(...next);
  }),
);
await b.close();
