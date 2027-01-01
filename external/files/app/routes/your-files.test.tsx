import { testDb } from "@poc/db/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { available, end } from "../test/checked";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sent,
  testUser,
} from "../test/data";
import { contextOf, location, renderAt } from "../test/render";
import { findNote } from "../test/notes";
import { testStorage } from "../test/storage";
import { loader as sectionsLoader } from "./sections";
import { loader, meta } from "./your-files";

const db = await testDb<DB>();
const storage = await testStorage();
const own = {
  db,
  storage,
  user: person("Oliver"),
  grants: ownGrants("Oliver Bennett"),
};
const asOliver = filesDataOf(db, storage, own);
const fromOliver = {
  from: counterparty("Oliver Bennett"),
  legalEntityId: oliver.legalEntityId,
};

const list = (name: string) => screen.findByRole("region", { name });

beforeEach(async () => {
  // Each test's Transfers and File requests alone.
  await db.updateTable("transfers").set({ counterpartyId: "nobody" }).execute();
  await db
    .updateTable("fileRequests")
    .set({ counterpartyId: "nobody" })
    .execute();
});

describe("a Counterparty's page", () => {
  it("is where Files opens for them, with what's for them and what they sent", async () => {
    await available(db, storage, { title: "November pay", message: "Yours" });
    await sent(asOliver, { recipient: fromOliver, title: "My passport" });
    renderAt("/", own);

    const forYou = within(await list("For you"));
    expect(location()).toBe("/your-files");
    expect(forYou.getByRole("article", { name: "November pay" })).toBeVisible();
    expect(forYou.getByText(/^From UK Payroll Team ·/)).toBeVisible();
    expect(forYou.getByText("Yours")).toBeVisible();
    expect(
      forYou.getByRole("button", { name: "Download payslip.pdf" }),
    ).toBeVisible();

    const youSent = within(await list("You sent"));
    expect(youSent.getByRole("article", { name: "My passport" })).toBeVisible();
    expect(
      youSent.getByText(/^To UK Payroll Team, sent by Oliver ·/),
    ).toBeVisible();
    expect(youSent.getByText("We’re checking these files")).toBeVisible();
    expect(youSent.queryByRole("button", { name: /^Download/ })).toBeNull();

    // Nothing else to go to but sending.
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
    expect(screen.getByRole("link", { name: "Send files" })).toHaveAttribute(
      "href",
      "/your-files/send",
    );
    expect(screen.queryByText(testUser.name)).toBeNull();
  });

  it("is never titled by a Transfer", () => {
    expect(meta()).toEqual([{ title: "Your files" }]);
  });

  it("says why what they sent was Refused, and to send it again", async () => {
    const id = await sent(asOliver, { recipient: fromOliver });
    await end(db, storage, id, "THREATS_FOUND", "payslip.pdf");
    renderAt("/your-files", own);

    const notice = await findNote();
    expect(notice).toHaveTextContent("payslip.pdf: It contains malware.");
    expect(notice).toHaveTextContent("send them all again");
  });

  it("says to ask the team when a Payroll provider's Overseas basis has ended", async () => {
    const member = {
      ...own,
      user: person("Pat"),
      grants: ownGrants("Liffey Payroll Bureau"),
    };
    await available(db, storage, {
      recipient: {
        legalEntityId: legalEntityId("Acme Construction Ireland Ltd"),
        counterparty: counterparty("Liffey Payroll Bureau"),
      },
      title: "November hours",
    });
    await db
      .updateTable("payrollProviderCopies")
      .set({ overseasBasisReviewDate: "2026-01-01" })
      .where("name", "=", "Liffey Payroll Bureau")
      .execute();
    renderAt("/your-files", member);

    const transfer = within(
      await screen.findByRole("article", { name: "November hours" }),
    );
    expect(transfer.getByRole("note")).toHaveTextContent(
      "Ask UK Payroll Team about it.",
    );
    expect(transfer.queryByRole("button", { name: /^Download/ })).toBeNull();
  });

  it("goes by File kinds for one Recalled, whose name is hidden", async () => {
    const { id } = await available(db, storage, {
      title: "Someone else’s",
      holding: { "a.pdf": "payslip", "b.pdf": "payslip", "c.pdf": "other" },
    });
    await filesDataOf(db, storage).recall(id, {
      side: "operations_team",
      reason: "wrong_recipient",
      note: "Meant for Hannah",
    });
    renderAt("/your-files", own);

    const recalled = await screen.findByRole("article", {
      name: "2 payslips, 1 other file",
    });
    expect(within(recalled).getAllByText("File name hidden")).toHaveLength(3);
    expect(within(recalled).queryByRole("button")).toBeNull();
    expect(within(recalled).getByText(/^Recalled ·/)).toBeVisible();
    expect(document.body).not.toHaveTextContent(
      /Someone else’s|wrong recipient|Hannah/i,
    );
  });

  it("has them recall what they sent, and says why they did", async () => {
    await sent(asOliver, { recipient: fromOliver, title: "Wrong passport" });
    renderAt("/your-files", own);

    fireEvent.click(await screen.findByRole("button", { name: "Recall" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: "Wrong file" }));
    fireEvent.click(dialog.getByRole("button", { name: "Recall" }));

    const article = within(
      await screen.findByRole("article", { name: "Wrong passport" }),
    );
    expect(await article.findByRole("note")).toHaveTextContent(
      "This Transfer was RecalledWrong file",
    );
    expect(article.queryByRole("button")).toBeNull();
  });

  it("pages each list on its own", async () => {
    for (let i = 1; i <= 11; i++) {
      await sent(asOliver, { recipient: fromOliver, title: `No. ${i}` });
    }
    renderAt("/your-files", own);

    const pages = within(
      await screen.findByRole("navigation", { name: "Pages of You sent" }),
    );
    expect(screen.queryByRole("article", { name: "No. 1" })).toBeNull();
    fireEvent.click(pages.getByRole("link", { name: "Next page" }));

    expect(await screen.findByRole("article", { name: "No. 1" })).toBeVisible();
    expect(location()).toBe("/your-files?you-sent=2");
  });

  it("says whose each is, for someone with several Counterparties", async () => {
    await available(db, storage, { title: "November pay" });
    renderAt("/your-files", {
      ...own,
      grants: ownGrants("Oliver Bennett", "Brightside Homes"),
    });

    expect(
      await screen.findByText(
        "For Oliver Bennett · About Acme Construction Ltd",
      ),
    ).toBeVisible();
  });

  it("is a Section beside our staff's for someone on both sides", async () => {
    renderAt("/", {
      ...own,
      grants: { ...own.grants, ...memberGrants("UK Payroll Team") },
    });

    const sections = within(
      await screen.findByRole("navigation", { name: "Sections" }),
    );
    expect(screen.getByRole("link", { name: "Send files" })).toHaveAttribute(
      "href",
      "/transfers/new",
    );
    fireEvent.click(sections.getByRole("link", { name: "Your files" }));

    await list("For you");
    expect(screen.getByRole("link", { name: "Send files" })).toHaveAttribute(
      "href",
      "/your-files/send",
    );
  });
});

