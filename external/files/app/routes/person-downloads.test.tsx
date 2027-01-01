import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { pickDate } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { recordUse } from "../data/people.server";
import { available } from "../test/checked";
import { filesDataOf, memberGrants } from "../test/data";
import { contextOf, location, renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { action, loader, meta } from "./person-downloads";

const db = await testDb<DB>();
const storage = await testStorage();
const administrator = { db, storage, grants: administratorGrants() };

afterEach(() => {
  vi.useRealTimers();
});

const person = (name: string) => ({
  id: `auth0|${name}`,
  name,
  email: `${name}@example.com`,
});

async function download(
  user: ReturnType<typeof person>,
  fileId: string,
  at: string,
  from: { networkAddress: string | null; browser: string | null } = {
    networkAddress: "203.0.113.7",
    browser: "Firefox/150",
  },
) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
  await recordUse(db, user);
  const answer = await filesDataOf(db, storage, { user }).download(
    { fileId, side: "operations_team" },
    from,
  );
  vi.useRealTimers();
  if (!answer.ok) throw new Error(answer.failure);
}

const lookUp = async (email: string) => {
  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: email },
  });
  fireEvent.click(screen.getByRole("button", { name: "Look up" }));
};

const rows = async () =>
  within(await screen.findByRole("table", { name: "Downloads" }))
    .getAllByRole("row")
    .slice(1);

const at = (id: string, rest = "") =>
  `/downloads?person=${encodeURIComponent(id)}${rest}`;

