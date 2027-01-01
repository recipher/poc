import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AskRequest } from "../lib/file-requests";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  ownGrants,
  person,
} from "../test/data";
import { madeUp } from "../test/made-up";
import {
  contextOf,
  location,
  renderAt,
  type RenderOptions,
} from "../test/render";
import { findToast } from "../test/toasts";
import { testStorage } from "../test/storage";
import { action as uploadsAction } from "./transfer-uploads";

const db = await testDb<DB>();
const storage = await testStorage();

function openAs(...names: string[]): RenderOptions {
  return openAt("/your-files/send", ...names);
}

function openAt(url: string, ...names: string[]): RenderOptions {
  const options = {
    db,
    storage,
    user: person("Sam"),
    grants: ownGrants(...names),
  };
  vi.stubGlobal("fetch", (path: string, init: RequestInit) =>
    uploadsAction({
      request: new Request(`http://localhost:3000${path}`, init),
      context: contextOf(options),
    } as never),
  );
  renderAt(url, options);
  return options;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const send = () => screen.getByRole("button", { name: "Send" });

async function pick(label: string, option: string) {
  fireEvent.click(await screen.findByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function fill(title: string) {
  fireEvent.change(await screen.findByLabelText("Files"), {
    target: { files: [new File([madeUp("hours.csv")], "hours.csv")] },
  });
  fireEvent.keyDown(
    screen.getByRole("combobox", { name: "What hours.csv is" }),
    { key: "Enter" },
  );
  fireEvent.click(await screen.findByRole("option", { name: "Payroll input" }));
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: title },
  });
}

async function pressSend() {
  await waitFor(() => expect(send()).toBeEnabled());
  fireEvent.click(send());
}

describe("sending to us", () => {
  it("takes one step, and shows it on their page being checked", async () => {
    const options = openAs("Oliver Bennett");

    // Their only Legal Entity, so there's nothing to choose.
    expect(await screen.findByText("UK Payroll Team")).toBeVisible();
    expect(screen.queryByRole("combobox")).toBeNull();
    await fill("My hours");
    await pressSend();

    const mine = await screen.findByRole("article", { name: "My hours" });
    expect(await findToast("status")).toHaveTextContent(/^Transfer sent$/);
    expect(location()).toBe("/your-files");
    expect(within(mine).getByText("Checking")).toBeVisible();
    const { transfers } = await filesDataOf(
      db,
      storage,
      options,
    ).listOwnTransfers("in");
    expect(transfers).toMatchObject([
      { title: "My hours", legalEntity: "Acme Construction Ltd" },
    ]);
  });

  it("asks which Legal Entity of someone with several", async () => {
    const options = openAs("Harbour Property Group");
    await fill("Two companies");
    await waitFor(() => expect(screen.queryByText("Checking…")).toBeNull());
    fireEvent.click(send());
    expect(
      screen.getByRole("combobox", { name: "Legal Entity" }),
    ).toHaveAccessibleDescription("Choose a Legal Entity");

    await pick("Legal Entity", "Harbour Property Group Ltda.");
    expect(screen.getByText("Portugal Payroll Team")).toBeVisible();
    await pressSend();

    await screen.findByRole("article", { name: "Two companies" });
    const { transfers } = await filesDataOf(
      db,
      storage,
      options,
    ).listOwnTransfers("in");
    expect(transfers).toMatchObject([
      { legalEntity: "Harbour Property Group Ltda." },
    ]);
  });

  it("asks whom it's for of someone with several Counterparties", async () => {
    openAs("Hannah Price", "Lohnwerk GmbH");

    await pick("Who are you sending for?", "Lohnwerk GmbH (Payroll provider)");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You’re not Connected to a Legal Entity",
    );
    fireEvent.click(send());
    expect(
      screen.getByRole("combobox", { name: "Who are you sending for?" }),
    ).toHaveAccessibleDescription("Choose someone you can send for");

    // Connected to none, so it waits for an Administrator.
    await pick("Who are you sending for?", "Hannah Price (Worker)");
    expect(screen.getByText("our Operations team")).toBeVisible();
    await fill("My contract");
    await pressSend();
    await screen.findByRole("article", { name: "My contract" });
  });

  it("says why when it's refused on Send", async () => {
    openAs("Callum Reid");
    await fill("Too late");
    await db
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", counterparty("Callum Reid").id)
      .execute();
    await pressSend();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your record here is Archived",
    );
    expect(location()).toBe("/your-files/send");
  });

  it("offers nothing to someone who's nobody's", async () => {
    openAs();

    expect(
      await screen.findByText(
        "You don’t exchange files with our Operations teams",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("form")).toBeNull();
  });
});

