import { readFile } from "node:fs/promises";

import {
  accountOwnerOf,
  archivedWorker,
  timeUrl,
  today,
  users,
} from "../config.ts";
import { expect, open, test } from "../test.ts";

// A Timesheet export of one Worker: sanne exports her own from My
// timesheet. The seed makes her Timesheet Required, through Acme
// Construction's Policy in the Netherlands, from Monday 18 May, four
// Mondays before the suite's today, and records her days from then to
// yesterday: Stretches, a night shift, a day Not worked, a Correction by
// her Account's Owner, and three days left Missing. And an Account's
// too: tom filters Team's list to Brightside Homes and exports its
// Workers' last week. Nothing here writes, and no other spec touches
// Sanne's or Callum Reid's Timesheet.

test.use({ user: "sanne" });

test("downloads one Worker's CSV, with its Stretch, Not worked, Missing and Changed rows", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(`${today}T10:00:00`));
  await open(page, `${timeUrl}/my-timesheet`);
  const missing = page.getByRole("region", { name: "Missing" });
  await expect(missing).toContainText("3 days need a record.");

  await page.getByRole("button", { name: "Export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export timesheet" });
  // The previous calendar month, To no later than today.
  await expect(dialog.getByLabel("From")).toHaveValue("2026-05-01");
  await expect(dialog.getByLabel("To")).toHaveValue("2026-05-31");
  await expect(dialog.getByLabel("To")).toHaveAttribute("max", today);
  await dialog.getByLabel("To").fill(today);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Export" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(
    `timesheet-sanne-visser-2026-05-01-to-${today}.csv`,
  );
  const text = (await readFile(await download.path(), "utf8")).replace(
    /^\uFEFF/,
    "",
  );
  const [header, ...lines] = text.split("\r\n").filter(Boolean);
  expect(header).toBe(
    "Worker,Worker reference,Account,Date,Start,End,Ends next day,Minutes worked,Day minutes worked,Expected minutes,Day status,Time off,Changed",
  );
  const rows = lines.map((line) => line.split(","));

  // Hers alone, and none before her Required date needs a record.
  expect(
    new Set(rows.map(([name, , account]) => `${name} ${account}`)),
  ).toEqual(new Set(["Sanne Visser Acme Construction"]));
  expect(rows.every(([, , , date]) => date! >= "2026-05-18")).toBe(true);

  const withStatus = (status: string) =>
    rows.filter((row) => row[10] === status);
  // A Stretch, and the night shift ending the next day.
  expect(withStatus("Recorded")).toContainEqual(
    expect.arrayContaining(["08:30", "17:00", "No", "510", "Recorded"]),
  );
  expect(withStatus("Recorded")).toContainEqual(
    expect.arrayContaining(["22:00", "06:00", "Yes", "480", "Recorded"]),
  );
  // A day Not worked.
  expect(withStatus("Not worked")).toHaveLength(1);
  expect(withStatus("Not worked")[0]!.slice(4, 9)).toEqual([
    "",
    "",
    "",
    "0",
    "0",
  ]);
  // The three Missing days, as the page lists them.
  expect(withStatus("Missing")).toHaveLength(3);
  // The Owner's Correction, which left at 14:00: Changed.
  const changed = rows.filter((row) => row[12] === "Yes");
  expect(changed).toHaveLength(1);
  expect(changed[0]!.slice(4, 8)).toEqual(["08:30", "14:00", "No", "330"]);
  expect(changed[0]![10]).toBe("Recorded");
});

test.describe(`${users.tom.name}, the Owner of ${accountOwnerOf.name}`, () => {
  test.use({ user: "tom" });

  test("downloads his Account's CSV from Team's list, an Archived Worker's Off Timesheet included", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(`${today}T10:00:00`));
    await open(page, `${timeUrl}/team`);
    const list = page.getByRole("region", { name: "Team" });
    // Unfiltered, the list offers no Export.
    await expect(list.getByRole("button", { name: "Export" })).toHaveCount(0);

    await list
      .getByRole("link", { name: `Only ${accountOwnerOf.name}` })
      .click();
    await expect(page).toHaveURL(
      `${timeUrl}/team?account=${accountOwnerOf.id}`,
    );
    const filter = list.getByRole("group", { name: "Account" });
    await expect(filter).toContainText(accountOwnerOf.name);
    await filter.getByRole("button", { name: "Export" }).click();
    const dialog = page.getByRole("dialog", { name: "Export timesheet" });
    // Last week, Monday to Sunday.
    await dialog.getByLabel("From").fill("2026-06-08");
    await dialog.getByLabel("To").fill("2026-06-14");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Export" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(
      "timesheet-brightside-homes-2026-06-08-to-2026-06-14.csv",
    );
    const text = (await readFile(await download.path(), "utf8")).replace(
      /^\uFEFF/,
      "",
    );
    const rows = text
      .split("\r\n")
      .filter(Boolean)
      .slice(1)
      .map((line) => line.split(","));
    expect(new Set(rows.map(([, , account]) => account))).toEqual(
      new Set([accountOwnerOf.name]),
    );
    // Callum Reid, Archived, his Timesheet Off since he recorded last week.
    const callums = rows.filter(([name]) => name === archivedWorker.name);
    expect(callums.length).toBeGreaterThan(0);
    expect(callums.every((row) => row[10] === "Recorded")).toBe(true);
    // None from another Account: Sanne Visser is Acme Construction's.
    expect(rows.some(([name]) => name === users.sanne.name)).toBe(false);
  });
});
