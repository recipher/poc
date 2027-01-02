import { testDb } from "@poc/db/testing";
import { serverError } from "@poc/ui/react-router.testing";
import { queryToast, findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { location, renderAt } from "../test/render";

// The tests edit, Remove and restore Holidays, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);

const system = { id: "system", name: "System", email: "" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

/** What Sync last said of a Holiday, and whether HolidayAPI still lists it. */
interface SyncSaid {
  name: string;
  date: string;
  observed?: string | null;
  regions?: string[];
  listed?: boolean;
}

/**
 * Adds a Holiday to the United Kingdom's 2026 as Sync would, with what Sync
 * `said`. `shown`, if given, is how an Administrator has Corrected it
 * since; `markers` sets its Removed and Dropped.
 */
async function synced(
  said: SyncSaid,
  shown?: Partial<Omit<SyncSaid, "listed">>,
  markers: { removed?: boolean; dropped?: boolean } = {},
) {
  const id = `01KC${String(Math.random()).slice(2, 24).padEnd(22, "0")}`;
  const values = {
    name: said.name,
    date: said.date,
    observed: said.observed ?? null,
    regions: said.regions ?? [],
  };
  await owner
    .insertInto("holidays")
    .values({
      id,
      country: "GB",
      year: 2026,
      ...values,
      ...shown,
      corrected: shown !== undefined,
      ...markers,
      uuid: crypto.randomUUID(),
      syncedName: values.name,
      syncedDate: values.date,
      syncedObserved: values.observed,
      syncedRegions: values.regions,
      syncedListed: said.listed ?? true,
      createdBy: system,
      updatedBy: shown ? user : system,
    })
    .execute();
  return id;
}

const holiday = (name: string) => within(screen.getByRole("article", { name }));
const form = (name: string) =>
  within(screen.getByRole("region", { name: `Edit ${name}` }));
const note =
  "Saving a change makes this Holiday Corrected: Sync will leave it as you edit it until you restore it.";

/** The Holiday's Changes, newest first, as kind, Author and fields. */
async function changes(id: string) {
  const { changes } = await data.listChanges(id);
  return changes.map(({ kind, by, before, after }) => ({
    change: `${kind} by ${by.name}`,
    before,
    after,
  }));
}

describe("editing a Synced Holiday", () => {
  it("says, above Save, that saving a change makes it Corrected", async () => {
    const id = await synced({ name: "Christmas Day", date: "2026-12-25" });
    renderAt(`/countries/gb/2026/holidays/${id}/edit`, data);

    await screen.findByRole("region", { name: "Edit Christmas Day" });
    expect(form("Christmas Day").getByText(note)).toBeInTheDocument();
  });

  it("doesn't say so once it's Corrected", async () => {
    const corrected = await synced(
      { name: "Boxing Day", date: "2026-12-26" },
      { name: "St Stephen's Day" },
    );
    renderAt(`/countries/gb/2026/holidays/${corrected}/edit`, data);

    await screen.findByRole("region", { name: "Edit St Stephen's Day" });
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("doesn't say so for an Added Holiday", async () => {
    const added = await data.addHoliday("GB", 2026, {
      name: "Burns Night",
      date: "2026-01-25",
      observed: null,
    });
    renderAt(`/countries/gb/2026/holidays/${added.id}/edit`, data);

    await screen.findByRole("region", { name: "Edit Burns Night" });
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("makes it Corrected with a real edit, with one Change saying so", async () => {
    const id = await synced({ name: "Easter Monday", date: "2026-04-06" });
    renderAt(`/countries/gb/2026/holidays/${id}/edit`, data);
    await screen.findByRole("region", { name: "Edit Easter Monday" });

    fireEvent.change(form("Easter Monday").getByLabelText("Name"), {
      target: { value: "Easter Bank Holiday" },
    });
    fireEvent.click(
      form("Easter Monday").getByRole("button", { name: "Save" }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Saved Easter Bank Holiday",
    );
    await waitFor(() =>
      expect(
        holiday("Easter Bank Holiday").getByText("Corrected"),
      ).toBeInTheDocument(),
    );
    expect((await changes(id))[0]).toEqual({
      change: "edited by Alice",
      before: { name: "Easter Monday", corrected: false },
      after: { name: "Easter Bank Holiday", corrected: true },
    });
    expect(location()).toBe(`/countries/gb/2026/holidays/${id}`);
  });
});

/** The open Holiday's Details, as label and value text. */
async function details(name: string) {
  const page = within(await screen.findByRole("article", { name }));
  return Object.fromEntries(
    [...page.getByText("Date").closest("dl")!.querySelectorAll("dt")].map(
      (label) => [label.textContent, label.nextElementSibling!.textContent],
    ),
  );
}

describe("a Corrected Holiday's Details", () => {
  it("shows HolidayAPI's value under each field it differs in", async () => {
    await owner
      .insertInto("regions")
      .values({ code: "GB-SCT", country: "GB", name: "Scotland" })
      .onConflict((oc) => oc.doNothing())
      .execute();
    const id = await synced(
      { name: "May Day", date: "2026-05-05", observed: "2026-05-06" },
      { name: "Early May Bank Holiday", observed: null, regions: ["GB-SCT"] },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    expect(await details("Early May Bank Holiday")).toEqual({
      Name: "Early May Bank HolidayHolidayAPI: May Day",
      Date: "5 May 2026",
      "Observed date": "NoneHolidayAPI: 6 May 2026",
      Regions: "ScotlandHolidayAPI: Nationwide",
    });
    expect(
      screen.queryByText("HolidayAPI no longer lists this Holiday."),
    ).not.toBeInTheDocument();
  });

  it("says when HolidayAPI no longer lists it", async () => {
    const id = await synced(
      { name: "Battle of the Boyne", date: "2026-07-13", listed: false },
      { name: "The Twelfth" },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    await screen.findByRole("article", { name: "The Twelfth" });
    expect(
      holiday("The Twelfth").getByText(
        "HolidayAPI no longer lists this Holiday.",
      ),
    ).toBeInTheDocument();
  });

  it("shows only its own values while it's untouched by hand", async () => {
    const id = await synced({ name: "Good Friday", date: "2026-04-03" });
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    expect(await details("Good Friday")).toEqual({
      Name: "Good Friday",
      Date: "3 Apr 2026",
      Regions: "Nationwide",
    });
  });
});

/** The open Holiday's actions, by name, links and buttons alike. */
const actions = (name: string) =>
  [
    ...holiday(name).queryAllByRole("link"),
    ...holiday(name).queryAllByRole("button"),
  ]
    .sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map((action) => action.textContent)
    .filter((label) => ["Edit", "Remove", "Restore"].includes(label!));

describe("a Holiday's actions, by its state", () => {
  it("are Edit and Remove for a Synced Holiday untouched by hand", async () => {
    const id = await synced({ name: "Whit Monday", date: "2026-05-25" });
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    await screen.findByRole("article", { name: "Whit Monday" });
    expect(actions("Whit Monday")).toEqual(["Edit", "Remove"]);
  });

  it("are Edit, Remove and Restore for a Corrected one", async () => {
    const id = await synced(
      { name: "Lammas", date: "2026-08-01" },
      { name: "Lughnasadh" },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    await screen.findByRole("article", { name: "Lughnasadh" });
    expect(actions("Lughnasadh")).toEqual(["Edit", "Remove", "Restore"]);
  });

  it("are Edit and Remove for an Added one", async () => {
    const { id } = await data.addHoliday("GB", 2026, {
      name: "Hogmanay",
      date: "2026-12-31",
      observed: null,
    });
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    await screen.findByRole("article", { name: "Hogmanay" });
    expect(actions("Hogmanay")).toEqual(["Edit", "Remove"]);
  });

  it("are Restore only for a Removed one, Corrected or not", async () => {
    const id = await synced(
      { name: "Candlemas", date: "2026-02-02" },
      { name: "Imbolc" },
      { removed: true },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    await screen.findByRole("article", { name: "Imbolc" });
    expect(actions("Imbolc")).toEqual(["Restore"]);
  });

  it("are none for a Dropped one, read-only", async () => {
    const id = await synced(
      { name: "Royal Wedding", date: "2026-04-29", listed: false },
      undefined,
      { dropped: true },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);

    await screen.findByRole("article", { name: "Royal Wedding" });
    expect(actions("Royal Wedding")).toEqual([]);
    expect(holiday("Royal Wedding").getByText("Dropped")).toBeInTheDocument();
  });
});

/** Clicks Restore, and returns the dialog it opens. */
async function openRestore(name: string) {
  fireEvent.click(holiday(name).getByRole("button", { name: "Restore" }));
  return within(
    await screen.findByRole("dialog", { name: `Restore ${name}?` }),
  );
}

describe("restoring a Corrected Holiday", () => {
  it("asks first, listing the edits that would be lost, then hands it back to Sync as one Change", async () => {
    const id = await synced(
      { name: "May Day", date: "2026-05-04", observed: "2026-05-05" },
      { name: "Early May Bank Holiday", date: "2026-05-01", observed: null },
    );
    renderAt(`/countries/gb/2026/holidays/${id}?q=uni`, data);
    await screen.findByRole("article", { name: "Early May Bank Holiday" });

    const dialog = await openRestore("Early May Bank Holiday");
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      /^It goes back to Sync, undoing these edits: .* You can edit it again\.$/,
    );
    expect(
      dialog.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual([
      "Name: Early May Bank Holiday → May Day",
      "Date: 1 May 2026 → 4 May 2026",
      "Observed date: None → 5 May 2026",
    ]);
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));

    expect(await findToast("status")).toHaveTextContent(
      "Restored Early May Bank Holiday",
    );
    await screen.findByRole("article", { name: "May Day" });
    expect(holiday("May Day").queryByText("Corrected")).not.toBeInTheDocument();
    expect(await details("May Day")).toEqual({
      Name: "May Day",
      Date: "4 May 2026",
      "Observed date": "5 May 2026",
      Regions: "Nationwide",
    });
    expect(actions("May Day")).toEqual(["Edit", "Remove"]);
    expect(location()).toBe(`/countries/gb/2026/holidays/${id}?q=uni`);
    expect(await changes(id)).toEqual([
      {
        change: "edited by Alice",
        before: {
          name: "Early May Bank Holiday",
          date: "2026-05-01",
          observed: null,
          corrected: true,
        },
        after: {
          name: "May Day",
          date: "2026-05-04",
          observed: "2026-05-05",
          corrected: false,
        },
      },
    ]);
  });

  it("Drops it when HolidayAPI no longer lists it, saying so first", async () => {
    const id = await synced(
      { name: "Jubilee", date: "2026-06-02", listed: false },
      { name: "Platinum Jubilee" },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Platinum Jubilee" });

    const dialog = await openRestore("Platinum Jubilee");
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      /^It goes back to Sync, undoing these edits: /,
    );
    expect(
      dialog.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["Name: Platinum Jubilee → Jubilee"]);
    expect(
      dialog.getByText(
        "HolidayAPI no longer lists it, so restoring it Drops it. You can’t undo this.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));

    expect(await findToast("status")).toHaveTextContent(
      "Restored Platinum Jubilee: HolidayAPI no longer lists it, so it’s Dropped",
    );
    await screen.findByRole("article", { name: "Jubilee" });
    expect(holiday("Jubilee").getByText("Dropped")).toBeInTheDocument();
    expect(actions("Jubilee")).toEqual([]);
    expect((await changes(id))[0]).toEqual({
      change: "edited by Alice",
      before: { name: "Platinum Jubilee", corrected: true, dropped: false },
      after: { name: "Jubilee", corrected: false, dropped: true },
    });
  });

  it.each([
    ["restores", true, "Restored Accession Day", false],
    [
      "Drops",
      false,
      "Restored Accession Day: HolidayAPI no longer lists it, so it’s Dropped",
      true,
    ],
  ])(
    "%s it without asking when its values are HolidayAPI's, and says so",
    async (_, listed, toast, dropped) => {
      const id = await synced(
        { name: "Accession Day", date: "2026-09-08", listed },
        {},
      );
      renderAt(`/countries/gb/2026/holidays/${id}`, data);
      await screen.findByRole("article", { name: "Accession Day" });

      fireEvent.click(
        holiday("Accession Day").getByRole("button", { name: "Restore" }),
      );

      expect((await findToast("status")).textContent).toBe(toast);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect((await changes(id))[0]!.after).toMatchObject({
        corrected: false,
        ...(dropped && { dropped }),
      });
    },
  );

  it("keeps the calendar's view through Save, Remove and Restore", async () => {
    const id = await synced({ name: "Plough Monday", date: "2026-01-12" });
    const own = `/countries/gb/2026/holidays/${id}?view=calendar`;
    renderAt(own.replace("?", "/edit?"), data);
    await screen.findByRole("region", { name: "Edit Plough Monday" });
    fireEvent.change(form("Plough Monday").getByLabelText("Name"), {
      target: { value: "Plough Day" },
    });
    fireEvent.click(
      form("Plough Monday").getByRole("button", { name: "Save" }),
    );
    await screen.findByRole("article", { name: "Plough Day" });
    expect(location()).toBe(own);

    fireEvent.click(
      holiday("Plough Day").getByRole("button", { name: "Remove" }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Remove",
      }),
    );
    await waitFor(() => expect(actions("Plough Day")).toEqual(["Restore"]));
    expect(location()).toBe(own);

    const dialog = await openRestore("Plough Day");
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));
    await screen.findByRole("article", { name: "Plough Monday" });
    expect(location()).toBe(own);
  });

  it("clears Removed and Corrected at once on a Removed one", async () => {
    const id = await synced(
      { name: "St David's Day", date: "2026-03-01" },
      { name: "Dydd Gŵyl Dewi" },
      { removed: true },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Dydd Gŵyl Dewi" });

    const dialog = await openRestore("Dydd Gŵyl Dewi");
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));

    expect(await findToast("status")).toHaveTextContent(
      "Restored Dydd Gŵyl Dewi",
    );
    await screen.findByRole("article", { name: "St David's Day" });
    expect(
      holiday("St David's Day").queryByRole("list", { name: "Badges" }),
    ).not.toBeInTheDocument();
    expect((await changes(id))[0]).toEqual({
      change: "edited by Alice",
      before: { name: "Dydd Gŵyl Dewi", removed: true, corrected: true },
      after: { name: "St David's Day", removed: false, corrected: false },
    });
  });

  it("succeeds quietly when someone else restored it first, leaving no Change", async () => {
    const id = await synced(
      { name: "Lady Day", date: "2026-03-25" },
      { name: "Feast of the Annunciation" },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Feast of the Annunciation" });
    await createHolidaysData(db, {
      id: "auth0|bob",
      name: "Bob",
      email: "bob@example.com",
    }).restoreHoliday(id);

    const dialog = await openRestore("Feast of the Annunciation");
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));

    expect(await findToast("status")).toHaveTextContent(
      "Restored Feast of the Annunciation",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect((await changes(id)).map(({ change }) => change)).toEqual([
      "edited by Bob",
    ]);
  });
});

describe("restoring a Removed Synced Holiday untouched by hand", () => {
  it("lifts the Remove without asking", async () => {
    const id = await synced(
      { name: "Trinity Sunday", date: "2026-05-31" },
      undefined,
      { removed: true },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Trinity Sunday" });

    fireEvent.click(
      holiday("Trinity Sunday").getByRole("button", { name: "Restore" }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Restored Trinity Sunday",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await changes(id))[0]).toEqual({
      change: "edited by Alice",
      before: { removed: true },
      after: { removed: false },
    });
  });
});

describe("restoring a Removed Holiday HolidayAPI no longer lists", () => {
  it("Drops it without asking, as no edits would be lost, and says so", async () => {
    const id = await synced(
      { name: "Oak Apple Day", date: "2026-05-29", listed: false },
      undefined,
      { removed: true },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Oak Apple Day" });

    fireEvent.click(
      holiday("Oak Apple Day").getByRole("button", { name: "Restore" }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Restored Oak Apple Day: HolidayAPI no longer lists it, so it’s Dropped",
    );
    await waitFor(() => expect(actions("Oak Apple Day")).toEqual([]));
  });
});

describe("a restore that asked and fails unexpectedly", () => {
  it("keeps its dialog open, saying so inside", async () => {
    const id = await synced(
      { name: "Michaelmas", date: "2026-09-29" },
      { name: "Feast of St Michael" },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data, {
      server: serverError,
    });
    await screen.findByRole("article", { name: "Feast of St Michael" });

    const dialog = await openRestore("Feast of St Michael");
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Feast of St Michael: something went wrong. Try again.",
    );
  });
});

describe("a Dropped Holiday", () => {
  it("is listed under Show removed, struck through with its badge", async () => {
    const id = await synced(
      { name: "Millennium Day", date: "2026-01-02", listed: false },
      undefined,
      { dropped: true },
    );
    renderAt(`/countries/gb/2026?removed=1`, data);

    const row = within(
      await screen.findByRole("region", { name: "Holidays" }),
    ).getByRole("link", { name: /Millennium Day/ });
    expect(
      within(row).getByText("Millennium Day", { selector: "s" }),
    ).toBeInTheDocument();
    expect(within(row).getByText("Dropped")).toBeInTheDocument();
    expect(row).toHaveAttribute(
      "href",
      `/countries/gb/2026/holidays/${id}?removed=1`,
    );
  });

  it("leaves an Edit saved after Sync Dropped it for its read-only page, saying so", async () => {
    const id = await synced({ name: "Plough Monday", date: "2026-01-12" });
    renderAt(`/countries/gb/2026/holidays/${id}/edit`, data);
    await screen.findByRole("region", { name: "Edit Plough Monday" });
    await owner
      .updateTable("holidays")
      .set({ dropped: true, syncedListed: false })
      .where("id", "=", id)
      .execute();

    fireEvent.change(form("Plough Monday").getByLabelText("Name"), {
      target: { value: "Plough Day" },
    });
    fireEvent.click(
      form("Plough Monday").getByRole("button", { name: "Save" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Plough Monday: Sync Dropped it",
    );
    await screen.findByRole("article", { name: "Plough Monday" });
    expect(actions("Plough Monday")).toEqual([]);
    expect(location()).toBe(`/countries/gb/2026/holidays/${id}`);
  });

  it("isn't restored once Sync Dropped it, saying so rather than that it was", async () => {
    const id = await synced(
      { name: "Twelfth Night", date: "2026-01-05" },
      { name: "Epiphany Eve" },
    );
    renderAt(`/countries/gb/2026/holidays/${id}`, data);
    await screen.findByRole("article", { name: "Epiphany Eve" });
    await owner
      .updateTable("holidays")
      .set({ dropped: true, syncedListed: false })
      .where("id", "=", id)
      .execute();

    const dialog = await openRestore("Epiphany Eve");
    fireEvent.click(dialog.getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Epiphany Eve: Sync Dropped it",
    );
    await waitFor(() => expect(actions("Epiphany Eve")).toEqual([]));
    expect(queryToast("status")).not.toBeInTheDocument();
    expect(location()).toBe(`/countries/gb/2026/holidays/${id}`);
  });
});