describe("who may reach it", () => {
  const request = (init?: RequestInit) => ({
    request: new Request("http://files.test/downloads", init),
    url: new URL(`http://files.test${at("auth0|x")}`),
    params: {},
  });
  const loading = (options: Parameters<typeof contextOf>[0], url?: string) =>
    loader({
      ...request(),
      ...(url && { url: new URL(url, "http://files.test") }),
      context: contextOf(options),
    } as unknown as Parameters<typeof loader>[0]);

  it.each([
    ["an Operations team member", memberGrants("UK Payroll Team")],
    ["anyone else", {}],
  ])("refuses %s, whoever's they ask for or nobody's", async (_, grants) => {
    for (const url of ["/downloads", at("auth0|x")]) {
      await expect(loading({ db, storage, grants }, url)).rejects.toMatchObject(
        { init: { status: 403 } },
      );
    }
  });

  it("refuses them a search too", async () => {
    const body = new FormData();
    body.set("email", "ann@example.com");
    await expect(
      action({
        ...request({ method: "POST", body }),
        context: contextOf({ db, storage }),
      } as unknown as Parameters<typeof action>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("answers 503, not a refusal, while FGA doesn't answer", async () => {
    await expect(
      loading({ ...administrator, unavailable: true }),
    ).rejects.toMatchObject({ init: { status: 503 } });
  });

  it("offers its Section to an Administrator alone", async () => {
    renderAt("/", administrator);
    const sections = await screen.findByRole("navigation", {
      name: "Sections",
    });
    expect(
      within(sections).getByRole("link", { name: "Downloads" }),
    ).toHaveAttribute("href", "/downloads");
  });

  it("doesn't offer it to an Operations team member", async () => {
    renderAt("/", { db, storage });
    await screen.findByRole("link", { name: "Send files" });
    expect(screen.queryByRole("link", { name: "Downloads" })).toBeNull();
  });
});

describe("looking someone up", () => {
  it("shows what they downloaded, and keeps their email out of the address", async () => {
    const ann = person("ann");
    const { id, files } = await available(db, storage, { title: "November" });
    await download(ann, files["payslip.pdf"]!, "2026-12-01T09:00:00Z");
    renderAt("/downloads", administrator);

    await lookUp("Ann@example.com");

    const [row, ...others] = await rows();
    expect(others).toEqual([]);
    expect(row).toHaveTextContent("payslip.pdf");
    expect(row).toHaveTextContent("Operations team");
    // Its heading says so once, and not each row.
    expect(
      screen.getByRole("columnheader", { name: "Downloaded (UK time)" }),
    ).toBeVisible();
    expect(
      within(row!).getByRole("cell", { name: "1 Dec 2026, 09:00" }),
    ).toBeVisible();
    expect(row).toHaveTextContent("203.0.113.7");
    expect(row).toHaveTextContent("Firefox/150");
    expect(
      within(row!).getByRole("link", { name: "November" }),
    ).toHaveAttribute("href", `/transfers/${id}`);
    expect(
      screen.getByRole("heading", { level: 2, name: "ann" }),
    ).toBeVisible();
    // The Shell gives the address and title to the Assistant and Trails.
    expect(location()).toBe(at(ann.id));
    expect(meta()).toEqual([{ title: "Downloads" }]);
  });

  it("says when nobody has used Files with that email, showing nobody else's", async () => {
    const bo = person("bo");
    await recordUse(db, bo);
    renderAt(at(bo.id), administrator);
    await screen.findByRole("heading", { level: 2, name: "bo" });

    await lookUp("nobody@example.com");

    expect(
      await screen.findByText("Nobody has used Files with this email."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { level: 2, name: "bo" })).toBeNull();
  });

  it("asks for an email when given none", async () => {
    renderAt("/downloads", administrator);
    await lookUp(" ");
    expect(await screen.findByText("Enter an email.")).toBeVisible();
  });

  it("asks which person, when an email has been several people's", async () => {
    const cat = { ...person("cat"), email: "shared@example.com" };
    const cal = { ...person("cal"), email: "shared@example.com" };
    await recordUse(db, cat);
    await recordUse(db, cal);
    renderAt("/downloads?from=2026-12-01", administrator);

    await lookUp("shared@example.com");

    expect(
      await screen.findByText("More than one person has had this email."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "cat" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "cat" }),
    ).toBeVisible();
    expect(location()).toBe(at(cat.id, "&from=2026-12-01"));
  });

  it("says when there's no such person", async () => {
    renderAt(at("auth0|never"), administrator);
    expect(await screen.findByText("404")).toBeVisible();
  });
});

describe("their Downloads", () => {
  it("are narrowed by dates kept in the address, then cleared", async () => {
    const dee = person("dee");
    const { files } = await available(db, storage);
    for (const day of ["01", "02", "03"]) {
      await download(dee, files["payslip.pdf"]!, `2026-12-${day}T09:00:00Z`);
    }
    renderAt(at(dee.id, "&page=2"), administrator);
    expect(await rows()).toHaveLength(3);

    await pickDate(
      screen.getByRole("button", { name: /^Downloads from/ }),
      "2026-12-02",
    );
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    await pickDate(
      screen.getByRole("button", { name: /^Downloads to/ }),
      "2026-12-02",
    );
    await waitFor(async () => expect(await rows()).toHaveLength(1));

    expect(location()).toBe(at(dee.id, "&from=2026-12-02&to=2026-12-02"));
    // So that Back leaves the person, not each choice of dates.
    expect(screen.getByTestId("location")).toHaveAttribute(
      "data-navigated",
      "REPLACE",
    );
  });

  it("ignore a date in the address that isn't one", async () => {
    const eli = person("eli");
    const { files } = await available(db, storage);
    await download(eli, files["payslip.pdf"]!, "2026-12-01T09:00:00Z");
    renderAt(at(eli.id, "&from=2026-02-30&to=0000-01-01"), administrator);
    expect(await rows()).toHaveLength(1);
  });

  it("are paged, keeping the person and dates", async () => {
    const fay = person("fay");
    const { files } = await available(db, storage);
    for (let minute = 10; minute < 21; minute++) {
      await download(fay, files["payslip.pdf"]!, `2026-12-01T09:${minute}:00Z`);
    }
    renderAt(at(fay.id, "&from=2026-12-01"), administrator);

    expect(await rows()).toHaveLength(10);
    fireEvent.click(screen.getByRole("link", { name: "Next page" }));

    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(location()).toBe(at(fay.id, "&from=2026-12-01&page=2"));
  });

  it("say what's no longer kept, and what an Erase took", async () => {
    const gus = person("gus");
    const { id, files } = await available(db, storage, { title: "Secret" });
    await download(gus, files["payslip.pdf"]!, "2026-12-01T09:00:00Z", {
      networkAddress: null,
      browser: null,
    });
    await db
      .updateTable("transfers")
      .set({ status: "erased" })
      .where("id", "=", id)
      .execute();
    renderAt(at(gus.id), administrator);

    const [row] = await rows();
    expect(row).toHaveTextContent("Name erased");
    expect(row).toHaveTextContent("No network address");
    expect(row).toHaveTextContent("No browser");
    expect(row).not.toHaveTextContent("Secret");
    expect(
      within(row!).getByRole("link", { name: "Erased Transfer" }),
    ).toHaveAttribute("href", `/transfers/${id}`);
  });

  it("may be none, ever or in the dates chosen", async () => {
    const hal = person("hal");
    await recordUse(db, hal);
    renderAt(at(hal.id), administrator);
    expect(await screen.findByText("No Downloads yet")).toBeVisible();
    cleanup();

    const ida = person("ida");
    const { files } = await available(db, storage);
    await download(ida, files["payslip.pdf"]!, "2026-12-01T09:00:00Z");
    renderAt(at(ida.id, "&from=2020-01-01&to=2020-02-01"), administrator);
    expect(await screen.findByText("No Downloads match")).toBeVisible();
    expect(
      screen.getByText("Filters in use: 1 Jan 2020 to 1 Feb 2020."),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("region", { name: "ida" })).toHaveFocus();
    expect(await rows()).toHaveLength(1);
    expect(location()).toBe(at(ida.id));
  });
});
