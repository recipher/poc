import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
for (const v of process.argv[3]?.split("") ?? ["A", "B", "C", "D"]) {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.log(v, "ERR", e.message));
  const d = p.getByRole("dialog").first();
  const day = async (label) =>
    p.getByRole("button", { name: label }).first().click();
  const date = async (field, iso) => {
    await d.getByLabel(field).first().click();
    await p.waitForTimeout(150);
    await p
      .locator(`[data-day="${iso}"] button, button[data-day="${iso}"]`)
      .first()
      .click();
    await p.waitForTimeout(150);
  };
  try {
    // An existing Occasion, its days clicked on the calendar: late and over.
    await p.goto(
      `http://localhost:5997/prototype-harness/index.html?variant=${v}&person=es`,
    );
    await p.getByRole("button", { name: "2027", exact: true }).click();
    await day(/^Wednesday 13 January 2027/);
    await day(/^Thursday 14 January 2027/);
    const type = async (name) => {
      await d.getByLabel("Type").click();
      await p.getByRole("option", { name }).click();
    };
    if ("AD".includes(v)) await type(/Family/);
    if ("AD".includes(v))
      await d.getByLabel(/Death of another relative, 15 Dec/).check();
    if (v === "B")
      await d
        .getByRole("button", { name: /Death of another relative, 15 Dec/ })
        .click();
    if (v === "C") {
      await d.getByLabel("For").click();
      await p
        .getByRole("option", { name: /Death of another relative, 15 Dec/ })
        .click();
    }
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/${v}-existing.png` });
    await d.getByRole("button", { name: "Request leave" }).click();
    await p.waitForTimeout(200);
    console.log(v, "sent", (await p.getByText(/1 day over/).count()) > 0);
    // Sam: a child's death, a single amount with no Case.
    await p.goto(
      `http://localhost:5997/prototype-harness/index.html?variant=${v}&person=gb`,
    );
    await p.getByRole("button", { name: "2027", exact: true }).click();
    await day(/^Monday 4 January 2027/);
    await day(/^Friday 15 January 2027/);
    if ("AD".includes(v)) {
      await d.getByLabel("Type").click();
      await p.getByRole("option", { name: /bereavement/ }).click();
    }
    if (v === "B") await d.getByRole("button", { name: /bereavement/ }).click();
    if (v === "C") {
      await d.getByLabel("For").click();
      await p.getByRole("option", { name: /bereavement/ }).click();
    }
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/${v}-single.png` });
    // Sam: carer's leave that puts Approved leave over.
    await p.goto(
      `http://localhost:5997/prototype-harness/index.html?variant=${v}&person=gb`,
    );
    await p.getByRole("button", { name: "2027", exact: true }).click();
    await day(/^Monday 11 January 2027/);
    await day(/^Wednesday 13 January 2027/);
    if ("AD".includes(v)) await type(/Carer/);
    if (v === "B") await d.getByRole("button", { name: /Carer/ }).click();
    if (v === "C") {
      await d.getByLabel("For").click();
      await p.getByRole("option", { name: /Carer/ }).click();
    }
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/${v}-rolling.png` });
    await d.getByRole("button", { name: "Request leave" }).click();
    // The Approver decides one.
    await p.goto(
      `http://localhost:5997/prototype-harness/index.html?variant=${v}&person=es&view=team`,
    );
    await p
      .getByRole("button", { name: "Approve", exact: true })
      .first()
      .click();
    console.log(
      v,
      "left to decide",
      await p.getByRole("button", { name: "Approve", exact: true }).count(),
    );
  } catch (e) {
    console.log(v, "FAIL", e.message.slice(0, 500));
    await p.screenshot({ path: `${out}/${v}-fail.png` });
  }
}
await b.close();