describe("We need from you", () => {
  const staff = filesDataOf(db, storage);
  const request = {
    legalEntityId: oliver.legalEntityId,
    counterparty: counterparty("Oliver Bennett"),
    title: "Proof of identity",
    kinds: ["identity_document" as const, "bank_details" as const],
    dueOn: "2099-01-31",
  };

  it("comes first, with what's wanted, from whom and by when", async () => {
    const id = await asked(staff, request);
    renderAt("/your-files", own);

    const item = within(
      await screen.findByRole("article", { name: "Proof of identity" }),
    );
    expect(
      item.getByText("Identity document, Bank details · due 31 Jan 2099"),
    ).toBeVisible();
    expect(
      item.getByText("From UK Payroll Team · About Acme Construction Ltd"),
    ).toBeVisible();
    expect(
      item.getByRole("link", { name: "Send these files" }),
    ).toHaveAttribute("href", `/your-files/send?request=${id}`);
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map(({ textContent }) => textContent),
    ).toEqual(["We need from you", "For you", "You sent"]);
    expect(screen.queryByText(testUser.name)).toBeNull();
  });

  it("says one is overdue, and that what they sent was Refused", async () => {
    const id = await asked(staff, request);
    await db
      .updateTable("fileRequests")
      .set({ dueOn: "2020-01-31" })
      .where("id", "=", id)
      .execute();
    const answer = await sent(asOliver, { recipient: { fileRequestId: id } });
    await end(db, storage, answer, "THREATS_FOUND", "payslip.pdf");
    renderAt("/your-files", own);

    const item = within(
      await screen.findByRole("article", { name: "Proof of identity" }),
    );
    expect(item.getByText("Overdue")).toBeVisible();
    expect(item.getByText(/was due 31 Jan 2020/)).toBeVisible();
    expect(item.getByText(/wasn’t accepted/)).toBeVisible();
  });

  it("says when there's nothing", async () => {
    renderAt("/your-files", own);

    expect(await screen.findByText("No File requests to answer")).toBeVisible();
  });
});

describe("what the server sends", () => {
  const sentTo = async (options: Parameters<typeof contextOf>[0]) => {
    const args = {
      url: new URL("http://localhost:3000/your-files"),
      context: contextOf(options),
    } as never;
    return JSON.stringify([await sectionsLoader(args), await loader(args)]);
  };

  it("holds none of our people's names or emails, nor one that's Checking", async () => {
    const { files } = await available(db, storage, { title: "November pay" });
    await filesDataOf(db, storage).download(
      { fileId: files["payslip.pdf"]!, side: "operations_team" },
      { networkAddress: "203.0.113.7", browser: "Ours" },
    );
    const checking = await sent(filesDataOf(db, storage), { title: "Secret" });

    const told = await sentTo(own);

    expect(told).toContain("November pay");
    for (const ours of [
      testUser.name,
      testUser.email,
      testUser.id,
      "203.0.113.7",
      "Secret",
      checking,
    ]) {
      expect(told).not.toContain(ours);
    }
  });

  it("holds nothing for someone who has left, nor for an Account of its Workers", async () => {
    await available(db, storage, { title: "November pay" });
    await sent(asOliver, { recipient: fromOliver, title: "My passport" });

    for (const grants of [{}, ownGrants("Acme Construction")]) {
      expect(await sentTo({ ...own, grants })).not.toMatch(
        /November pay|passport|payslip/,
      );
    }
  });
});

