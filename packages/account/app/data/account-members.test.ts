import { memoryPublisher } from "@poc/events/server";
import { FgaUnavailable } from "@poc/fga";
import {
  administratorGrants,
  fakeAsker,
  fakeWriter,
  type Grants,
} from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { accountTeamMemberOf, ownerOf } from "../test/fga.ts";
import { createAccountData, type MemberAskers } from "./accounts.server.ts";

// Writes get their own database, so they don't disturb other tests.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());

let n = 0;
async function added(fields: Partial<AccountInput> = {}) {
  n += 1;
  const input: AccountInput = {
    name: `Novak Painting ${n}`,
    country: "GB",
    region: null,
    plan: "Team",
    status: "Active",
    ownerEmail: `mia${n}@novak.test`,
    customerSince: "2026-02-02",
    seats: 12,
    ...fields,
  };
  const result = await data.addAccount(input);
  if (!result.ok) throw new Error("not added");
  return { id: result.value.id, input };
}

describe("an Account's members", () => {
  it("has none to start with", async () => {
    const { id } = await added();

    expect(await data.listMembers(id)).toEqual([]);
  });

  it("adds a member on the Owner's domain with their roles, by their lowercased email", async () => {
    const { id } = await added();

    const result = await data.addMember(id, {
      email: " Pam@Novak.TEST ",
      roles: ["payroll_manager"],
    });

    expect(result).toEqual({
      ok: true,
      value: [{ email: "pam@novak.test", roles: ["payroll_manager"] }],
    });
    expect(await data.listMembers(id)).toEqual([
      { email: "pam@novak.test", roles: ["payroll_manager"] },
    ]);
  });

  it("lists members by email, each with their roles in a fixed order", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "wes@novak.test",
      roles: ["workforce_manager", "payroll_manager", "workforce_manager"],
    });
    await data.addMember(id, {
      email: "ann@novak.test",
      roles: ["workforce_manager"],
    });

    expect(await data.listMembers(id)).toEqual([
      { email: "ann@novak.test", roles: ["workforce_manager"] },
      {
        email: "wes@novak.test",
        roles: ["payroll_manager", "workforce_manager"],
      },
    ]);
  });

  it("gives and takes away HR manager beside the other roles, listed last", async () => {
    const { id } = await added();

    await data.addMember(id, {
      email: "hope@novak.test",
      roles: ["hr_manager", "workforce_manager", "payroll_manager"],
    });
    expect(await data.listMembers(id)).toEqual([
      {
        email: "hope@novak.test",
        roles: ["payroll_manager", "workforce_manager", "hr_manager"],
      },
    ]);

    await data.changeMemberRoles(id, {
      email: "hope@novak.test",
      roles: ["workforce_manager"],
    });
    expect(await data.listMembers(id)).toEqual([
      { email: "hope@novak.test", roles: ["workforce_manager"] },
    ]);
  });

  it("refuses an email off the Owner's domain, matched exactly and ignoring case", async () => {
    const { id } = await added({ ownerEmail: "Mia@Novak.Test" });

    for (const email of [
      "pam@other.test",
      "pam@sub.novak.test",
      "pam@novak.test.evil",
    ]) {
      expect(
        await data.addMember(id, { email, roles: ["payroll_manager"] }),
      ).toEqual({ ok: false, failure: "otherDomain" });
    }
    expect(
      await data.addMember(id, {
        email: "pam@NOVAK.test",
        roles: ["payroll_manager"],
      }),
    ).toMatchObject({ ok: true });
  });

  it("refuses the Owner", async () => {
    const { id } = await added({ ownerEmail: "mia@novak.test" });

    expect(
      await data.addMember(id, {
        email: "MIA@novak.test",
        roles: ["payroll_manager"],
      }),
    ).toEqual({ ok: false, failure: "owner" });
    expect(await data.listMembers(id)).toEqual([]);
  });

  it("refuses a User who is already a member", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });

    expect(
      await data.addMember(id, {
        email: "Pam@novak.test",
        roles: ["workforce_manager"],
      }),
    ).toEqual({ ok: false, failure: "alreadyMember" });
    expect(await data.listMembers(id)).toEqual([
      { email: "pam@novak.test", roles: ["payroll_manager"] },
    ]);
  });

  it("changes a member's roles", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });

    const result = await data.changeMemberRoles(id, {
      email: "PAM@novak.test",
      roles: ["workforce_manager", "payroll_manager"],
    });

    expect(result).toEqual({
      ok: true,
      value: [
        {
          email: "pam@novak.test",
          roles: ["payroll_manager", "workforce_manager"],
        },
      ],
    });
  });

  it("removes a member whose last role is taken away, or who is removed", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    await data.addMember(id, {
      email: "wes@novak.test",
      roles: ["workforce_manager"],
    });

    await data.changeMemberRoles(id, { email: "pam@novak.test", roles: [] });
    expect(await data.listMembers(id)).toEqual([
      { email: "wes@novak.test", roles: ["workforce_manager"] },
    ]);

    expect(await data.removeMember(id, "wes@novak.test")).toEqual({
      ok: true,
      value: [],
    });
    expect(await data.listMembers(id)).toEqual([]);
  });

  it("adds a removed member again", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    await data.removeMember(id, "pam@novak.test");

    expect(
      await data.addMember(id, {
        email: "pam@novak.test",
        roles: ["workforce_manager"],
      }),
    ).toEqual({
      ok: true,
      value: [{ email: "pam@novak.test", roles: ["workforce_manager"] }],
    });
  });

  it("refuses to change or remove someone who isn't a member", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    await data.removeMember(id, "pam@novak.test");

    expect(
      await data.changeMemberRoles(id, {
        email: "pam@novak.test",
        roles: ["payroll_manager"],
      }),
    ).toEqual({ ok: false, failure: "notMember" });
    expect(await data.removeMember(id, "nobody@novak.test")).toEqual({
      ok: false,
      failure: "notMember",
    });
  });

  it("is Not found for an Account there isn't", async () => {
    const missing = "01KH00000000000000000000AA";

    expect(
      await data.addMember(missing, {
        email: "pam@novak.test",
        roles: ["payroll_manager"],
      }),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.removeMember(missing, "pam@novak.test")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("changes nothing while the Account is Archived", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    await data.archiveAccount(id);

    const archived = { ok: false, failure: "archived" };
    expect(
      await data.addMember(id, {
        email: "wes@novak.test",
        roles: ["workforce_manager"],
      }),
    ).toEqual(archived);
    expect(
      await data.changeMemberRoles(id, {
        email: "pam@novak.test",
        roles: ["workforce_manager"],
      }),
    ).toEqual(archived);
    expect(await data.removeMember(id, "pam@novak.test")).toEqual(archived);
    expect(await data.listMembers(id)).toEqual([
      { email: "pam@novak.test", roles: ["payroll_manager"] },
    ]);
  });

  it("drops a member made the Owner", async () => {
    const { id, input } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    await data.addMember(id, {
      email: "wes@novak.test",
      roles: ["workforce_manager"],
    });

    await data.editAccount(id, { ...input, ownerEmail: " Pam@Novak.test" });

    expect(await data.listMembers(id)).toEqual([
      { email: "wes@novak.test", roles: ["workforce_manager"] },
    ]);
  });

  it("doesn't make a replaced Owner a member", async () => {
    const { id, input } = await added();

    await data.editAccount(id, { ...input, ownerEmail: "ola@novak.test" });

    expect(await data.listMembers(id)).toEqual([]);
  });

  it("keeps a member's domain once they're in, whoever the Owner becomes", async () => {
    const { id, input } = await added();
    await data.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });

    await data.editAccount(id, { ...input, ownerEmail: "ola@berg.test" });

    expect(await data.listMembers(id)).toEqual([
      { email: "pam@novak.test", roles: ["payroll_manager"] },
    ]);
  });
});

