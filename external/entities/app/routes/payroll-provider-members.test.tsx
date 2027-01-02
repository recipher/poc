import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { formatDate } from "@poc/ui/lib/date";
import { networkFailure } from "@poc/ui/react-router.testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { membershipEndFrom } from "../lib/payroll-provider-members";
import { addDays } from "../lib/schedules/days";
import { monthsAfter, todayInUk } from "../lib/uk-days";
import { renderAt } from "../test/render";

const db = await testDb<DB>();
const dataOn = (today: string) =>
  createEntitiesData(
    db,
    { id: "auth0|alice", name: "Alice", email: "alice@ours.test" },
    memoryPublisher<EntitiesEvent>(),
    { ownDomains: ["ours.test"], today: () => today },
  );
const today = todayInUk();
const data = dataOn(today);
const endsOn = membershipEndFrom(today);

async function providerOf(
  members: string[] = [],
  {
    kind = "external" as "external" | "internal",
    domains = ["paytech.test"],
    since = today,
  } = {},
) {
  const name = `Payroll ${newId()}`;
  const input = { name, kind, country: "IE", region: null } as const;
  const added = await data.addPayrollProvider(input);
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  for (const domain of kind === "external" ? domains : []) {
    await data.addPayrollProviderDomain(id, domain);
  }
  for (const email of members) {
    await dataOn(since).addPayrollProviderMember(id, email);
  }
  return { id, name, input, url: `/providers/${id}/members` };
}

const box = (name: string) =>
  screen.findByRole("textbox", { name }, { timeout: 5000 });
async function add(what: "member" | "domain", value: string) {
  const label = what === "member" ? "Add a member" : "Add an email domain";
  fireEvent.change(await box(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: `Add ${what}` }));
}
const rows = async (list: string) =>
  within(await screen.findByRole("list", { name: list })).getAllByRole(
    "listitem",
  );
const membersOf = async (id: string) =>
  (await data.findPayrollProviderMembership(id)).members;

async function openRemove(value: string) {
  fireEvent.click(
    await screen.findByRole("button", { name: `Remove ${value}` }),
  );
  return screen.findByRole("dialog", { name: `Remove ${value}?` });
}

