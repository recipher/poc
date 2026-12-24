import { accounts } from "@poc/account/seed";
import { withFga } from "@poc/fga/react-router.testing";
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createRoutesStub,
  Outlet,
  RouterContextProvider,
  useLocation,
} from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import {
  createWorkerData,
  moveWorkerEmail,
  workerDataContext,
} from "../data/workers.server";
import type { WorkerInput } from "../data/worker-input.server";
import Worker, {
  action as workerAction,
  loader as workerLoader,
} from "./worker";
import WorkerChanges, { loader as changesLoader } from "./worker-changes";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// The tests write Workers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

const ines: WorkerInput = {
  name: "Ines Brandt",
  role: "Painter",
  location: "Leipzig",
  status: "Active",
  country: "DE",
  region: null,
  email: "ines.brandt@example.com",
  startDate: "2026-02-02",
  accountId: null,
};

/** Adds `input`, by Alice, and resolves to its id. */
async function add(input: WorkerInput) {
  const added = await data.addWorker(input);
  if (!added.ok) throw new Error(`Couldn't add ${input.name}`);
  return added.value.id;
}

// Ines is added, edited, Archived and Restored.
const inesId = await add(ines);
await data.editWorker(inesId, { ...ines, role: "Decorator" });
await data.archiveWorker(inesId);
await data.restoreWorker(inesId);

// Paolo has 13 Changes, so two pages: added, then 12 edits.
const paolo = { ...ines, name: "Paolo Ferri", email: "paolo@example.com" };
const paoloId = await add(paolo);
for (let i = 1; i <= 12; i++) {
  await data.editWorker(paoloId, { ...paolo, location: `Site ${i}` });
}

const seeded = (name: string) =>
  workers.find((worker) => worker.name === name)!;

/** The root: the page, and the address it's at, for `location()`. */
function Root() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(workerDataContext, data);
  return withFga(context);
}

