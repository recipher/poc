// @vitest-environment node
import {
  type Author,
  type FileRequestDetail,
  fileRequestDetailTypes,
  type FilesEvent,
  filesReminderDetailTypes,
  filesSource,
  type TransferDetail,
  transferDetailTypes,
} from "@poc/events";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { describe, expect, it } from "vitest";

import { filesNotifications } from "./files.ts";

const eventId = "01KH0000000000000000000EF1";
const transferId = "01KH00000000000000000000F1";
const fileRequestId = "01KH00000000000000000000Q1";
const teamId = "01KH00000000000000000000T1";
const acmeId = "01KH00000000000000000000A1";

const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name}@Example.com`,
});
const priya = person("Priya");
const tom = person("Tom");
const nia = person("Nia");
const sam = person("Sam");
const alice = person("Alice");
const bob = person("Bob");
const system: Author = { id: "system", name: "System", email: "" };

/** A fake FGA's ListUsers, by `relation object`, recording what it's asked. */
function fga(holders: Record<string, string[]>) {
  const asked: string[] = [];
  const users: UserLister = {
    async usersOf(object, relation) {
      asked.push(`${relation} ${object}`);
      return holders[`${relation} ${object}`] ?? [];
    },
  };
  return { users, asked };
}

const team = `can_exchange_files operations_team:${teamId}`;
const acme = `can_exchange_files account:${acmeId}`;
const administrators = "administrator platform:poc";

/**
 * Priya and Tom are UK Operations, Nia and Sam are Acme's, and Alice and Bob
 * are Administrators.
 */
const everyone = {
  [team]: ["priya@example.com", "tom@example.com"],
  [acme]: ["nia@example.com", "sam@example.com"],
  [administrators]: ["alice@example.com", "bob@example.com"],
};

const sides = {
  counterparty: { type: "account", id: acmeId, name: "Acme" },
  operationsTeam: { id: teamId, name: "UK Operations" },
  legalEntity: { id: "01KH00000000000000000000L1", name: "Acme Payroll Ltd" },
};

type Transfer = TransferDetail["transfer"];

const { fileRequestDueSoon, fileRequestOverdue, ...transferReminders } =
  filesReminderDetailTypes;
/** What's announced of a Transfer, and of a File request, reminders too. */
const transferKinds = { ...transferDetailTypes, ...transferReminders };
const fileRequestKinds = {
  ...fileRequestDetailTypes,
  fileRequestDueSoon,
  fileRequestOverdue,
};

/** An Event about a Transfer of two files, ours to Acme unless said. */
function about(
  kind: keyof typeof transferKinds,
  {
    by = system,
    transfer = {},
    ...more
  }: { by?: Author; transfer?: Partial<Transfer> } & Record<
    string,
    unknown
  > = {},
) {
  return {
    source: filesSource,
    detailType: transferKinds[kind],
    detail: {
      id: eventId,
      by,
      transferId,
      transfer: {
        direction: "out",
        ...sides,
        fileRequestId: null,
        fileCount: 2,
        status: "available",
        sentAt: "2026-12-05T10:00:00.000Z",
        expiresOn: "2027-01-04",
        ...transfer,
      },
      ...more,
    },
  } as FilesEvent;
}

function request(
  kind: keyof typeof fileRequestKinds,
  fileRequest: Partial<FileRequestDetail["fileRequest"]> = {},
  more: Record<string, unknown> = {},
) {
  return {
    source: filesSource,
    detailType: fileRequestKinds[kind],
    detail: {
      id: eventId,
      by: priya,
      fileRequestId,
      fileRequest: {
        ...sides,
        status: "open",
        dueOn: "2027-03-03",
        askedAt: "2026-12-05T10:00:00.000Z",
        ...fileRequest,
      },
      ...more,
    },
  } as FilesEvent;
}

const toDelete = (who: Author) => ({
  person: { id: who.id, email: who.email.toLowerCase() },
});
const sentBy = (who: Author) => ({
  sender: { id: who.id, email: who.email.toLowerCase() },
});

/** What `event` tells whom: each body, by whom it's to. */
async function told(event: FilesEvent, holders = everyone) {
  const notifications = await filesNotifications(event, fga(holders).users);
  return Object.fromEntries(
    notifications.map(({ to, body }) => [to.split("@")[0], body]),
  );
}

const transferPath = `/transfers/${transferId}`;
const inAcme = " Legal Entity: Acme Payroll Ltd.";
const incoming = { direction: "in" };

describe("a Transfer's Notifications", () => {
  it("tells everyone on a Counterparty that files are there, on their one page, without the Legal Entity", async () => {
    const { users, asked } = fga(everyone);

    expect(await filesNotifications(about("available"), users)).toEqual(
      ["nia@example.com", "sam@example.com"].map((to) => ({
        workflow: "files-changed",
        to,
        subject: "Files from UK Operations",
        body: "UK Operations sent you 2 files.",
        data: { app: "files", path: "/your-files" },
      })),
    );
    expect(asked).toEqual([acme]);
  });

  it("tells everyone in our team, on the Transfer's page, with the Legal Entity and that it answers a File request", async () => {
    expect(
      await filesNotifications(
        about("available", {
          transfer: { ...incoming, fileCount: 1, fileRequestId },
        }),
        fga(everyone).users,
      ),
    ).toEqual(
      ["priya@example.com", "tom@example.com"].map((to) => ({
        workflow: "files-changed",
        to,
        subject: "Files from Acme",
        body: `Acme sent UK Operations 1 file, answering a File request.${inAcme}`,
        data: { app: "files", path: transferPath },
      })),
    );
  });

  it("tells Administrators instead when our team has no members", async () => {
    expect(
      await told(about("available", { transfer: incoming }), {
        ...everyone,
        [team]: [],
      }),
    ).toEqual({
      alice: `Acme sent UK Operations 2 files.${inAcme} UK Operations has no members, so Administrators are told instead.`,
      bob: expect.any(String),
    });
  });

  it("tells no Administrator when whoever acted is our team's only member", async () => {
    expect(
      await told(about("givenToTeam", { by: priya }), {
        ...everyone,
        [team]: ["priya@example.com"],
      }),
    ).toEqual({});
  });

  it("tells Administrators alone of one that arrives with no team", async () => {
    const { users, asked } = fga(everyone);
    const [notification] = await filesNotifications(
      about("arrivedWithNoTeam", {
        transfer: { ...incoming, operationsTeam: null, legalEntity: null },
      }),
      users,
    );

    expect(notification).toMatchObject({
      to: "alice@example.com",
      body: "Acme sent us 2 files. Nobody else can see them until you choose an Operations team.",
      data: { path: transferPath },
    });
    expect(asked).toEqual([administrators]);
  });

  it("tells a Refused one's sender alone, or the rest of their side once they've left it", async () => {
    const refused = about("refused", { ...sentBy(priya) });

    expect(await told(refused)).toEqual({
      priya: `The 2 files UK Operations sent Acme were refused, and can’t be downloaded. Files says why.${inAcme}`,
    });
    expect(
      Object.keys(
        await told(refused, { ...everyone, [team]: ["tom@example.com"] }),
      ),
    ).toEqual(["tom"]);
    expect(
      await told(
        about("refused", {
          transfer: { ...incoming, fileCount: 1 },
          ...sentBy(sam),
        }),
      ),
    ).toEqual({
      sam: "The file you sent UK Operations was refused, and can’t be downloaded. Files says why.",
    });
  });

  it("tells a Recalled one's receiving side and its sender, but nobody asked to delete copies instead", async () => {
    expect(
      await told(
        about("recalled", {
          by: tom,
          transfer: { status: "recalled" },
          ...sentBy(priya),
          toldApart: ["Sam@example.com"],
        }),
      ),
    ).toEqual({
      nia: "The 2 files UK Operations sent you were recalled, and can’t be downloaded any more.",
      priya: `The 2 files UK Operations sent Acme were recalled, and can’t be downloaded any more.${inAcme}`,
    });
  });

  it("tells no Administrator when the whole of our team is asked to delete copies instead", async () => {
    expect(
      await told(
        about("recalled", {
          by: nia,
          transfer: { ...incoming, status: "recalled" },
          sender: null,
          toldApart: ["priya@example.com", "tom@example.com"],
        }),
      ),
    ).toEqual({});
  });

  it("leaves out a Recalled one's sender who has left that side, as they can't open it", async () => {
    expect(
      Object.keys(
        await told(
          about("recalled", { by: tom, ...sentBy(bob), toldApart: [] }),
        ),
      ),
    ).toEqual(["nia", "sam"]);
  });

  it("tells both sides of one Erased, each in their own words", async () => {
    expect(
      await told(
        about("erased", { by: alice, transfer: { status: "erased" } }),
      ),
    ).toEqual({
      nia: "An Administrator erased the 2 files UK Operations sent you.",
      sam: expect.any(String),
      priya: `An Administrator erased the 2 files UK Operations sent Acme.${inAcme}`,
      tom: expect.any(String),
    });
  });

  it("tells a team given one", async () => {
    expect(
      await told(about("givenToTeam", { by: alice, transfer: incoming })),
    ).toEqual({
      priya: `Alice gave UK Operations 2 files from Acme.${inAcme}`,
      tom: expect.any(String),
    });
  });

  it("names neither side by an id, for a Copy Files hadn't received", async () => {
    const body = await told(
      about("available", {
        transfer: {
          ...incoming,
          counterparty: { type: "worker", id: acmeId, name: acmeId },
          operationsTeam: { id: teamId, name: teamId },
          legalEntity: { id: acmeId, name: acmeId },
        },
      }),
    );
    expect(body.priya).toBe("A Worker sent an Operations team 2 files.");
  });
});

describe("a possible breach's Notifications, which nobody can turn off", () => {
  it("tells the sending side and Administrators of one Reported, but not who reported it", async () => {
    expect(await told(about("reported", { by: nia }))).toEqual({
      priya: `Acme says the 2 files UK Operations sent them aren’t for them. UK Operations should say in Files whether they were.${inAcme}`,
      tom: expect.any(String),
      alice: expect.any(String),
      bob: expect.any(String),
    });
    expect(
      await told(
        about("reported", {
          by: priya,
          transfer: { ...incoming, fileCount: 1 },
        }),
      ),
    ).toMatchObject({
      nia: "UK Operations says the file you sent them isn’t for them. Say in Files whether it was.",
      alice: expect.stringContaining("Acme should say"),
    });
  });

  it("tells the receiving side and Administrators that it was right", async () => {
    expect(await told(about("reportAnswered", { by: priya }))).toEqual({
      nia: "UK Operations says the 2 files they sent you are meant for you.",
      sam: expect.any(String),
      alice: `UK Operations says the 2 files they sent Acme are meant for Acme.${inAcme}`,
      bob: expect.any(String),
    });
  });

  it("tells Administrators alone of a Misdelivery, on the Transfer's own page", async () => {
    const { users, asked } = fga(everyone);
    const notifications = await filesNotifications(
      about("misdelivered", { by: alice }),
      users,
    );

    expect(notifications).toEqual([
      {
        workflow: "files-critical",
        to: "bob@example.com",
        subject: "A Misdelivery",
        body: `Alice says the 2 files UK Operations sent Acme were a mistake, so it’s a Misdelivery. It may be a personal data breach.${inAcme}`,
        data: { app: "files", path: transferPath },
      },
    ]);
    expect(asked).toEqual([administrators]);
  });

  it("asks the one person to delete their copies, asking FGA nothing", async () => {
    const { users, asked } = fga(everyone);

    expect(
      await filesNotifications(
        about("copiesToDelete", { by: priya, ...toDelete(sam) }),
        users,
      ),
    ).toEqual([
      {
        workflow: "files-critical",
        to: "sam@example.com",
        subject: "Please delete your copies",
        body: "Please delete every copy you have of the 2 files UK Operations sent you, and don’t pass any on. Then say so in Files.",
        data: { app: "files", path: "/your-files" },
      },
    ]);
    expect(asked).toEqual([]);
  });

  it("asks one of our own on the Transfer's page", async () => {
    const [notification] = await filesNotifications(
      about("copiesToDelete", {
        by: nia,
        transfer: incoming,
        ...toDelete(tom),
      }),
      fga(everyone).users,
    );
    expect(notification!.data.path).toBe(transferPath);
  });

  it("tells Administrators alone that someone can't confirm, without their note", async () => {
    expect(await told(about("copiesNotConfirmed", { by: sam }))).toEqual({
      alice: `Sam can’t confirm that they deleted their copies of the 2 files UK Operations sent Acme. Files says why.${inAcme}`,
      bob: expect.any(String),
    });
  });

  it("sends each of them, and nothing else, by files-critical", async () => {
    const critical = [];
    for (const kind of Object.keys(
      transferKinds,
    ) as (keyof typeof transferKinds)[]) {
      const notifications = await filesNotifications(
        about(kind, { ...sentBy(priya), ...toDelete(sam), toldApart: [] }),
        fga(everyone).users,
      );
      if (notifications.some((each) => each.workflow === "files-critical")) {
        critical.push(kind);
      }
    }
    expect(critical).toEqual([
      "reported",
      "reportAnswered",
      "misdelivered",
      "copiesToDelete",
      "copiesNotConfirmed",
      "reportUnanswered",
      "copiesUnanswered",
    ]);
  });

  it.each(["out", "in"])(
    "never says that one sent %s is a Misdelivery to anyone but Administrators",
    async (direction) => {
      for (const kind of Object.keys(
        transferKinds,
      ) as (keyof typeof transferKinds)[]) {
        const notifications = await filesNotifications(
          about(kind, {
            transfer: { direction },
            ...sentBy(priya),
            ...toDelete(sam),
            toldApart: [],
          }),
          fga(everyone).users,
        );
        for (const { to, ...said } of notifications) {
          if (/^(alice|bob)@/.test(to)) continue;
          expect(JSON.stringify(said)).not.toMatch(/misdeliver|breach/i);
        }
      }
    },
  );
});

describe("a File request's Notifications", () => {
  it("tells the Counterparty what's due, on their one page", async () => {
    expect(
      await filesNotifications(request("made"), fga(everyone).users),
    ).toEqual(
      ["nia@example.com", "sam@example.com"].map((to) => ({
        workflow: "files-changed",
        to,
        subject: "UK Operations needs files from you",
        body: "UK Operations asked you for files, due 3 March 2027.",
        data: { app: "files", path: "/your-files" },
      })),
    );
  });

  it.each([
    [
      "made with no due date",
      request("made", { dueOn: null }),
      "UK Operations asked you for files.",
    ],
    [
      "edited",
      request("edited", {}, { dueOnMoved: false }),
      "UK Operations changed a File request it made to you.",
    ],
    [
      "moved",
      request("edited", {}, { dueOnMoved: true }),
      "UK Operations changed a File request it made to you. It’s now due 3 March 2027.",
    ],
    [
      "given no due date",
      request("edited", { dueOn: null }, { dueOnMoved: true }),
      "UK Operations changed a File request it made to you. It no longer has a due date.",
    ],
    [
      "cancelled",
      request("cancelled", { status: "cancelled" }),
      "UK Operations cancelled a File request it made to you. You don’t need to send anything for it.",
    ],
  ])("says when one is %s", async (_, event, body) => {
    expect(await told(event)).toEqual({ nia: body, sam: body });
  });
});

describe("reminders", () => {
  it("reminds the Counterparty alone of a File request due soon", async () => {
    expect(
      await filesNotifications(
        request("fileRequestDueSoon", {}, { by: system }),
        fga(everyone).users,
      ),
    ).toEqual(
      ["nia@example.com", "sam@example.com"].map((to) => ({
        workflow: "files-changed",
        to,
        subject: "Files for UK Operations are due soon",
        body: "The files UK Operations asked you for are due 3 March 2027.",
        data: { app: "files", path: "/your-files" },
      })),
    );
  });

  it("reminds our team of one overdue, on its page, and the Counterparty if nothing has answered it", async () => {
    const overdue = (answered: boolean) =>
      filesNotifications(
        request("fileRequestOverdue", {}, { by: system, answered }),
        fga(everyone).users,
      );
    const ours = ["priya@example.com", "tom@example.com"].map((to) => ({
      workflow: "files-changed",
      to,
      subject: "A File request to Acme is overdue",
      body: `The files UK Operations asked Acme for were due 3 March 2027.${inAcme}`,
      data: { app: "files", path: `/requests/${fileRequestId}` },
    }));

    expect(await overdue(true)).toEqual(ours);
    expect(await overdue(false)).toEqual([
      ...ours,
      ...["nia@example.com", "sam@example.com"].map((to) => ({
        workflow: "files-changed",
        to,
        subject: "Files for UK Operations are overdue",
        body: "The files UK Operations asked you for were due 3 March 2027.",
        data: { app: "files", path: "/your-files" },
      })),
    ]);
  });

  it("reminds the receiving side and the sender of one about to expire", async () => {
    expect(await told(about("transferExpiring", sentBy(priya)))).toEqual({
      nia: "Nobody has collected the 2 files UK Operations sent you. They can be downloaded until 4 January 2027.",
      sam: expect.any(String),
      priya: `Nobody has collected the 2 files UK Operations sent Acme. They can be downloaded until 4 January 2027.${inAcme}`,
    });
  });

  it("reminds the sending side and Administrators of a Report nobody has answered", async () => {
    expect(
      await told(
        about("reportUnanswered", { transfer: { ...incoming, fileCount: 1 } }),
      ),
    ).toEqual({
      nia: "UK Operations said the file you sent them isn’t for them, and nobody has answered. Say in Files whether it was.",
      sam: expect.any(String),
      alice: `UK Operations said the file Acme sent them isn’t for them, and nobody has answered. Acme should say in Files whether it was.${inAcme}`,
      bob: expect.any(String),
    });
  });

  it("reminds the one person who hasn't answered for their copies, asking FGA nothing", async () => {
    const { users, asked } = fga(everyone);

    expect(
      await filesNotifications(about("copiesUnanswered", toDelete(sam)), users),
    ).toMatchObject([
      {
        to: "sam@example.com",
        subject: "Have you deleted your copies?",
        body: "We asked you to delete every copy you have of the 2 files UK Operations sent you, and you haven’t said whether you did. Please delete them, and don’t pass any on. Then say so in Files.",
        data: { path: "/your-files" },
      },
    ]);
    expect(asked).toEqual([]);
  });
});

describe("what Files says that nobody is told", () => {
  it.each([about("updated"), request("updated")])(
    "ignores $detailType, asking FGA nothing",
    async (event) => {
      const { users, asked } = fga(everyone);
      expect(await filesNotifications(event, users)).toEqual([]);
      expect(asked).toEqual([]);
    },
  );

  it("ignores one it doesn't know yet", async () => {
    const event = {
      ...about("available"),
      detailType: "Transfer framed",
    } as unknown as FilesEvent;
    expect(await told(event)).toEqual({});
  });
});

it("tells someone found twice once, as one of their side", async () => {
  expect(
    await told(about("reported", { by: priya, transfer: incoming }), {
      ...everyone,
      [administrators]: ["NIA@example.com"],
    }),
  ).toEqual({
    nia: expect.stringContaining("the 2 files you sent them"),
    sam: expect.any(String),
  });
});

it("throws when FGA doesn't answer, so the Event is retried", async () => {
  const down: UserLister = {
    usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
  };
  await expect(filesNotifications(about("available"), down)).rejects.toThrow(
    FgaUnavailable,
  );
});