describe("a Payroll provider's Members tab", () => {
  it("asks for a domain before a member, then adds both, with toasts", async () => {
    const { url } = await providerOf([], { domains: [] });
    renderAt(url, data);
    expect(
      await screen.findByText(
        "Add one of the Payroll provider’s email domains first.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("textbox", { name: "Add a member" }),
    ).not.toBeInTheDocument();

    await add("domain", " PayTech.test");

    expect(await screen.findByText(/^Added\s+PayTech\.test/)).toBeVisible();
    expect(
      await screen.findByText(
        `They’ll be a member until ${formatDate(endsOn)}`,
      ),
    ).toBeVisible();

    await add("member", "perry@paytech.test");

    expect(await screen.findByText("Added perry@paytech.test")).toBeVisible();
    const [row] = await rows("Members");
    expect(row).toHaveTextContent("perry@paytech.test");
    expect(row).toHaveTextContent(`Ends ${formatDate(endsOn)}`);
  });

  it.each([
    [
      "ours.test",
      "That’s one of our own domains, so it can’t be an external one",
    ],
    ["paytech.test", "It’s already listed"],
    ["perry@paytech.test", "Enter a domain, such as example.com"],
  ])("refuses the domain %s, saying why", async (domain, why) => {
    const { url } = await providerOf();
    renderAt(url, data);

    await add("domain", domain);

    expect(await screen.findByText(why)).toBeVisible();
    expect(await rows("Email domains")).toHaveLength(1);
  });

  it("warns of a public domain as it's typed, and where it's listed", async () => {
    const { url } = await providerOf();
    renderAt(url, data);
    fireEvent.input(await box("Add an email domain"), {
      target: { value: "Gmail.com" },
    });
    expect(
      screen.getByText(/^Anyone can get an email at gmail\.com/),
    ).toBeVisible();

    await add("domain", "Gmail.com");

    await waitFor(async () =>
      expect((await rows("Email domains"))[0]).toHaveTextContent(
        "gmail.comOpen to anyone",
      ),
    );
    expect((await rows("Email domains"))[1]).not.toHaveTextContent("Open");
  });

  it("says how many memberships taking a domain off ends, before it does", async () => {
    const { id, url } = await providerOf(
      ["greta@paytech.test", "perry@paytech.test", "zoe@zed.test"],
      { domains: ["paytech.test", "zed.test"] },
    );
    renderAt(url, data);

    const dialog = await openRemove("paytech.test");
    expect(dialog).toHaveTextContent("This ends 2 memberships at it, at once.");
    expect(await membersOf(id)).toHaveLength(3);
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("Removed paytech.test")).toBeVisible();
    await waitFor(async () => expect(await rows("Members")).toHaveLength(1));
  });

  it.each([
    ["red", "paytech.test", "with memberships to lose", "destructive"],
    ["not red", "zed.test", "with none", "default"],
  ])(
    "has a button that's %s to remove %s, %s",
    async (_, domain, __, variant) => {
      const { url } = await providerOf(["perry@paytech.test"], {
        domains: ["paytech.test", "zed.test"],
      });
      renderAt(url, data);

      const dialog = await openRemove(domain);

      expect(
        within(dialog).getByRole("button", { name: "Remove" }),
      ).toHaveAttribute("data-variant", variant);
    },
  );

  it("refuses a member at another domain, or one already there", async () => {
    const { url } = await providerOf(["perry@paytech.test"]);
    renderAt(url, data);

    await add("member", "perry@elsewhere.test");
    expect(
      await screen.findByText(
        "Enter an email at one of the Payroll provider’s domains: paytech.test",
      ),
    ).toBeVisible();

    await add("member", "perry@paytech.test");
    expect(await screen.findByText("They’re already a member")).toBeVisible();
  });

  it("has no domains on an Internal one, whose members are at ours", async () => {
    const { url } = await providerOf([], { kind: "internal" });
    renderAt(url, data);

    await add("member", "perry@paytech.test");

    expect(
      await screen.findByText(
        "Enter an email at one of our own domains: ours.test",
      ),
    ).toBeVisible();
    expect(screen.queryByText("Email domains")).not.toBeInTheDocument();
  });

  it("marks memberships ending within 14 days, and renews one, or all", async () => {
    const { id, name, url } = await providerOf(
      ["greta@paytech.test", "perry@paytech.test"],
      { since: monthsAfter(addDays(today, 7), -6) },
    );
    renderAt(url, data);
    for (const row of await rows("Members")) {
      expect(row).toHaveTextContent("Ending soon");
    }

    fireEvent.click(
      screen.getByRole("button", { name: "Renew perry@paytech.test" }),
    );

    expect(await screen.findByText("Renewed perry@paytech.test")).toBeVisible();
    await waitFor(async () =>
      expect((await rows("Members"))[1]).not.toHaveTextContent("Ending soon"),
    );
    expect((await rows("Members"))[0]).toHaveTextContent("Ending soon");

    fireEvent.click(screen.getByRole("button", { name: /^Renew all until/ }));

    expect(
      await screen.findByText(`Renewed every member of ${name}`),
    ).toBeVisible();
    expect(await membersOf(id)).toEqual([
      { email: "greta@paytech.test", endsOn },
      { email: "perry@paytech.test", endsOn },
    ]);
  });

  it("says so when the membership is over since the page opened", async () => {
    const { id, url } = await providerOf(["perry@paytech.test"]);
    renderAt(url, data);
    const renew = await screen.findByRole("button", {
      name: "Renew perry@paytech.test",
    });
    await data.removePayrollProviderMember(id, "perry@paytech.test");

    fireEvent.click(renew);

    expect(
      await screen.findByText(
        "Couldn’t change perry@paytech.test: they’re no longer a member",
      ),
    ).toBeVisible();
    expect(await screen.findByText("No members yet")).toBeVisible();
  });

  it("only removes an Archived one's members", async () => {
    const { id, url } = await providerOf(["perry@paytech.test"]);
    await data.archivePayrollProvider(id);
    renderAt(url, data);
    const dialog = await openRemove("perry@paytech.test");
    for (const name of [/^Renew/, /^Add/, "Remove paytech.test"]) {
      expect(
        screen.queryByRole("button", { name, hidden: true }),
      ).not.toBeInTheDocument();
    }

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    await waitFor(async () => expect(await membersOf(id)).toEqual([]));
  });

  it("keeps what was typed when the save fails", async () => {
    const { url } = await providerOf();
    renderAt(url, data, { server: networkFailure });

    await add("member", "perry@paytech.test");

    expect(
      await screen.findByText(/^Couldn’t save perry@paytech.test/),
    ).toBeVisible();
    expect(await box("Add a member")).toHaveValue("perry@paytech.test");
  });
});

describe("a Payroll provider's other pages", () => {
  it("count its members in the Archive dialog", async () => {
    const { url } = await providerOf(["perry@paytech.test"]);
    renderAt(url, data);

    fireEvent.click(await screen.findByRole("button", { name: "Archive" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Its 1 member loses their access at once. No Legal Entity uses it.",
    );
  });

  it("show each change to its members and domains", async () => {
    const { id } = await providerOf(["perry@paytech.test"]);
    renderAt(`/providers/${id}/changes`, data);

    expect(
      await screen.findByText(
        `perry@paytech.test, until ${formatDate(endsOn)}`,
      ),
    ).toBeVisible();
    expect(screen.getByText("Email domains")).toBeVisible();
    expect(screen.getByText("paytech.test")).toBeVisible();
  });

  it("refuse a change of kind on Edit while it has members", async () => {
    const { id } = await providerOf(["perry@paytech.test"]);
    renderAt(`/providers/${id}/edit`, data);
    fireEvent.click(await screen.findByRole("radio", { name: "Internal" }));

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Remove its member before changing its kind"),
    ).toBeVisible();
  });
});