/** Worker's routes under a root whose loader gives `shellOrigin`. */
function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin: "https://shell.example" }),
        Component: Root,
        children: [
          {
            Component: Workers,
            loader: workersLoader,
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "/workers/:id",
                Component: Worker,
                loader: workerLoader,
                action: workerAction,
                children: [
                  { index: true, Component: WorkerNotes, loader: notesLoader },
                  {
                    path: "changes",
                    Component: WorkerChanges,
                    loader: changesLoader,
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () =>
  within(screen.getByRole("region", { name: "Selected worker" }));
const tab = (name: string) =>
  within(pane().getByRole("navigation", { name: "Worker" })).getByRole("link", {
    name,
  });
const pager = () =>
  within(pane().getByRole("navigation", { name: "Changes pages" }));

/** Each Change shown, top to bottom. */
async function changes() {
  const list = await screen.findByRole("list", { name: "Changes" });
  return within(list)
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list);
}

/** A Change's heading line: its kind's label and its Author. */
const heading = (change: HTMLElement) =>
  change.querySelector("header")!.textContent;

/** A Change's fields, as label and value text. */
const fields = (change: HTMLElement) =>
  [...change.querySelectorAll("dt")].map((label) => [
    label.textContent,
    label.nextElementSibling!.textContent,
  ]);

describe("a Worker's Changes tab", () => {
  it("is the tab after Notes, marked current at /changes, keeping the list's search", async () => {
    renderAt(`/workers/${inesId}/changes?q=brandt`);

    await changes();
    expect(
      within(pane().getByRole("navigation", { name: "Worker" }))
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Notes", "Changes"]);
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/workers/${inesId}/changes?q=brandt`,
    );
    expect(tab("Notes")).toHaveAttribute("href", `/workers/${inesId}?q=brandt`);
    expect(tab("Notes")).not.toHaveAttribute("aria-current");
  });

  it("keeps the Worker's details in the header above it", async () => {
    renderAt(`/workers/${inesId}/changes`);

    await changes();
    const header = pane()
      .getByRole("heading", { name: "Ines Brandt" })
      .closest("header")!;
    expect(within(header).getByText("Decorator")).toBeInTheDocument();
    expect(within(header).getByText("Not allocated")).toBeInTheDocument();
    expect(
      within(header)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Location", "Country", "Email", "Started", "Pay group"]);
    expect(within(header).getByText("Leipzig")).toBeInTheDocument();
    expect(
      within(header).getByRole("link", { name: "ines.brandt@example.com" }),
    ).toHaveAttribute("href", "mailto:ines.brandt@example.com");
    expect(within(header).getByText("2 Feb 2026")).toBeInTheDocument();
  });

  it("shows the Service date and Leaving date beside the Start date in the header, when there are any", async () => {
    const id = await add({
      ...ines,
      name: "Efua Asante",
      email: "efua.asante@example.com",
      serviceDate: "2021-02-02",
      leavingDate: "2027-03-31",
    });
    renderAt(`/workers/${id}/changes`);

    await changes();
    const header = pane()
      .getByRole("heading", { name: "Efua Asante" })
      .closest("header")!;
    expect(
      within(header)
        .getAllByRole("term")
        .map((term) => [
          term.textContent,
          term.nextElementSibling!.textContent,
        ]),
    ).toEqual(
      expect.arrayContaining([
        ["Started", "2 Feb 2026"],
        ["Service date", "2 Feb 2021"],
        ["Leaving", "31 Mar 2027"],
      ]),
    );
    expect(
      within(header)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual([
      "Location",
      "Country",
      "Email",
      "Started",
      "Service date",
      "Leaving",
      "Pay group",
    ]);
  });

  it("marks Changes current with a trailing slash", async () => {
    renderAt(`/workers/${inesId}/changes/`);

    await changes();
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
  });

  it("shows each Change newest first: its kind, its Author, when, and before → after for each field it changed", async () => {
    renderAt(`/workers/${inesId}/changes`);

    const [restored, archived, edited, added] = await changes();
    expect((await changes()).map(heading)).toEqual([
      "RestoredAlice",
      "ArchivedAlice",
      "EditedAlice",
      "AddedAlice",
    ]);
    expect(fields(restored)).toEqual([]);
    expect(fields(archived)).toEqual([]);
    expect(fields(edited)).toEqual([["Role", "Painter → Decorator"]]);
    expect(fields(added)).toEqual([
      ["Name", "Ines Brandt"],
      ["Role", "Painter"],
      ["Account", "None"],
      ["Pay group", "None"],
      ["Location", "Leipzig"],
      ["Status", "Active"],
      ["Country", "Germany"],
      ["Region", "—"],
      ["Email", "ines.brandt@example.com"],
      ["Start date", "2 Feb 2026"],
      ["Service date", "—"],
      ["Leaving date", "—"],
      ["Archived", "No"],
    ]);
  });

  it("shows when each Change was, relative to now, with the exact time on hover", async () => {
    renderAt(`/workers/${inesId}/changes`);

    const [restored] = await changes();
    const time = restored.querySelector("time")!;
    expect(time).toHaveAttribute(
      "dateTime",
      expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    );
    expect(time).toHaveAttribute("title", expect.stringMatching(/\d{4}/));
    expect(time.textContent).toMatch(/now|second|minute/);
  });

  it("starts a History from before it was kept with “History starts here”, by System", async () => {
    const sanne = seeded("Sanne Visser");
    // In place of the `added` Change the seed starts her History with.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", sanne.id)
      .execute();
    await owner
      .insertInto("history")
      .values({
        id: "01KH00000000000000000000ST",
        recordKind: "worker",
        recordId: sanne.id,
        version: 1,
        kind: "started",
        author: JSON.stringify(SYSTEM),
        before: null,
        after: JSON.stringify({ name: sanne.name, role: sanne.role }),
      })
      .execute();
    renderAt(`/workers/${sanne.id}/changes`);

    const [started] = await changes();
    expect(heading(started)).toBe("History starts hereSystem");
    expect(fields(started)).toEqual([
      ["Name", "Sanne Visser"],
      ["Role", "Site supervisor"],
    ]);
  });

  it("shows an email System moved for an Email change, giving the reason", async () => {
    const lena = { ...ines, name: "Lena Moved", email: "lena@old.test" };
    const id = await add(lena);
    await moveWorkerEmail(db, memoryPublisher(), fakeWriter(), {
      from: "lena@old.test",
      to: "lena@new.test",
    });
    renderAt(`/workers/${id}/changes`);

    const [moved, added] = await changes();
    expect(heading(moved)).toBe("EditedSystemEmail change");
    expect(fields(moved)).toEqual([["Email", "lena@old.test → lena@new.test"]]);
    expect(heading(added)).toBe("AddedAlice");
  });

  it("shows the History of an Archived Worker", async () => {
    const tendai = seeded("Tendai Moyo");
    await data.archiveWorker(tendai.id);
    renderAt(`/workers/${tendai.id}/changes`);

    const [archived] = await changes();
    expect(heading(archived)).toBe("ArchivedAlice");
    expect(pane().getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(tab("Changes")).toHaveAttribute("aria-current", "page");
  });

  it("shows a seeded Worker's History starting with its `added` Change, by System", async () => {
    renderAt(`/workers/${seeded("Mariana Quispe").id}/changes`);

    expect((await changes()).map(heading)).toEqual(["AddedSystem"]);
  });

  it("says when a Worker has no Changes recorded yet", async () => {
    const lotte = seeded("Lotte Peeters");
    // Every Worker's History starts with a Change, so only a test can empty
    // one.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", lotte.id)
      .execute();
    renderAt(`/workers/${lotte.id}/changes`);

    expect(
      await screen.findByText("No changes recorded yet"),
    ).toBeInTheDocument();
    expect(pane().queryByRole("list", { name: "Changes" })).toBeNull();
  });
});

describe("how a Worker's Change shows its fields", () => {
  const account = (name: string) => accounts.find((a) => a.name === name)!;
  const acme = account("Acme Construction");
  const brightside = account("Brightside Homes");
  const unknownId = "01KH00000000000000000000ZZ";

  /** Adds a Change to the History of the Worker with `id`, as a deploy might. */
  const insertChange = (
    id: string,
    version: number,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
  ) =>
    owner
      .insertInto("history")
      .values({
        // Unique to the Worker: its own id's, but for the end.
        id: `${id.slice(0, 24)}ED`,
        recordKind: "worker",
        recordId: id,
        version,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify(before),
        after: JSON.stringify(after),
      })
      .execute();

  it("shows status, country, Region and start date as the header does", async () => {
    const kofi = {
      ...ines,
      name: "Kofi Mensah",
      email: "kofi.mensah@example.com",
    };
    const id = await add(kofi);
    await data.editWorker(id, {
      ...kofi,
      status: "On leave",
      country: "GH",
      region: "GH-AA",
      startDate: "2026-03-09",
    });
    renderAt(`/workers/${id}/changes`);

    const [edited] = await changes();
    expect(fields(edited)).toEqual([
      ["Status", "Active → On leave"],
      ["Country", "Germany → Ghana"],
      ["Region", "— → Greater Accra"],
      ["Start date", "2 Feb 2026 → 9 Mar 2026"],
    ]);
    const status = within(edited).getByText("Status").nextElementSibling!;
    expect(status.querySelectorAll('[data-slot="badge"]')).toHaveLength(2);
    const country = within(edited).getByText("Country").nextElementSibling!;
    expect(
      country.querySelectorAll('[data-slot="country-with-flag"]'),
    ).toHaveLength(2);
  });

  it("shows setting, changing and clearing a Leaving date as dates", async () => {
    const ama = {
      ...ines,
      name: "Ama Owusu",
      email: "ama.owusu@example.com",
    };
    const id = await add(ama);
    for (const leavingDate of ["2027-03-31", "2027-06-30", null]) {
      await data.editWorker(id, { ...ama, leavingDate });
    }
    renderAt(`/workers/${id}/changes`);

    const [cleared, changed, set] = await changes();
    expect(fields(set)).toEqual([["Leaving date", "— → 31 Mar 2027"]]);
    expect(fields(changed)).toEqual([
      ["Leaving date", "31 Mar 2027 → 30 Jun 2027"],
    ]);
    expect(fields(cleared)).toEqual([["Leaving date", "30 Jun 2027 → —"]]);
  });

  it("shows setting, changing and clearing a Service date as dates", async () => {
    const adwoa = {
      ...ines,
      name: "Adwoa Boateng",
      email: "adwoa.boateng@example.com",
    };
    const id = await add(adwoa);
    for (const serviceDate of ["2021-02-02", "2020-02-02", null]) {
      await data.editWorker(id, { ...adwoa, serviceDate });
    }
    renderAt(`/workers/${id}/changes`);

    const [cleared, changed, set] = await changes();
    expect(fields(set)).toEqual([["Service date", "— → 2 Feb 2021"]]);
    expect(fields(changed)).toEqual([
      ["Service date", "2 Feb 2021 → 2 Feb 2020"],
    ]);
    expect(fields(cleared)).toEqual([["Service date", "2 Feb 2020 → —"]]);
  });

  it("shows a change of Account by each Account's current name, linked to it in Account through the Shell", async () => {
    const zainab = {
      ...ines,
      name: "Zainab Bello",
      email: "zainab.bello@example.com",
    };
    const id = await add(zainab);
    await data.editWorker(id, { ...zainab, accountId: acme.id });
    await data.editWorker(id, { ...zainab, accountId: brightside.id });
    renderAt(`/workers/${id}/changes`);

    const [toBrightside, toAcme] = await changes();
    expect(fields(toBrightside)).toEqual([
      ["Account", "Acme Construction → Brightside Homes"],
    ]);
    expect(fields(toAcme)).toEqual([["Account", "None → Acme Construction"]]);
    expect(
      within(toBrightside).getByRole("link", { name: "Acme Construction" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/account/accounts/${acme.id}`,
    );
    expect(
      within(toBrightside).getByRole("link", { name: "Brightside Homes" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/account/accounts/${brightside.id}`,
    );
  });

  it("shows an Account Worker's Copy doesn't know as “Unknown account”, still linked", async () => {
    const id = await add({
      ...ines,
      name: "Oskar Lind",
      email: "oskar.lind@example.com",
    });
    await insertChange(id, 2, { accountId: null }, { accountId: unknownId });
    renderAt(`/workers/${id}/changes`);

    const [edited] = await changes();
    expect(fields(edited)).toEqual([["Account", "None → Unknown account"]]);
    expect(
      within(edited).getByRole("link", { name: "Unknown account" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/account/accounts/${unknownId}`,
    );
  });

  it("shows a field it doesn't recognise, or a value it can't format, by its key and raw value", async () => {
    const id = await add({
      ...ines,
      name: "Wren Adair",
      email: "wren.adair@example.com",
    });
    await insertChange(
      id,
      2,
      { country: "DE", startDate: "2026-02-02", shoeSize: null },
      { country: "ZZ", startDate: "soon", shoeSize: { uk: 9 } },
    );
    renderAt(`/workers/${id}/changes`);

    const [edited] = await changes();
    expect(fields(edited)).toEqual([
      ["Country", "Germany → ZZ"],
      ["Start date", "2 Feb 2026 → soon"],
      ["shoeSize", '— → {"uk":9}'],
    ]);
  });

  it("shows a status it doesn't know by its raw value, not as a badge", async () => {
    const id = await add({
      ...ines,
      name: "Ilse Brandt",
      email: "ilse.brandt@example.com",
    });
    await insertChange(id, 2, { status: "Active" }, { status: "Retired" });
    renderAt(`/workers/${id}/changes`);

    const [edited] = await changes();
    expect(fields(edited)).toEqual([["Status", "Active → Retired"]]);
    const status = within(edited).getByText("Status").nextElementSibling!;
    expect(status.querySelectorAll('[data-slot="badge"]')).toHaveLength(1);
  });
});

describe("the Changes tab's pages", () => {
  it("shows 10 Changes, then Page 1 of 2 with Next to changes-page=2", async () => {
    renderAt(`/workers/${paoloId}/changes`);

    expect(await changes()).toHaveLength(10);
    expect(heading((await changes())[0])).toBe("EditedAlice");
    expect(pager().getByText("Page 1 of 2")).toBeInTheDocument();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      `/workers/${paoloId}/changes?changes-page=2`,
    );
  });

  it("steps to the next page, keeping the list's search, which the other links keep without changes-page", async () => {
    renderAt(`/workers/${paoloId}/changes?q=paolo&page=1&size=5`);
    await changes();

    fireEvent.click(pager().getByRole("link", { name: "Next page" }));

    await waitFor(() =>
      expect(pager().getByText("Page 2 of 2")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("location").textContent).toBe(
      `/workers/${paoloId}/changes?q=paolo&size=5&changes-page=2`,
    );
    const shown = await changes();
    expect(shown.map(heading)).toEqual([
      "EditedAlice",
      "EditedAlice",
      "AddedAlice",
    ]);
    expect(tab("Changes")).toHaveAttribute(
      "href",
      `/workers/${paoloId}/changes?q=paolo&size=5`,
    );
    expect(tab("Notes")).toHaveAttribute(
      "href",
      `/workers/${paoloId}?q=paolo&size=5`,
    );
    expect(pane().getByRole("link", { name: "All workers" })).toHaveAttribute(
      "href",
      "/?q=paolo&size=5",
    );
  });

  it("shows the last page for one past the end", async () => {
    renderAt(`/workers/${paoloId}/changes?changes-page=9`);

    expect(await changes()).toHaveLength(3);
    expect(pager().getByText("Page 2 of 2")).toBeInTheDocument();
  });
});
