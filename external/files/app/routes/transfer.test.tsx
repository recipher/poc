import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { findToast } from "@poc/ui/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { GuardDutyResult } from "../data/guardduty.server";
import { expireTransfers } from "../data/retention.server";
import { available, end as checkingEnded } from "../test/checked";
import {
  counterparty,
  filesDataOf,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sent,
  testUser,
} from "../test/data";
import { sample, zip } from "../test/made-up";
import { renderAt } from "../test/render";
import { findNote, noteNow } from "../test/notes";
import { testStorage } from "../test/storage";
import { meta } from "./transfer";

const db = await testDb<DB>();
const erasure = await testDb<DB>({ role: "files_erasure" });
const storage = await testStorage();
const id = await sent(filesDataOf(db, storage), {
  title: "November pay",
  message: "For Oliver alone",
  holding: { "payslip.pdf": "payslip" },
});

const end = (...asked: [string, GuardDutyResult, string]) =>
  checkingEnded(db, storage, ...asked);

it("shows a member the Transfer, being checked", async () => {
  renderAt(`/transfers/${id}`, { db, storage });

  expect(
    await screen.findByRole("heading", { name: "November pay" }),
  ).toBeVisible();
  expect(screen.getByText("Checking")).toBeVisible();
  expect(screen.getByText("We’re checking these files")).toBeVisible();
  expect(screen.getByText("For Oliver alone")).toBeVisible();
  expect(screen.getByText("payslip.pdf")).toBeVisible();
  expect(screen.getByText("Oliver Bennett")).toBeVisible();
});

it("says that it was sent, and by whom", async () => {
  renderAt(`/transfers/${id}`, { db, storage });

  const happened = await screen.findByRole("region", { name: "What happened" });
  expect(within(happened).getByText(`Sent by ${testUser.name}`)).toBeVisible();
});

it("is titled Transfer, never by its own title", async () => {
  renderAt(`/transfers/${id}`, { db, storage });
  await screen.findByRole("heading", { name: "November pay" });

  expect(meta()).toEqual([{ title: "Transfer" }]);
});

it("shows an Administrator in no team that it exists, not its message", async () => {
  renderAt(`/transfers/${id}`, { db, storage, grants: administratorGrants() });

  expect(
    await screen.findByText(/Only members of UK Payroll Team can read/),
  ).toBeVisible();
  expect(screen.queryByText("For Oliver alone")).toBeNull();
});

it("isn't found for a member of another team", async () => {
  renderAt(`/transfers/${id}`, {
    db,
    storage,
    grants: memberGrants("Portugal Payroll Team"),
  });

  expect(
    await screen.findByRole("heading", { name: "Transfer not found" }),
  ).toBeVisible();
});

it("says so when FGA doesn't answer, rather than Not found", async () => {
  renderAt(`/transfers/${id}`, { db, storage, unavailable: true });

  expect(await screen.findByRole("heading", { name: "503" })).toBeVisible();
});

