import type { OwningAppEvent } from "@poc/events";
import { memoryPublisher, type MemoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { overTheNetwork, withServer } from "@poc/ui/react-router.testing";
import { expectNoToast } from "@poc/ui/testing";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { ownerOf, workerSelf } from "../test/fga";
import { TestRoot } from "../test/test-root";
import Worker, { loader as workerLoader } from "./worker";
import WorkerEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "./worker-edit";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";

// The tests change Workers' emails, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const seeded = (name: string) =>
  workers.find((worker) => worker.name === name)!;

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** Every field of `worker`, as its edit form submits them unchanged. */
function formOf(worker: (typeof workers)[number]) {
  return {
    name: worker.name,
    email: worker.email,
    country: worker.country,
    region: worker.region ?? "",
    location: worker.location,
    role: worker.role,
    status: worker.status,
    accountId: worker.accountId ?? "",
    startDate: worker.startDate,
  };
}

/** The Worker with `id` as it is now. */
const current = (id: string) =>
  owner
    .selectFrom("workers")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The ids of the Changes in the History of the Worker with `id`. */
const historyOf = (id: string) =>
  owner
    .selectFrom("history")
    .select("id")
    .where("recordId", "=", id)
    .orderBy("id")
    .execute();

let publisher: MemoryPublisher<OwningAppEvent>;

beforeEach(() => {
  publisher = memoryPublisher();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** A request's context, as the root middleware leaves it, for `grants`. */
function requestContext(grants: Grants = administratorGrants()) {
  const context = new RouterContextProvider();
  context.set(
    workerDataContext,
    createWorkerData(db, alice, publisher, fakeWriter()),
  );
  return withFga(context, grants);
}

/** Posts `fields` to the edit action of the Worker `id`, as Alice with `grants`. */
function edit(
  id: string,
  fields: Record<string, string>,
  grants: Grants = administratorGrants(),
) {
  return editAction({
    request: new Request(`http://worker.test/workers/${id}/edit`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { id },
    context: requestContext(grants),
  } as unknown as Parameters<typeof editAction>[0]);
}

const detailTypes = () => publisher.published.map((event) => event.detailType);

/** The `Email change requested` published, if one was. */
const requested = () =>
  publisher.published.find(
    (event) => event.detailType === "Email change requested",
  );

describe("on a stage that offers Email change", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_CHANGE_OFFERED", "true");
  });

  it("Same person keeps the email, saves the other fields, and asks for an Email change by the User", async () => {
    const sanne = seeded("Sanne Visser");

    const response = (await edit(sanne.id, {
      ...formOf(sanne),
      role: "Site manager",
      email: " Sanne.New@X.test ",
      ownerChange: "samePerson",
    })) as Response;

    expect(response.status).toBe(302);
    expect(await current(sanne.id)).toMatchObject({
      role: "Site manager",
      email: sanne.email,
    });
    expect(detailTypes().sort()).toEqual([
      "Email change requested",
      "Worker changed",
    ]);
    expect(requested()).toEqual({
      source: "poc.worker",
      detailType: "Email change requested",
      detail: {
        id: expect.stringMatching(/^[0-9A-Z]{26}$/),
        record: { kind: "worker", id: sanne.id },
        oldEmail: sanne.email,
        newEmail: "Sanne.New@X.test",
        by: alice,
      },
    });
  });

  it("Same person with only the email changed asks for an Email change, changing nothing and leaving no History", async () => {
    const luka = seeded("Luka Kovačević");
    const before = await current(luka.id);
    const history = await historyOf(luka.id);

    await edit(luka.id, {
      ...formOf(luka),
      email: "luka.new@x.test",
      ownerChange: "samePerson",
    });

    expect(await current(luka.id)).toEqual(before);
    expect(detailTypes()).toEqual(["Email change requested"]);
    expect(await historyOf(luka.id)).toEqual(history);
  });

  it("lets the Owner of the Worker's Account ask for the Same person", async () => {
    const lotte = seeded("Lotte Peeters");

    await edit(
      lotte.id,
      {
        ...formOf(lotte),
        email: "lotte.new@x.test",
        ownerChange: "samePerson",
      },
      ownerOf([lotte.accountId!]),
    );

    expect(await current(lotte.id)).toMatchObject({ email: lotte.email });
    expect(requested()?.detail).toMatchObject({
      record: { kind: "worker", id: lotte.id },
      oldEmail: lotte.email,
      newEmail: "lotte.new@x.test",
    });
  });

  it("New Owner saves the email and announces Worker changed, as without the dialog", async () => {
    const tendai = seeded("Tendai Moyo");

    await edit(tendai.id, {
      ...formOf(tendai),
      email: "someone.else@x.test",
      ownerChange: "newOwner",
    });

    expect(await current(tendai.id)).toMatchObject({
      email: "someone.else@x.test",
    });
    expect(detailTypes()).toEqual(["Worker changed"]);
  });

  it("rejects a changed email submitted with no choice, saving nothing", async () => {
    const mariana = seeded("Mariana Quispe");
    const before = await current(mariana.id);

    await expect(
      edit(mariana.id, { ...formOf(mariana), email: "x@x.test" }),
    ).rejects.toEqual(expect.objectContaining({ init: { status: 400 } }));
    expect(await current(mariana.id)).toEqual(before);
    expect(detailTypes()).toEqual([]);
  });

  it("needs no choice when the email is the same but for case and spaces", async () => {
    const sione = seeded("Sione Taufa");

    const response = (await edit(sione.id, {
      ...formOf(sione),
      role: "Foreman",
      email: ` ${sione.email.toUpperCase()} `,
    })) as Response;

    expect(response.status).toBe(302);
    expect(detailTypes()).toEqual(["Worker changed"]);
  });

  it("refuses Same person, 403, to a User who may not change the email", async () => {
    const aminata = seeded("Aminata Diop");

    await expect(
      edit(
        aminata.id,
        {
          ...formOf(aminata),
          email: "x@x.test",
          ownerChange: "samePerson",
        },
        workerSelf(aminata.id),
      ),
    ).rejects.toEqual(expect.objectContaining({ init: { status: 403 } }));
    expect(detailTypes()).toEqual([]);
  });
});

describe("on a stage that doesn't offer Email change", () => {
  it("ignores Same person and saves the email, making a New Owner", async () => {
    const inigo = seeded("Íñigo Fernández");

    await edit(inigo.id, {
      ...formOf(inigo),
      email: "inigo.new@x.test",
      ownerChange: "samePerson",
    });

    expect(await current(inigo.id)).toMatchObject({
      email: "inigo.new@x.test",
    });
    expect(detailTypes()).toEqual(["Worker changed"]);
  });
});

/** Renders the edit page of the Worker `id`, as a User with `grants`. */
function renderEdit(id: string, grants: Grants = administratorGrants()) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          {
            path: "/workers/:id",
            Component: Worker,
            // Slow, so the form sees its redirect load here.
            loader: overTheNetwork(workerLoader),
            children: [
              { index: true, Component: WorkerNotes, loader: notesLoader },
            ],
          },
          {
            path: "/workers/:id/edit",
            Component: WorkerEdit,
            loader: editLoader,
            action: withServer(editClientAction, editAction),
          },
        ],
      },
    ] as unknown as Parameters<typeof createRoutesStub>[0],
    requestContext(grants),
  );
  render(<Stub initialEntries={[`/workers/${id}/edit`]} />);
}