describe("our staff's pages, to a Counterparty", () => {
  it("don't hold a Transfer that's for them, which has no page", async () => {
    const { id } = await available(db, storage);
    renderAt(`/transfers/${id}`, own);

    expect(
      await screen.findByRole("heading", { name: "Transfer not found" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Your files" }),
    ).toHaveAttribute("href", "/your-files");
  });

  it("don't let them send to anyone", async () => {
    renderAt("/transfers/new", own);

    expect(
      await screen.findByText("Only members of a Payroll team can send files"),
    ).toBeVisible();
  });
});

it("says so to someone who exchanges files with nobody", async () => {
  renderAt("/", { ...own, grants: {} });

  expect(
    await screen.findByText(
      "You don’t exchange files with our Operations teams",
    ),
  ).toBeVisible();
  expect(screen.queryByRole("link", { name: "Send files" })).toBeNull();
});

it("says it couldn't check when FGA doesn't answer", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  renderAt("/your-files", { ...own, unavailable: true });

  expect(await screen.findByRole("heading", { name: "503" })).toBeVisible();
});

describe("a possible mistake", () => {
  const olivia = filesDataOf(db, storage);
  const headings = () =>
    screen
      .getAllByRole("heading", { level: 2 })
      .map((each) => each.textContent);

  it("is Reported, then taken back, and its copies come first until they're deleted", async () => {
    const { id, files } = await available(db, storage, { title: "Not yours" });
    await asOliver.download(
      { fileId: files["payslip.pdf"]!, side: "counterparty" },
      { networkAddress: null, browser: null },
    );
    renderAt("/your-files", own);
    fireEvent.click(
      await screen.findByRole("button", { name: "This isn’t for us" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Report it" }));
    expect(await screen.findByText("Reported as not for you")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
    cleanup();

    await olivia.sayOf(id, {
      act: "mistake",
      side: "operations_team",
      reason: "wrong_recipient",
      note: "Secret note",
    });
    renderAt("/your-files", own);
    const copies = within(await list("Copies to delete"));
    expect(headings()).toEqual([
      "Copies to delete",
      "We need from you",
      "For you",
      "You sent",
    ]);
    expect(document.body).not.toHaveTextContent(/secret|not yours|wrong/i);
    expect(copies.getByText(/^From UK Payroll Team ·/)).toBeVisible();

    fireEvent.click(
      copies.getByRole("button", { name: "I can’t confirm this" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    const tell = dialog.getByRole("button", {
      name: "Tell the Administrators",
    });
    fireEvent.click(tell);
    expect(
      dialog.getByLabelText("What happened to the copies?"),
    ).toHaveAccessibleDescription("Say what happened");
    fireEvent.change(dialog.getByLabelText("What happened to the copies?"), {
      target: { value: "I sent it on" },
    });
    fireEvent.click(tell);
    expect(
      await screen.findByText("You’ve told us you can’t confirm this"),
    ).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", { name: /^I’ve deleted my copies/ }),
    );
    await vi.waitFor(() => expect(headings()).toHaveLength(3));
    expect(
      screen.getByText(/You’ve told us you deleted your copies/),
    ).toBeVisible();
  });

  it("is answered by whoever sent it, and says how many of us have copies", async () => {
    const { id, files } = await available(db, storage, {
      as: asOliver,
      recipient: fromOliver,
      title: "My passport",
    });
    await olivia.download(
      { fileId: files["payslip.pdf"]!, side: "operations_team" },
      { networkAddress: null, browser: null },
    );
    await olivia.sayOf(id, {
      act: "report",
      side: "operations_team",
      note: "Not one of ours",
    });
    renderAt("/your-files", own);
    const article = within(
      await screen.findByRole("article", { name: "My passport" }),
    );
    expect(article.getByRole("note")).toHaveTextContent(
      /Someone at UK Payroll Team says this isn’t for them.*Not one of ours/,
    );
    fireEvent.click(article.getByRole("button", { name: "Answer" }));
    fireEvent.click(
      await screen.findByRole("radio", { name: "No, it has the wrong file" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Recall Transfer" }));

    expect(
      await screen.findByText(
        "1 person downloaded it. 0 confirmed they deleted their copies.",
      ),
    ).toBeVisible();
    expect(document.body).not.toHaveTextContent(testUser.name);
  });
});
