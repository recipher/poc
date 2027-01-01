import { patternedWorker, stubUrl, timeUrl, users } from "../config.ts";
import { expect, open, test } from "../test.ts";

// A Working pattern set end to end, on the suite's fixed today, Monday 15
// June 2026. Sione Taufa is a seeded Worker, Unallocated in Tonga, with no
// pattern, so Monday to Friday at the Standard day, 8h: alice, an
// Administrator and so his Approver, gives him a part-time one. No other
// spec touches him.

test("an Approver adds a Working pattern, sees what it does, and saves it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/team/${patternedWorker.id}/working-pattern`);
  await expect(
    page.getByText(
      "Today: their Country’s Working week, Mon–Fri, 8h a day · 40h a week.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Add a Working pattern" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Step 1 of 2")).toBeVisible();
  // From today, a Monday, as it offers: Monday to Wednesday.
  await dialog.getByLabel("Week 1, Thu").fill("");
  await dialog.getByLabel("Week 1, Fri").fill("");
  await dialog.getByRole("button", { name: "See what it does" }).click();

  await expect(dialog.getByText("Step 2 of 2")).toBeVisible();
  await expect(
    dialog.getByText("From 15 Jun 2026: Mon–Wed, 8h a day · 24h a week"),
  ).toBeVisible();
  await expect(
    dialog.getByRole("row", { name: /Annual leave ?1 Jan 2026 – 31 Dec 2026/ }),
  ).toContainText("25 days → 20 days");
  const save = dialog.getByRole("button", { name: "Save" });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(
      `Added ${patternedWorker.name}’s Working pattern from 15 Jun 2026`,
    ),
  ).toBeVisible();

  const added = page
    .getByRole("list", { name: "Working patterns" })
    .getByRole("listitem", { name: "From 15 Jun 2026" });
  await expect(added.getByText("In force")).toBeVisible();
  await expect(added.getByText("Mon–Wed, 8h a day · 24h a week")).toBeVisible();
  await expect(
    page.getByText("Today: Mon–Wed, 8h a day · 24h a week, since 15 Jun 2026."),
  ).toBeVisible();

  // The stub's Bus heard it, by alice.
  const heard = async () => {
    const accepted = await page.request.get(`${stubUrl}/__test/events`);
    return (
      (await accepted.json()) as {
        detailType: string;
        detail: { workingPattern?: { workerId: string } };
      }[]
    ).filter(
      (event) => event.detail.workingPattern?.workerId === patternedWorker.id,
    );
  };
  await expect.poll(heard).toEqual([
    expect.objectContaining({
      detailType: "Working pattern added",
      detail: expect.objectContaining({
        by: expect.objectContaining({ name: users.alice.name }),
        workingPattern: expect.objectContaining({
          from: "2026-06-15",
          weeks: 1,
          minutes: [480, 480, 480, 0, 0, 0, 0],
        }),
        recounted: 0,
      }),
    }),
  ]);
});
