import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AskRequest } from "../lib/file-requests";
import { available } from "../test/checked";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  ownGrants,
  person,
  teamId,
} from "../test/data";
import { contextOf, location, renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { action, meta } from "./file-request";

const db = await testDb<DB>();
const erasure = await testDb<DB>({ role: "files_erasure" });
const storage = await testStorage();
const staff = { db, storage };
const administrator = { ...staff, grants: administratorGrants() };
const files = filesDataOf(db, storage);

const request: AskRequest = {
  legalEntityId: legalEntityId("Acme Construction Ltd"),
  counterparty: counterparty("Oliver Bennett"),
  title: "November hours",
  kinds: ["payroll_input"],
  dueOn: "2099-01-31",
};

/** Presses the button `name`, once it can be. */
async function press(name: string, where = within(document.body)) {
  await waitFor(() =>
    expect(where.getByRole("button", { name })).toBeEnabled(),
  );
  fireEvent.click(where.getByRole("button", { name }));
}

async function pick(label: string, option: string) {
  fireEvent.click(await screen.findByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const titled = (value: string) =>
  fireEvent.change(screen.getByLabelText("Title"), { target: { value } });

describe("asking for files", () => {
  it("asks who, what and by when, warning against personal details, then opens it", async () => {
    renderAt("/requests/new", staff);
    await pick("Legal entity", "Acme Construction Ltd");
    fireEvent.click(await screen.findByRole("radio", { name: /^Oliver/ }));
    expect(screen.getByLabelText("Title")).toHaveAccessibleDescription(
      /Leave out personal details/,
    );
    titled("December hours");
    const ask = screen.getByRole("button", { name: "Ask Oliver Bennett" });
    expect(ask).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Payroll input" }));
    fireEvent.click(ask);

    expect(
      await screen.findByRole("heading", { name: "December hours" }),
    ).toBeVisible();
    expect(location()).toMatch(/^\/requests\/[0-9A-Z]{26}$/);
    expect(screen.getByText("Payroll input")).toBeVisible();
  });

  it("asks someone with no Legal Entity as a team", async () => {
    renderAt("/requests/new", staff);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Ask a worker or account with no legal entity",
      }),
    );
    await pick("Your operations team", "UK Payroll Team");
    fireEvent.click(await screen.findByRole("radio", { name: /^Hannah/ }));
    titled("Contract");
    fireEvent.click(screen.getByRole("checkbox", { name: "Contract" }));
    await press("Ask Hannah Price");

    expect(await screen.findByText("Asked of")).toBeVisible();
    expect(screen.getByText("Hannah Price")).toBeVisible();
    expect(location()).toMatch(/^\/requests\/[0-9A-Z]{26}$/);
  });

  it("says why it was refused", async () => {
    renderAt("/requests/new", {
      ...staff,
      openers: {
        [`payroll_provider:${counterparty("Northgate Payroll Services").id}`]:
          [],
      },
    });
    await pick("Legal entity", "Acme Construction Ltd");
    fireEvent.click(await screen.findByRole("radio", { name: /^Northgate/ }));
    titled("Results");
    fireEvent.click(screen.getByRole("checkbox", { name: "Payroll result" }));
    await press("Ask Northgate Payroll Services");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nobody there can use Files yet",
    );
  });

  it("is only for members of a team", async () => {
    renderAt("/requests/new", administrator);

    expect(
      await screen.findByText(
        "Only members of an operations team can ask for files.",
      ),
    ).toBeVisible();
  });
});

