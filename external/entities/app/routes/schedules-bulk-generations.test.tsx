import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { runBulkGeneration } from "../data/bulk-generation-run.server";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
await holdCountryYears(owner, "EE", { 2026: {}, 2027: {}, 2028: {} });

const as = (name: string) =>
  createEntitiesData(
    db,
    { id: `auth0|${newId()}`, name, email: "user@example.com" },
    memoryPublisher(),
  );

async function start(data: ReturnType<typeof as>, payGroupId: string) {
  const started = await data.startBulkGeneration(
    {
      kind: "pay-group",
      payGroupId,
    },
    "all",
  );
  if (!started.ok) throw new Error(started.failure);
  return started.value.id;
}

const listed = async () =>
  within(
    await screen.findByRole("list", { name: "Recent Bulk generations" }),
  ).findAllByRole("listitem");

describe("/schedules/bulk-generations", () => {
  afterEach(() => void vi.unstubAllEnvs());

  it("says there are none yet", async () => {
    renderAt("/schedules/bulk-generations", as("Alice"));

    expect(await screen.findByText("No Bulk generations yet")).toBeVisible();
  });

  it("lists everyone's, latest first, with what each covers, who started it, when in the reader's zone, and how it stands", async () => {
    vi.stubEnv("TZ", "America/New_York");
    const alice = as("Alice");
    const added = await addSchedulablePayGroup(owner, alice, "EE");
    const finished = await start(alice, added.payGroupId);
    await runBulkGeneration(db, { id: finished, launch: 1 });
    const stopped = await start(as("Bob"), added.payGroupId);
    const running = await start(alice, added.payGroupId);
    const startedAt = async (id: string, at: string, scope = {}) =>
      owner
        .updateTable("bulkGenerations")
        .set({ startedAt: new Date(at), ...scope })
        .where("id", "=", id)
        .execute();
    await startedAt(finished, "2026-12-09T08:00:00Z", {
      scope: "all-legal-entities",
      payGroupId: null,
    });
    await startedAt(stopped, "2026-12-10T09:30:00Z", {
      scope: "legal-entity",
      payGroupId: null,
      legalEntityId: added.legalEntityId,
      launchedAt: new Date("2026-01-01T00:00:00Z"),
    });
    await startedAt(running, "2026-12-11T12:00:00Z");
    renderAt("/schedules/bulk-generations?q=payroll", as("Carol"));

    const items = await listed();
    expect(items.map(({ textContent }) => textContent)).toEqual([
      expect.stringMatching(
        /^Every Cycle of Monthly · Payroll \w+ Ltd.*Running.*Alice, 11 Dec 2026, 07:00$/,
      ),
      expect.stringMatching(
        /^Every Pay group of Payroll \w+ Ltd.*Stopped.*Bob, 10 Dec 2026, 04:30$/,
      ),
      expect.stringMatching(
        /^Every Legal Entity.*Finished.*Alice, 9 Dec 2026, 03:00$/,
      ),
    ]);

    const link = within(items[2]!).getByRole("link");
    expect(link).toHaveAttribute(
      "href",
      `/schedules/bulk-generations/${finished}?q=payroll`,
    );
    fireEvent.click(link);
    expect(
      await screen.findByRole("article", { name: "Bulk generation" }),
    ).toHaveTextContent("Finished");
  });

  it("is reached from Schedules by an Administrator, and offered to no one else", async () => {
    const data = as("Alice");
    renderAt("/schedules?q=payroll", data);
    fireEvent.click(
      await screen.findByRole("link", { name: "Recent Bulk generations" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Recent Bulk generations" }),
    ).toBeVisible();
    cleanup();

    renderAt("/schedules", data, { grants: { "app:entities": ["can_view"] } });
    await screen.findByRole("region", { name: "Schedules" });
    expect(
      screen.queryByRole("link", { name: "Recent Bulk generations" }),
    ).not.toBeInTheDocument();
  });
});