describe("answering a File request", () => {
  const staff = filesDataOf(db, storage);
  const request = (parts: Partial<AskRequest> = {}) =>
    asked(staff, {
      legalEntityId: legalEntityId("Acme Construction Ltd"),
      counterparty: counterparty("Oliver Bennett"),
      title: "Your hours",
      kinds: ["payroll_input"],
      dueOn: null,
      ...parts,
    } as AskRequest);

  it("asks for nothing the request says, its File kind included", async () => {
    const id = await request();
    const options = openAt(`/your-files/send?request=${id}`, "Oliver Bennett");

    expect(
      await screen.findByRole("heading", { name: "Your hours" }),
    ).toBeVisible();
    expect(screen.getByText("UK Payroll Team")).toBeVisible();
    expect(screen.getByText("We need: Payroll input")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Files"), {
      target: { files: [new File([madeUp("hours.csv")], "hours.csv")] },
    });
    expect(
      screen.getByRole("combobox", { name: "What hours.csv is" }),
    ).toHaveTextContent("Payroll input");
    await pressSend();

    expect(
      await screen.findByRole("link", { name: "Send more" }),
    ).toHaveAttribute("href", `/your-files/send?request=${id}`);
    expect(location()).toBe("/your-files");
    expect(
      await filesDataOf(db, storage, options).readOwnFileRequest(id),
    ).toMatchObject({ answer: "answered" });
  });

  it("offers only the File kinds wanted, when there are several", async () => {
    const id = await request({ kinds: ["contract", "bank_details"] });
    openAt(`/your-files/send?request=${id}`, "Oliver Bennett");

    fireEvent.change(await screen.findByLabelText("Files"), {
      target: { files: [new File([madeUp("a.csv")], "a.csv")] },
    });
    fireEvent.keyDown(screen.getByRole("combobox", { name: "What a.csv is" }), {
      key: "Enter",
    });
    await screen.findByRole("option", { name: "Contract" });
    expect(
      screen.getAllByRole("option").map(({ textContent }) => textContent),
    ).toEqual(["Contract", "Bank details"]);
  });

  it("says so once it's closed, or when it's somebody else's", async () => {
    const id = await request();
    openAt(`/your-files/send?request=${id}`, "Hannah Price");

    expect(
      await screen.findByText(/closed, or isn’t yours to answer/),
    ).toBeVisible();
    expect(screen.queryByText("Your hours")).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: /without one/ }));
    expect(
      await screen.findByRole("heading", { name: "What are you sending?" }),
    ).toBeVisible();
  });
});

it("never sends the page a Legal Entity or team that isn't theirs", async () => {
  const { loader } = await import("./send-to-us");
  const told = await loader({
    url: new URL("http://localhost:3000/your-files/send"),
    context: contextOf({
      db,
      storage,
      user: person("Sam"),
      grants: ownGrants("Oliver Bennett"),
    }),
  } as never);

  expect(told.choices?.flatMap(({ legalEntities }) => legalEntities)).toEqual([
    {
      id: legalEntityId("Acme Construction Ltd"),
      name: "Acme Construction Ltd",
      operationsTeam: "UK Payroll Team",
    },
  ]);
});

it("takes no Transfer another site's form could send", async () => {
  const { action } = await import("./send-to-us");
  const posted = action({
    request: new Request("http://localhost:3000/your-files/send", {
      method: "POST",
      body: new URLSearchParams({ title: "Your hours" }),
    }),
    context: contextOf({
      db,
      storage,
      user: person("Sam"),
      grants: ownGrants("Oliver Bennett"),
    }),
  } as never);

  await expect(posted).rejects.toMatchObject({ init: { status: 415 } });
});