const emailField = () => screen.getByLabelText("Email");

/** Opens the Worker `id`'s edit form, types `email` as theirs, and saves. */
async function changeEmail(
  id: string,
  email: string,
  grants: Grants = administratorGrants(),
) {
  renderEdit(id, grants);
  await screen.findByRole("heading", { name: /^Edit / });
  fireEvent.change(emailField(), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
}

describe("the edit form, where Email change is offered", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_CHANGE_OFFERED", "true");
  });

  it("asks New Owner or Same person before saving a changed email, and Cancel goes back to the form as typed", async () => {
    const sefo = seeded("Sefo Tuilagi");
    const before = await current(sefo.id);

    await changeEmail(sefo.id, "sefo.new@x.test");

    const dialog = await screen.findByRole("dialog", {
      name: "New Owner or the same person?",
    });
    expect(dialog).toHaveTextContent(
      `New Owner: sefo.new@x.test becomes the Owner. ${sefo.email} keeps their sign-in.`,
    );
    expect(dialog).toHaveTextContent(
      `Same person: ${sefo.email}’s email changes to sefo.new@x.test everywhere, once they confirm it from sefo.new@x.test. Every Worker and Account they own moves to it, including ones you can’t see. If ${sefo.email} was never right, choose New Owner.`,
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(emailField()).toHaveValue("sefo.new@x.test");
    expect(await current(sefo.id)).toEqual(before);
    await expectNoToast();
  });

  it("Same person saves, keeping the email, and a toast says a link was sent for the User to confirm", async () => {
    const grace = seeded("Grace Nakato");

    await changeEmail(grace.id, "grace.new@x.test");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Same person",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Grace Nakato. A link was sent to grace.new@x.test: their email changes once they confirm it.",
    );
    expect(
      await screen.findByRole("link", { name: grace.email }),
    ).toBeInTheDocument();
    expect(requested()?.detail).toMatchObject({
      oldEmail: grace.email,
      newEmail: "grace.new@x.test",
    });
  });

  it("New Owner saves the new email", async () => {
    const youssef = seeded("Youssef Mansour");

    await changeEmail(youssef.id, "youssef.new@x.test");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "New Owner",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      /^Saved Youssef Mansour$/,
    );
    expect(
      await screen.findByRole("link", { name: "youssef.new@x.test" }),
    ).toBeInTheDocument();
    expect(requested()).toBeUndefined();
  });

  it("saves without asking when the email is unchanged but for case", async () => {
    const camille = seeded("Camille Lefèvre");

    await changeEmail(camille.id, camille.email.toUpperCase());

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Camille Lefèvre",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the edit form, where Email change isn't offered", () => {
  it("saves a changed email without asking, making a New Owner", async () => {
    const sita = seeded("Sita Gurung");

    await changeEmail(sita.id, "sita.new@x.test");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Sita Gurung",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "sita.new@x.test" }),
    ).toBeInTheDocument();
  });
});