describe("once it's Refused", () => {
  it("tells our staff which file and why, and what to do", async () => {
    const refused = await sent(filesDataOf(db, storage), {
      holding: { "good.pdf": "payslip", "bad.pdf": "other" },
    });
    await end(refused, "THREATS_FOUND", "bad.pdf");
    renderAt(`/transfers/${refused}`, { db, storage });

    const notice = await findNote();
    expect(notice).toHaveTextContent("These files weren’t accepted");
    expect(
      within(notice)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual(["bad.pdf: It contains malware. The scanner calls it Eicar."]);
    expect(notice).toHaveTextContent(
      "Oliver Bennett hasn’t received any of them",
    );
    expect(
      screen.getByRole("region", { name: "What happened" }),
    ).toHaveTextContent(/Refused$/);
  });

  it.each([
    [
      "payslip.pdf",
      sample("protected.pdf"),
      "It has a password, or is a PDF that limits printing or editing. Save it without that first.",
    ],
    [
      "contract.docx",
      sample("valid.doc"),
      "It isn’t the kind of file its name says. Save it again in the right format: renaming it isn’t enough.",
    ],
    [
      "payslips.zip",
      zip({ name: "payslip.pdf.exe" }),
      "It holds a program, a script or a file that can have macros. Take that out first.",
    ],
    [
      "inputs.zip",
      zip({ name: "a.csv" }).subarray(0, -1),
      "We couldn’t look inside it. It may be damaged, so try saving it again.",
    ],
  ])("says what Files' own check found in %s", async (name, held, why) => {
    const refused = await sent(filesDataOf(db, storage), {
      holding: { [name]: "other" },
      contents: { [name]: held },
    });
    await end(refused, "NO_THREATS_FOUND", name);
    renderAt(`/transfers/${refused}`, { db, storage });

    expect(within(await findNote()).getByRole("listitem")).toHaveTextContent(
      `${name}: ${why}`,
    );
  });

  it("isn't found for the Worker it was to", async () => {
    const refused = await sent(filesDataOf(db, storage));
    await end(refused, "THREATS_FOUND", "payslip.pdf");
    const { type, id } = oliver.counterparty;
    renderAt(`/transfers/${refused}`, {
      db,
      storage,
      grants: { [`${type}:${id}`]: ["can_view", "can_exchange_files"] },
    });

    expect(
      await screen.findByRole("heading", { name: "Transfer not found" }),
    ).toBeVisible();
  });
});

it("says when it became Available, by nobody", async () => {
  const { id } = await available(db, storage);
  renderAt(`/transfers/${id}`, { db, storage });

  const happened = await screen.findByRole("region", { name: "What happened" });
  expect(happened).toHaveTextContent(/Available$/);
  expect(within(screen.getByRole("article")).queryByRole("note")).toBeNull();
});

it("has an Administrator give one with no Legal Entity to a team", async () => {
  const arrived = await sent(
    filesDataOf(db, storage, {
      user: person("Hannah"),
      grants: ownGrants("Hannah Price"),
    }),
    { recipient: { from: counterparty("Hannah Price"), legalEntityId: null } },
  );
  renderAt(`/transfers/${arrived}`, {
    db,
    storage,
    grants: administratorGrants(),
  });

  expect(
    await screen.findByText(/^Nobody on our side can read the message/),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Give to this team" }));
  const teams = screen.getByRole("combobox", { name: "Give to" });
  expect(teams).toHaveAccessibleDescription("Choose an Operations team");
  fireEvent.click(teams);
  fireEvent.click(
    await screen.findByRole("option", { name: "UK Payroll Team" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Give to this team" }));

  expect(
    await screen.findByText(`Given to UK Payroll Team by ${testUser.name}`),
  ).toBeVisible();
  expect(await findToast("status")).toHaveTextContent("Operations team saved");
  // Which it can still be moved from.
  expect(screen.getByRole("combobox", { name: "Move to" })).toBeVisible();
});

it("says that it Expired, by nobody", async () => {
  const { id } = await available(db, storage, { title: "Last year's" });
  await db
    .updateTable("transfers")
    .set({ expiresOn: "2026-01-10" })
    .where("id", "=", id)
    .execute();
  await expireTransfers(db, new Date("2026-01-11T00:05:00Z"));
  renderAt(`/transfers/${id}`, { db, storage });

  expect(
    await screen.findByRole("region", { name: "What happened" }),
  ).toHaveTextContent(/Expired$/);
  expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
});

describe("recalling", () => {
  const recallButton = () => screen.findByRole("button", { name: "Recall" });

  it("needs a reason, and shows it once it's Recalled", async () => {
    const { id } = await available(db, storage, { title: "To the wrong one" });
    renderAt(`/transfers/${id}`, { db, storage });

    fireEvent.click(await recallButton());
    const dialog = within(await screen.findByRole("dialog"));
    const submit = dialog.getByRole("button", { name: "Recall" });
    fireEvent.click(submit);
    expect(
      dialog.getByRole("radiogroup", { name: "Why?" }),
    ).toHaveAccessibleDescription("Choose a reason");
    for (const radio of dialog.getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
    fireEvent.click(dialog.getByRole("radio", { name: "Wrong recipient" }));
    fireEvent.change(dialog.getByLabelText("Note (optional)"), {
      target: { value: "Meant for Hannah" },
    });
    fireEvent.click(submit);

    const notice = await findNote();
    expect(notice).toHaveTextContent("This Transfer was Recalled");
    expect(notice).toHaveTextContent("Wrong recipient");
    expect(notice).toHaveTextContent("Meant for Hannah");
    expect(notice).toHaveTextContent("Oliver Bennett can see that it was");
    expect(screen.getByText(`Recalled by ${testUser.name}`)).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await findToast("status")).toHaveTextContent(/^Transfer recalled$/);
    expect(screen.queryByRole("button", { name: "Recall" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
  });

  it("shows how it stands when it had already ended", async () => {
    const id = await sent(filesDataOf(db, storage));
    renderAt(`/transfers/${id}`, { db, storage });
    fireEvent.click(await recallButton());
    fireEvent.click(await screen.findByRole("radio", { name: "Wrong file" }));
    await end(id, "THREATS_FOUND", "payslip.pdf");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Recall",
      }),
    );

    expect(
      await screen.findByText("These files weren’t accepted"),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Recall" })).toBeNull();
  });

  it("isn't offered for what a Counterparty sent, and hides what it held", async () => {
    const theirs = filesDataOf(db, storage, {
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    });
    const { id } = await available(db, storage, {
      as: theirs,
      title: "Secret title",
      holding: { "secret.pdf": "payslip" },
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    });
    renderAt(`/transfers/${id}`, { db, storage });
    await screen.findByRole("heading", { name: "Secret title" });
    expect(screen.queryByRole("button", { name: "Recall" })).toBeNull();
    cleanup();

    await theirs.recall(id, {
      side: "counterparty",
      reason: "wrong_file",
      note: "Secret note",
    });
    renderAt(`/transfers/${id}`, { db, storage });

    expect(
      await screen.findByRole("heading", { name: "1 payslip" }),
    ).toBeVisible();
    expect(noteNow()).toHaveTextContent(
      "Oliver Bennett recalled this Transfer",
    );
    expect(screen.getByText("File name hidden")).toBeVisible();
    expect(document.body).not.toHaveTextContent(/secret|wrong file/i);
    cleanup();

    renderAt("/everything", { db, storage });
    expect(
      await screen.findByRole("link", { name: "1 payslip" }),
    ).toHaveAttribute("href", `/transfers/${id}?in=everything`);
  });
});

describe("a Payroll provider with no Overseas basis in force", () => {
  it("is said not to be able to download, with where an Administrator records one", async () => {
    const provider = counterparty("Recipher Payroll NL");
    const { id } = await available(db, storage);
    // Sent while its basis was in force.
    await db
      .updateTable("transfers")
      .set({ counterpartyType: provider.type, counterpartyId: provider.id })
      .where("id", "=", id)
      .execute();
    const says = "Recipher Payroll NL can’t download these files for now";
    const record = { name: "Record an Overseas basis" };
    renderAt(`/transfers/${id}`, { db, storage });
    expect(await screen.findByText(says)).toBeVisible();
    expect(screen.queryByRole("link", record)).toBeNull();
    cleanup();

    renderAt(`/transfers/${id}`, {
      db,
      storage,
      grants: administratorGrants(),
    });
    expect(await screen.findByRole("link", record)).toBeVisible();
  });
});

describe("erasing", () => {
  const administrator = {
    db,
    erasure,
    storage,
    user: person("Alice"),
    grants: administratorGrants(),
  };

  it("warns of a Misdelivery's report, needs a reason, and leaves nothing to see", async () => {
    const { id } = await available(db, storage, {
      title: "Secret title",
      message: "Secret message",
      holding: { "secret.pdf": "payslip" },
    });
    renderAt(`/transfers/${id}`, administrator);

    fireEvent.click(await screen.findByRole("button", { name: "Erase" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "A report of the breach may need its title and file names",
    );
    const submit = dialog.getByRole("button", { name: "Erase" });
    const reason = dialog.getByLabelText("Reason");
    fireEvent.change(reason, { target: { value: "  " } });
    fireEvent.click(submit);
    expect(reason).toHaveAccessibleDescription("Enter a reason");
    fireEvent.change(reason, { target: { value: "The Account asked" } });
    fireEvent.click(submit);

    expect(
      await screen.findByRole("heading", { name: "1 payslip" }),
    ).toBeVisible();
    const notice = noteNow();
    expect(notice).toHaveTextContent("This Transfer was Erased");
    expect(notice).toHaveTextContent("The Account asked");
    expect(screen.getByText("File name erased")).toBeVisible();
    expect(screen.getByText("Erased by Alice")).toBeVisible();
    expect(await findToast("status")).toHaveTextContent(/^Transfer erased$/);
    expect(screen.queryByRole("dialog")).toBeNull();
    // It may still turn out to have been a mistake.
    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["It was a mistake"]);
    // Nothing would clear what's written of it now.
    fireEvent.click(screen.getByRole("button", { name: "It was a mistake" }));
    expect(
      await screen.findByLabelText("Note (optional)"),
    ).toHaveAccessibleDescription(
      /This Transfer was Erased, and what you write now can’t be/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.body).not.toHaveTextContent(/secret/i);
    cleanup();

    // Our members too, why included.
    renderAt(`/transfers/${id}`, { db, storage });
    expect(await findNote()).toHaveTextContent("The Account asked");
    cleanup();

    // Its Counterparty only that it was.
    renderAt("/your-files", {
      db,
      storage,
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    });
    const theirs = (
      await screen.findByText("This Transfer was Erased")
    ).closest("article");
    expect(theirs).toHaveTextContent("1 payslip");
    expect(theirs).not.toHaveTextContent(/secret|The Account asked|Alice/i);
  });

  it("has a Misdelivery's timeline downloaded first", async () => {
    const { id } = await available(db, storage);
    await filesDataOf(db, storage).recall(id, {
      side: "operations_team",
      reason: "wrong_file",
      note: "",
    });
    renderAt(`/transfers/${id}`, administrator);

    fireEvent.click(await screen.findByRole("button", { name: "Erase" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("download its timeline first");
    expect(
      within(dialog).getByRole("link", { name: "Download timeline" }),
    ).toHaveAttribute("href", `/misdeliveries/${id}/timeline`);
  });

  it("isn't offered to its team's members", async () => {
    const { id } = await available(db, storage);
    renderAt(`/transfers/${id}`, { db, storage });

    await screen.findByRole("button", { name: "Recall" });
    expect(screen.queryByRole("button", { name: "Erase" })).toBeNull();
  });
});

describe("a possible mistake", () => {
  const theirs = filesDataOf(db, storage, {
    user: person("Oliver"),
    grants: ownGrants("Oliver Bennett"),
  });
  const ours = filesDataOf(db, storage);
  const side = "counterparty" as const;
  const happened = () => screen.getByRole("region", { name: "What happened" });

  async function reported() {
    const { id } = await available(db, storage, { title: "To be answered" });
    await theirs.sayOf(id, { act: "report", side, note: "Meant for Hannah" });
    renderAt(`/transfers/${id}`, { db, storage });
    fireEvent.click(await screen.findByRole("button", { name: "Answer" }));
    return { id, dialog: within(await screen.findByRole("dialog")) };
  }

  it("is answered as right, which opens it again", async () => {
    const { dialog } = await reported();
    expect(noteNow(true)).toHaveTextContent(
      /Oliver says this isn’t for them.*Meant for Hannah.*72 hours/,
    );
    fireEvent.click(dialog.getByRole("button", { name: "Open it again" }));
    expect(
      dialog.getByRole("radiogroup", { name: "Was it right?" }),
    ).toHaveAccessibleDescription("Choose an answer");
    fireEvent.click(dialog.getByRole("radio", { name: "Yes, it’s right" }));
    fireEvent.change(dialog.getByLabelText("Note (optional)"), {
      target: { value: "It is yours" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Open it again" }));

    await vi.waitFor(() =>
      expect(noteNow()).toHaveTextContent(
        `${testUser.name} says this is right`,
      ),
    );
    expect(noteNow()).toHaveTextContent("It is yours");
    expect(screen.queryByText("Reported")).toBeNull();
    expect(screen.getByRole("button", { name: "Recall" })).toBeVisible();
    expect(happened()).toHaveTextContent(
      new RegExp(`Reported by Oliver.*Said to be right by ${testUser.name}$`),
    );
  });

  it("is answered as a mistake, which recalls it", async () => {
    const { dialog } = await reported();
    expect(screen.queryByRole("button", { name: "Recall" })).toBeNull();
    fireEvent.click(
      dialog.getByRole("radio", { name: "No, it went to the wrong recipient" }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Recall Transfer" }));

    expect(await screen.findByText("Misdelivery")).toBeVisible();
    expect(noteNow()).toHaveTextContent(
      "This Transfer was RecalledWrong recipient",
    );
    expect(
      screen.getByRole("region", { name: "Copies to be deleted" }),
    ).toHaveTextContent("Nobody downloaded it");
  });

  it("is asked about afresh each time it's opened", async () => {
    const { dialog } = await reported();
    fireEvent.click(dialog.getByRole("radio", { name: /^No, .*wrong file$/ }));
    expect(
      dialog.getByRole("button", { name: "Recall Transfer" }),
    ).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    const again = within(
      await screen.findByRole("dialog", { name: /^Was this meant for Oliver/ }),
    );
    expect(again.getByRole("button", { name: "Open it again" })).toBeVisible();
  });

  it("is marked once it has Expired, and its status stays", async () => {
    const { id } = await available(db, storage);
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2026-01-01" })
      .where("id", "=", id)
      .execute();
    await expireTransfers(
      await testDb<DB>({ role: "files_retention" }),
      new Date(),
    );
    renderAt(`/transfers/${id}`, { db, storage });
    fireEvent.click(
      await screen.findByRole("button", { name: "It was a mistake" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: "Wrong file" }));
    fireEvent.click(dialog.getByRole("button", { name: "Mark" }));

    expect(await screen.findByText("Misdelivery")).toBeVisible();
    expect(noteNow()).toHaveTextContent("This was a mistakeWrong file");
    expect(screen.getByText("Expired", { selector: "span" })).toBeVisible();
    expect(happened()).toHaveTextContent(
      `Marked as a Misdelivery by ${testUser.name}`,
    );
  });

  it("is Reported by our side of what a Counterparty sent, who then can't download it", async () => {
    const { id } = await available(db, storage, {
      as: theirs,
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    });
    renderAt(`/transfers/${id}`, { db, storage });
    fireEvent.click(
      await screen.findByRole("button", { name: "This isn’t for us" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Report it" }));

    expect(
      await screen.findByText("Reported as not for this team"),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await findToast("status")).toHaveTextContent("Transfer reported");
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
  });

  it("shows who can't confirm to the team, and why to an Administrator alone", async () => {
    const { id, files } = await available(db, storage);
    await theirs.download(
      { fileId: files["payslip.pdf"]!, side },
      { networkAddress: null, browser: null },
    );
    await ours.recall(id, {
      side: "operations_team",
      reason: "wrong_file",
      note: "",
    });
    const openers = {
      [`worker:${oliver.counterparty.id}`]: [person("Oliver").email],
    };
    const copies = () =>
      screen.findByRole("region", { name: "Copies to be deleted" });

    renderAt(`/transfers/${id}`, { db, storage, openers });
    expect(await copies()).toHaveTextContent(/Oliver.*Hasn’t answered/);
    cleanup();
    await theirs.sayOf(id, { act: "cannotConfirm", side, note: "Sent it on" });
    renderAt(`/transfers/${id}`, { db, storage, openers });
    expect(await copies()).toHaveTextContent(/Can’t confirm/);
    expect(document.body).not.toHaveTextContent("Sent it on");
    cleanup();
    renderAt(`/transfers/${id}`, {
      db,
      storage,
      openers,
      grants: administratorGrants(),
    });
    expect(await copies()).toHaveTextContent("Sent it on");
  });

  it("has our member delete their copies of what a Counterparty took back", async () => {
    const { id, files } = await available(db, storage, {
      as: theirs,
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    });
    await ours.download(
      { fileId: files["payslip.pdf"]!, side: "operations_team" },
      { networkAddress: null, browser: null },
    );
    await theirs.recall(id, { side, reason: "wrong_file", note: "" });
    renderAt(`/transfers/${id}`, { db, storage });
    fireEvent.click(
      await screen.findByRole("button", { name: /^I’ve deleted my copies/ }),
    );

    expect(
      await screen.findByText("You’ve told us you deleted your copies"),
    ).toBeVisible();
    expect(await findToast("status")).toHaveTextContent(
      "Copies confirmed deleted",
    );
    expect(
      screen.queryByRole("region", { name: "Copies to be deleted" }),
    ).toBeNull();
  });
});