describe("a File request's page", () => {
  it("is never titled by it", () => {
    expect(meta()).toEqual([{ title: "File request" }]);
  });

  it("shows what was sent in answer, and each leads to the other", async () => {
    const id = await asked(files, request);
    const answer = await available(db, storage, {
      as: filesDataOf(db, storage, {
        user: person("Oliver"),
        grants: ownGrants("Oliver Bennett"),
      }),
      recipient: { fileRequestId: id },
      title: "My hours",
    });
    renderAt(`/requests/${id}`, staff);

    fireEvent.click(await screen.findByRole("link", { name: "My hours" }));
    const back = await screen.findByRole("link", { name: "November hours" });
    expect(location()).toBe(`/transfers/${answer.id}`);
    fireEvent.click(back);

    expect(await screen.findByText("Answered")).toBeVisible();
    expect(screen.getByText("Open")).toBeVisible();
  });

  it("is edited, then completed, each kept in what happened", async () => {
    const id = await asked(files, request);
    renderAt(`/requests/${id}`, staff);
    await screen.findByRole("heading", { name: "November hours" });

    await press("Edit");
    titled("All of November");
    await press("Save");
    expect(
      await screen.findByText(
        "Edited by Olivia Marsh: title now “All of November”",
      ),
    ).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await press("Complete");
    await press("Complete", within(await screen.findByRole("dialog")));

    expect(await screen.findByText("Completed by Olivia Marsh")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("is cancelled only once that's confirmed", async () => {
    const id = await asked(files, request);
    renderAt(`/requests/${id}`, staff);
    await screen.findByRole("heading", { name: "November hours" });

    await press("Cancel request");
    const dialog = within(await screen.findByRole("dialog"));
    expect((await files.readFileRequest(id))!.status).toBe("open");
    await press("Cancel request", dialog);

    expect(await screen.findByText("Cancelled by Olivia Marsh")).toBeVisible();
  });

  it("can only be read by an Administrator who isn't a member", async () => {
    const id = await asked(files, request);
    renderAt(`/requests/${id}`, administrator);

    await screen.findByRole("heading", { name: "November hours" });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: "Send them files" })).toBeNull();
  });

  it("has its title erased by an Administrator, once it's closed", async () => {
    const id = await asked(files, request);
    const { kinds, dueOn } = request;
    await files.editFileRequest(id, { title: "Hours again", kinds, dueOn });
    await files.closeFileRequest(id, "completed");
    renderAt(`/requests/${id}`, {
      ...administrator,
      erasure,
      user: person("Alice"),
    });

    await press("Erase title");
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Reason"), {
      target: { value: "It named someone" },
    });
    await press("Erase for good", dialog);

    expect(
      await screen.findByRole("heading", { name: "Payroll input" }),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("It named someone");
    expect(screen.getByText("Title erased by Alice")).toBeVisible();
    expect(screen.getByText("Completed")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.body).not.toHaveTextContent(/hours/i);
  });

  it("isn't there for the Counterparty it asks", async () => {
    const id = await asked(files, request);
    renderAt(`/requests/${id}`, {
      ...staff,
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    });

    expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
  });

  it("takes no change another site's form could send", async () => {
    const id = await asked(files, request);
    const posted = action({
      params: { fileRequestId: id },
      request: new Request("http://localhost:3000", {
        method: "POST",
        body: new URLSearchParams({ closeAs: "cancelled" }),
      }),
      context: contextOf(staff),
    } as never);

    await expect(posted).rejects.toMatchObject({ init: { status: 415 } });
  });
});

describe("sending from a File request", () => {
  it("has whom it's to filled in", async () => {
    const id = await asked(files, request);
    renderAt(`/requests/${id}`, staff);

    fireEvent.click(
      await screen.findByRole("link", { name: "Send them files" }),
    );

    expect(
      await screen.findByRole("radio", { name: /^Oliver Bennett/ }),
    ).toBeChecked();
    expect(
      screen.getByRole("combobox", { name: "Legal entity" }),
    ).toHaveTextContent("Acme Construction Ltd");
  });

  it("has the team filled in too, for someone with no Legal Entity", async () => {
    const id = await asked(files, {
      ...request,
      legalEntityId: undefined,
      operationsTeamId: teamId("UK Payroll Team"),
      counterparty: counterparty("Hannah Price"),
    });
    renderAt(`/requests/${id}`, staff);

    fireEvent.click(
      await screen.findByRole("link", { name: "Send them files" }),
    );

    expect(
      await screen.findByRole("radio", { name: /^Hannah Price/ }),
    ).toBeChecked();
    expect(
      screen.getByRole("combobox", { name: "Your operations team" }),
    ).toHaveTextContent("UK Payroll Team");
  });
});
