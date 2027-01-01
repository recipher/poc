import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { available } from "../test/checked";
import { filesDataOf, memberGrants, ownGrants, person } from "../test/data";
import { contextOf, location, renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { loader, meta } from "./misdeliveries";
import { loader as timeline } from "./misdelivery-timeline";

const db = await testDb<DB>();
const storage = await testStorage();
const administrator = {
  db,
  storage,
  user: person("Alice"),
  grants: administratorGrants(),
};
const olivia = filesDataOf(db, storage);
/** One of the Worker's people, who has left by the time a page is shown. */
const oliver = filesDataOf(db, storage, {
  user: person("Oliver"),
  grants: ownGrants("Oliver Bennett"),
});

let id: string;
beforeAll(async () => {
  const sent = await available(db, storage, { title: "Secret title" });
  id = sent.id;
  await oliver.download(
    { fileId: sent.files["payslip.pdf"]!, side: "counterparty" },
    { networkAddress: null, browser: null },
  );
  await olivia.recall(id, {
    side: "operations_team",
    reason: "wrong_file",
    note: "",
  });
});

describe("who may reach it", () => {
  const asked = (path: string, options: Parameters<typeof contextOf>[0]) => ({
    request: new Request(`http://files.test${path}`),
    url: new URL(path, "http://files.test"),
    params: { transferId: id },
    context: contextOf(options),
  });

  it.each([
    ["an Operations team member", memberGrants("UK Payroll Team")],
    ["a Counterparty's person", ownGrants("Oliver Bennett")],
  ])("refuses %s the page and the timeline", async (_, grants) => {
    const refused = { init: { status: 403 } };
    for (const path of ["/misdeliveries", `/misdeliveries?id=${id}`]) {
      await expect(
        loader(asked(path, { db, storage, grants }) as never),
      ).rejects.toMatchObject(refused);
    }
    await expect(
      timeline(asked("/", { db, storage, grants }) as never),
    ).rejects.toMatchObject(refused);
  });

  it("is a Section for Administrators alone", async () => {
    renderAt("/misdeliveries", administrator);
    const sections = await screen.findByRole("navigation", {
      name: "Sections",
    });
    expect(
      within(sections).getByRole("link", { name: "Misdeliveries" }),
    ).toHaveAttribute("aria-current", "page");
    cleanup();

    renderAt("/", { db, storage });
    await screen.findByRole("navigation", { name: "Sections" });
    expect(screen.queryByRole("link", { name: "Misdeliveries" })).toBeNull();
  });

  it("saves the timeline as a file that says nothing of it by its name", async () => {
    const response = await timeline(asked("/", administrator) as never);

    expect(response.headers.get("Content-Disposition")).toBe(
      `attachment; filename="misdelivery-${id}.txt"`,
    );
    expect(response.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const text = await response.text();
    expect(text).toContain("Title: Secret title\n");
    expect(text).toMatch(/Downloaded from Files .* by Alice \(alice@/);

    await expect(
      timeline({
        ...asked("/", administrator),
        params: { transferId: "nothing" },
      } as never),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});

it("is titled Misdeliveries, and never shows a title in the list", async () => {
  renderAt("/misdeliveries", administrator);
  await screen.findByRole("table", { name: "Misdeliveries" });

  expect(meta()).toEqual([{ title: "Misdeliveries" }]);
  expect(document.body).not.toHaveTextContent("Secret title");
});

it("opens one to its people and timeline, and settles one who has left", async () => {
  renderAt("/misdeliveries", administrator);
  const table = within(
    await screen.findByRole("table", { name: "Misdeliveries" }),
  );
  const row = table.getAllByRole("row")[1]!;
  expect(row).toHaveTextContent(
    /Oliver Bennett.*From UK Payroll Team.*1 payslip.*Wrong file.*0 of 1 settled.*1 to contact/,
  );
  fireEvent.click(within(row).getByRole("link", { name: /^Details of/ }));

  const people = await screen.findByRole("region", {
    name: "Who downloaded it",
  });
  expect(location()).toBe(`/misdeliveries?id=${id}`);
  expect(people).toHaveTextContent(
    /Oliver.*oliver@outside.example.*Contact outside Files/,
  );
  expect(
    screen.getByRole("region", { name: "Who could have opened it" }),
  ).toHaveTextContent("When it was Recalled");
  expect(
    screen.getByRole("link", { name: "Download timeline" }),
  ).toHaveAttribute("href", `/misdeliveries/${id}/timeline`);

  fireEvent.click(
    within(people).getByRole("button", {
      name: "Mark settled: Oliver’s copies",
    }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  const submit = dialog.getByRole("button", { name: "Mark" });
  const note = dialog.getByLabelText("What was agreed?");
  fireEvent.change(note, { target: { value: "  " } });
  fireEvent.click(submit);
  expect(note).toHaveAccessibleDescription("Say what was agreed");
  fireEvent.change(note, { target: { value: "He showed us" } });
  fireEvent.click(submit);

  expect(await screen.findByText("Settled outside Files")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("Settled by Alice: He showed us")).toBeVisible();
  expect(screen.getByText("All settled")).toBeVisible();
  expect(screen.getByRole("region", { name: "Timeline" })).toHaveTextContent(
    /copies marked settled outside Files by Alice/,
  );
  expect(screen.queryByRole("button", { name: /^Mark settled/ })).toBeNull();

  fireEvent.click(screen.getByRole("link", { name: /^Close/ }));
  await screen.findByRole("link", { name: /^Details of/ });
  expect(screen.queryByRole("region", { name: "Timeline" })).toBeNull();
});
