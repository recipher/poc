import { bereavedWorker, stubUrl, timeUrl, users } from "../config.ts";
import { expect, open, pageAs, pickDate, test } from "../test.ts";

// Leave after a death on the suite's fixed today, Monday 15 June 2026. lea
// is the suite's own Worker on Cobalt Facilities in France, with no Time
// off, whose Policy gives Family-event leave by Case, 3 days for a parent's
// death. sara owns Cobalt, so decides her requests. No other spec touches
// lea.

const whatFor = "Death of a spouse, partner, parent or sibling";

test.describe(`${users.lea.name}, after a death`, () => {
  test.use({ user: "lea" });

  test("asks for Leave for something new, sara approves it, she cancels it, and the Bus hears nothing of what it was for", async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/my-time-off`);

    // Three Working days, Monday 22 to Wednesday 24 June.
    await page.getByRole("button", { name: /^Monday 22 June 2026:/ }).click();
    await page
      .getByRole("button", { name: /^Wednesday 24 June 2026:/ })
      .click();
    const asking = page.getByRole("form", { name: "Time off" });
    await asking.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option", { name: "Family-event leave" }).click();
    const what = asking.getByRole("combobox", { name: "What is it for?" });
    await expect(what).toContainText("Choose");
    // What's missing is said beside its field, which takes the focus.
    await asking.getByRole("button", { name: "Request Leave" }).click();
    await expect(asking).toContainText("Say what it’s for");
    await expect(what).toBeFocused();
    await what.click();
    await page.getByRole("option", { name: whatFor }).click();
    await pickDate(page, asking, "The day it happens or began", "2026-06-12");
    await expect(asking).toContainText(
      "All your Approvers will see what this is for and its date. That’s your Account Owner, Workforce managers and HR managers, any HR team members who cover you, and our Administrators. Nobody else will.",
    );
    await expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toContainText("Leaves 0 days of 3 days.");
    await asking.getByRole("button", { name: "Request Leave" }).click();

    const row = page
      .getByRole("region", { name: "Balances" })
      .getByRole("listitem", { name: `${whatFor}, 12 Jun 2026` });
    await expect(row).toContainText("3 days awaiting a decision");

    // sara, Cobalt's Owner, reads what it's for in Team, and approves it.
    const sara = await pageAs(browser, "sara");
    try {
      await sara.page.setViewportSize({ width: 1280, height: 800 });
      await open(sara.page, `${timeUrl}/team/${bereavedWorker.id}`);
      const selected = sara.page.getByRole("region", {
        name: "Selected Worker",
      });
      const toDecide = selected.getByRole("region", { name: "To decide" });
      await expect(toDecide).toContainText(`${whatFor} · 12 Jun 2026`);
      await toDecide.getByRole("button", { name: "Approve" }).click();
      await expect(
        selected.getByRole("button", {
          name: "Monday 22 June 2026: Working day, 8 hours, Family-event leave (Approved)",
        }),
      ).toBeVisible();
      await expect(toDecide).toHaveCount(0);
    } finally {
      await sara.context.close();
    }

    await open(page, `${timeUrl}/my-time-off`);
    await expect(row).toContainText("3 days booked");

    // What the stub's Bus heard of her: the request and its approval, by
    // their Type and days, and nothing anywhere in either of the death or
    // its date.
    const accepted = await page.request.get(`${stubUrl}/__test/events`);
    expect(accepted.ok()).toBe(true);
    const events = (
      (await accepted.json()) as { detailType: string; detail: object }[]
    ).filter((event) => JSON.stringify(event).includes(bereavedWorker.id));
    expect(events).toEqual([
      expect.objectContaining({
        detailType: "Time off added",
        detail: expect.objectContaining({
          unit: "days",
          typeName: "Family-event leave",
          timeOff: expect.objectContaining({
            firstDay: "2026-06-22",
            lastDay: "2026-06-24",
            state: "requested",
          }),
        }),
      }),
      expect.objectContaining({
        detailType: "Time off changed",
        detail: expect.objectContaining({
          timeOff: expect.objectContaining({ state: "approved" }),
        }),
      }),
    ]);
    const sent = JSON.stringify(events);
    expect(sent).not.toMatch(/occasion/i);
    expect(sent).not.toMatch(/case/i);
    expect(sent).not.toMatch(/death|parent|sibling/i);
    expect(sent).not.toContain("2026-06-12");

    // Cancelling what's Approved asks first, in place, and a toast says it's done.
    await page
      .getByRole("button", { name: /^Monday 22 June 2026:.*\(Approved\)/ })
      .click();
    const opened = page.getByRole("region", { name: "Opened Time off" });
    await opened.getByRole("button", { name: "Cancel Time off" }).click();
    const question = opened.getByRole("group", {
      name: "Cancel Family-event leave?",
    });
    await expect(question).toBeFocused();
    await question.getByRole("button", { name: "Cancel it" }).click();
    await expect(
      page.getByRole("region", { name: /^Notifications/ }).getByRole("status"),
    ).toHaveText("Cancelled Family-event leave");
    await expect(opened).toBeFocused();
    await expect(opened).toContainText("Cancelled by");
  });
});