describe("an Account's members, added by someone whose Account team covers it", () => {
  const colleague = "ann@novak.test";
  const roles = ["workforce_manager" as const];

  /** The askers of a User with `grants`, `covering` being who FGA says covers `id`. */
  function askers(
    id: string,
    grants: Grants,
    covering: string[] = [colleague],
  ): MemberAskers {
    return {
      asker: fakeAsker(grants),
      askerFor: (email) =>
        fakeAsker(
          covering.includes(email)
            ? { [`account:${id}`]: ["can_view", "covered_by_account_team"] }
            : {},
        ),
    };
  }

  it.each([colleague, " Ann@Novak.TEST "])(
    "can't be anyone in a covering team, themselves included, as %j",
    async (email) => {
      const { id } = await added();

      expect(
        await data.addMemberAs(askers(id, accountTeamMemberOf(id)), id, {
          email,
          roles,
        }),
      ).toEqual({ ok: false, failure: "coversAccount" });
      expect(await data.listMembers(id)).toEqual([]);
    },
  );

  it("can be someone in no covering team", async () => {
    const { id } = await added();

    expect(
      await data.addMemberAs(askers(id, accountTeamMemberOf(id)), id, {
        email: "pam@novak.test",
        roles,
      }),
    ).toMatchObject({ ok: true });
  });

  it("can't have a covering member's roles changed, only taken away", async () => {
    const { id } = await added();
    await data.addMember(id, { email: colleague, roles: ["payroll_manager"] });
    const asked = askers(id, accountTeamMemberOf(id));

    expect(
      await data.changeMemberRolesAs(asked, id, {
        email: "Ann@novak.test",
        roles,
      }),
    ).toEqual({ ok: false, failure: "coversAccount" });
    expect(await data.listMembers(id)).toEqual([
      { email: colleague, roles: ["payroll_manager"] },
    ]);
    expect(await data.removeMember(id, colleague)).toEqual({
      ok: true,
      value: [],
    });
  });

  it.each([
    ["the Account's Owner", ownerOf],
    ["an Administrator", () => administratorGrants()],
    [
      "an Owner who is in a covering team too",
      (id: string): Grants => ({
        [`account:${id}`]: ["owner", "covered_by_account_team"],
      }),
    ],
  ])("doesn't limit %s", async (_, grantsOn) => {
    const { id } = await added();
    const asked = askers(id, grantsOn(id));

    expect(
      await data.addMemberAs(asked, id, { email: colleague, roles }),
    ).toMatchObject({ ok: true });
    expect(
      await data.changeMemberRolesAs(asked, id, {
        email: colleague,
        roles: ["payroll_manager"],
      }),
    ).toMatchObject({ ok: true });
  });

  it("is refused while FGA doesn't answer for the person added", async () => {
    const { id } = await added();
    const { asker } = askers(id, accountTeamMemberOf(id));

    await expect(
      data.addMemberAs(
        { asker, askerFor: () => fakeAsker({}, { unavailable: true }) },
        id,
        { email: colleague, roles },
      ),
    ).rejects.toBeInstanceOf(FgaUnavailable);
    expect(await data.listMembers(id)).toEqual([]);
  });
});
