import { describe, expect, it } from "vitest";

import { FgaUnavailable } from "./asker.ts";
import { administratorGrants, fakeAsker, memoryListCache } from "./testing.ts";

describe("fakeAsker", () => {
  const grants = {
    "app:worker": ["can_view"],
    "account:1": ["can_view", "can_edit"],
  };

  it("answers check from its grants", async () => {
    const fga = fakeAsker(grants);

    expect(await fga.check("account:1", "can_edit")).toBe(true);
    expect(await fga.check("account:1", "can_archive")).toBe(false);
    expect(await fga.check("account:2", "can_edit", { mutation: true })).toBe(
      false,
    );
  });

  it("answers can by name", async () => {
    expect(
      await fakeAsker(grants).can("account:1", ["can_edit", "can_archive"]),
    ).toEqual({ can_edit: true, can_archive: false });
  });

  it("refuses more than 50 checks in can, as the asker does", async () => {
    const relations = Array.from({ length: 51 }, (_, i) => `r${i}`);

    await expect(fakeAsker(grants).can("account:1", relations)).rejects.toThrow(
      "50",
    );
  });

  it("answers visibleApps from the gated Apps' can_view", async () => {
    expect(
      await fakeAsker({
        ...grants,
        "app:holidays": ["can_view"],
        "app:access": ["can_edit"],
      }).visibleApps(),
    ).toEqual(["worker", "holidays"]);
  });

  it("answers visibleApps for a gated Unmigrated Application too", async () => {
    expect(
      await fakeAsker({ ...grants, "app:payroll": ["can_view"] }).visibleApps(),
    ).toEqual(["worker", "payroll"]);
  });

  it("answers checkEach in order from its grants", async () => {
    expect(
      await fakeAsker(grants).checkEach([
        { object: "account:1", relation: "can_edit" },
        { object: "app:account", relation: "can_view" },
        { object: "app:worker", relation: "can_view" },
      ]),
    ).toEqual([true, false, true]);
  });

  it("answers listViewable with the ids of the type it grants the relation on", async () => {
    const fga = fakeAsker({
      ...grants,
      "account:2": ["can_view"],
      "account:3": ["can_add_worker"],
      "worker:1": ["can_view"],
    });

    expect(await fga.listViewable("account", memoryListCache())).toEqual([
      "1",
      "2",
    ]);
    expect(
      await fga.listViewable("account", memoryListCache(), {
        relation: "can_add_worker",
      }),
    ).toEqual(["3"]);
  });

  it("answers listViewable with all for an Administrator", async () => {
    expect(
      await fakeAsker({
        ...grants,
        "platform:poc": ["administrator"],
      }).listViewable("account", memoryListCache()),
    ).toBe("all");
  });

  it("answers listHeld with the ids it grants, an Administrator's too", async () => {
    const fga = fakeAsker({
      "platform:poc": ["administrator"],
      "worker:7": ["can_exchange_files"],
      "worker:8": ["can_view"],
      "account:7": ["can_exchange_files"],
    });

    expect(
      await fga.listHeld("worker", "can_exchange_files", memoryListCache()),
    ).toEqual(["7"]);
    fga.unavailable = true;
    await expect(
      fga.listHeld("worker", "can_exchange_files", memoryListCache()),
    ).rejects.toBeInstanceOf(FgaUnavailable);
  });

  it("can be made unavailable, and available again", async () => {
    const fga = fakeAsker(grants, { unavailable: true });
    await expect(
      fga.listViewable("account", memoryListCache()),
    ).rejects.toBeInstanceOf(FgaUnavailable);

    await expect(fga.check("app:worker", "can_view")).rejects.toBeInstanceOf(
      FgaUnavailable,
    );
    await expect(fga.can("account:1", ["can_view"])).rejects.toBeInstanceOf(
      FgaUnavailable,
    );
    await expect(fga.visibleApps()).rejects.toBeInstanceOf(FgaUnavailable);
    await expect(
      fga.checkEach([{ object: "app:worker", relation: "can_view" }]),
    ).rejects.toBeInstanceOf(FgaUnavailable);

    fga.unavailable = false;
    expect(await fga.visibleApps()).toEqual(["worker"]);
  });

  it("answers a read from FGA's stale grants too, and a mutation only from the current ones", async () => {
    // The Owner changed: FGA's reads still say yes, a consistent read no.
    const fga = fakeAsker({}, { stale: { "account:1": ["can_edit"] } });

    expect(await fga.check("account:1", "can_edit")).toBe(true);
    expect(await fga.can("account:1", ["can_edit"])).toEqual({
      can_edit: true,
    });
    expect(await fga.check("account:1", "can_edit", { mutation: true })).toBe(
      false,
    );
    expect(
      await fga.can("account:1", ["can_edit"], { mutation: true }),
    ).toEqual({ can_edit: false });
  });

  it("answers no for an object it has no grants on", async () => {
    expect(await fakeAsker().check("app:worker", "can_view")).toBe(false);
  });
});

describe("administratorGrants", () => {
  it("manages and decides every Worker's time, as an Administrator but not an Approver", async () => {
    const fga = fakeAsker(administratorGrants());
    expect(
      await fga.can("worker:1", [
        "can_manage_time",
        "can_decide_time",
        "account_approver",
      ]),
    ).toEqual({
      can_manage_time: true,
      can_decide_time: true,
      account_approver: false,
    });
  });

  it("views every Operations team and Payroll provider, and recalls a team's files, but exchanges nobody's", async () => {
    const fga = fakeAsker(administratorGrants());
    expect(
      await fga.can("operations_team:1", [
        "can_view",
        "can_recall_files",
        "can_exchange_files",
      ]),
    ).toEqual({
      can_view: true,
      can_recall_files: true,
      can_exchange_files: false,
    });
    expect(
      await fga.can("payroll_provider:1", [
        "can_view",
        "can_view_legal_entities",
        "can_exchange_files",
      ]),
    ).toEqual({
      can_view: true,
      can_view_legal_entities: true,
      can_exchange_files: false,
    });
    expect(await fga.check("account:1", "can_exchange_files")).toBe(false);
    expect(await fga.check("worker:1", "can_exchange_files")).toBe(false);
  });
});
