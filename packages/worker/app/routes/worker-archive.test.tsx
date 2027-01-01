import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import { dismissToasts } from "@poc/ui/components/sonner";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { toggleFilter } from "@poc/ui/testing";
import { testDb } from "@poc/db/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { TestRoot } from "../test/test-root";
import { expectNoToast, findToast, queryToast } from "../test/toasts";
import {
  networkFailure,
  notPermitted,
  overTheNetwork,
  serverError,
  withServer,
} from "../test/server-action";
import Worker, {
  action as workerAction,
  clientAction as workerClientAction,
  loader as workerLoader,
} from "./worker";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import WorkerEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "./worker-edit";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// Archiving writes, so it gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

const seeded = (name: string) =>
  workers.find((worker) => worker.name === name)!;

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(workerDataContext, data);
  return withFga(context);
}

/**
 * Renders the App at `url`. `server`, if given, answers the detail page's
 * server action in place of the real one.
 */
function renderAt(url: string, server?: () => never) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
        children: [
          {
            Component: Workers,
            loader: workersLoader,
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "/workers/:id",
                Component: Worker,
                // Slow, so an edit's form sees its redirect load here.
                loader: overTheNetwork(workerLoader),
                action: withServer(workerClientAction, server ?? workerAction),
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
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () => screen.getByRole("region", { name: "Selected Worker" });
const list = () => screen.getByRole("region", { name: "Workers" });
const listed = () =>
  within(list())
    .queryAllByRole("listitem")
    // A filter's chip has no link.
    .filter((item) => within(item).queryByRole("link"))
    .map((item) => item.textContent);

describe("archiving a Worker", () => {
  it("asks to confirm, then shows it Archived, read-only and gone from the list, with a toast", async () => {
    const tendai = seeded("Tendai Moyo");
    renderAt(`/workers/${tendai.id}?q=tendai`);
    await screen.findByRole("heading", { name: "Tendai Moyo" });
    expect(listed().join()).toContain("Tendai Moyo");

    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Tendai Moyo?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "They leave the list of Workers, but their link still works. To restore them, turn on Show Archived under Filter.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();

    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );

    // While the dialog is open, the rest of the page is hidden from queries.
    await waitFor(() =>
      expect(within(pane()).getByText("Archived")).toBeInTheDocument(),
    );
    expect(
      within(pane()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(
      within(pane()).queryByRole("link", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      within(pane()).queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(listed().join()).not.toContain("Tendai Moyo"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await findToast("status")).toHaveTextContent("Archived Tendai Moyo");
  });
});

describe("an Archive or restore that fails unexpectedly", () => {
  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])(
    "says so in the Archive dialog when %s, which stays open to try again",
    async (_, server) => {
      renderAt(`/workers/${seeded("Sanne Visser").id}`, server);
      await screen.findByRole("heading", { name: "Sanne Visser" });

      fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Couldn’t archive Sanne Visser: something went wrong. Try again.",
      );
      expect(
        within(dialog).getByRole("button", { name: "Archive" }),
      ).toBeEnabled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      await expectNoToast();
      expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();
      expect(
        within(pane()).getByRole("button", { name: "Archive" }),
      ).toBeInTheDocument();
    },
  );

  it("says in the dialog when the User may no longer archive", async () => {
    renderAt(`/workers/${seeded("Sanne Visser").id}`, notPermitted);
    await screen.findByRole("heading", { name: "Sanne Visser" });
    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "You no longer have permission to archive Sanne Visser.",
    );
  });

  it("keeps a restore's page as it was when the server errs, with an error toast", async () => {
    const sefo = seeded("Sefo Tuilagi");
    await data.archiveWorker(sefo.id);
    renderAt(`/workers/${sefo.id}`, serverError);
    await screen.findByRole("heading", { name: "Sefo Tuilagi" });

    fireEvent.click(within(pane()).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Sefo Tuilagi: something went wrong. Try again.",
    );
    expect(queryToast("status")).not.toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
  });
});

describe("showing archived Workers", () => {
  it("lists only Archived Workers behind Show Archived, and searches them", async () => {
    await data.archiveWorker(seeded("Mariana Quispe").id);
    await data.archiveWorker(seeded("Aminata Diop").id);
    renderAt("/");
    await screen.findByRole("heading", { level: 1, name: "Worker" });

    await toggleFilter("Show Archived");

    await waitFor(() => expect(listed().join()).toContain("Mariana Quispe"));
    expect(listed().join()).not.toContain("Aigerim Seitkali");
    expect(listed().join()).toContain("Aminata Diop");
    expect(
      within(list()).getByRole("link", { name: /Mariana Quispe/ }),
    ).toHaveAttribute(
      "href",
      `/workers/${seeded("Mariana Quispe").id}?archived`,
    );

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "diop" },
    });
    fireEvent.submit(screen.getByRole("search"));

    await waitFor(() => expect(listed()).toHaveLength(1));
    expect(listed()[0]).toContain("Aminata Diop");
    fireEvent.click(
      within(list()).getByRole("button", { name: "Remove filter: Archived" }),
    );

    expect(await screen.findByText("No Workers match")).toBeInTheDocument();
    expect(screen.getByText("You searched for “diop”.")).toBeInTheDocument();
  });

  it("says when no Archived Worker matches", async () => {
    renderAt("/?q=zzz&archived");

    expect(await screen.findByText("No Workers match")).toBeInTheDocument();
    expect(
      screen.getByText("You searched for “zzz”, with these filters: Archived."),
    ).toBeInTheDocument();
  });

  it("says when there are none, and goes back to the rest", async () => {
    await db.updateTable("workers").set({ archived: false }).execute();
    renderAt("/?archived");

    expect(await screen.findByText("No Archived Workers")).toBeInTheDocument();
    // Beside the chip, and in the message.
    const clear = screen.getAllByRole("button", { name: "Clear filters" });
    expect(clear).toHaveLength(2);
    fireEvent.click(clear[1]!);

    expect(await screen.findByText("Aigerim Seitkali")).toBeInTheDocument();
    expect(
      within(list()).getByRole("button", { name: "Filter" }),
    ).toBeInTheDocument();
  });
});

describe("restoring a Worker", () => {
  it("restores it without asking, back into the list and editable, with a toast", async () => {
    const valentina = seeded("Valentina Rodríguez");
    await data.archiveWorker(valentina.id);
    renderAt(`/workers/${valentina.id}?q=valentina`);
    await screen.findByRole("heading", { name: "Valentina Rodríguez" });
    expect(listed().join()).not.toContain("Valentina Rodríguez");

    fireEvent.click(within(pane()).getByRole("button", { name: "Restore" }));

    await waitFor(() =>
      expect(
        within(pane()).getByRole("button", { name: "Restore" }),
      ).toBeDisabled(),
    );
    await waitFor(() =>
      expect(listed().join()).toContain("Valentina Rodríguez"),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(await findToast("status")).toHaveTextContent(
      "Restored Valentina Rodríguez",
    );
  });
});

describe("a Worker's detail page", () => {
  it("shows no toast when its address is opened or reloaded", async () => {
    renderAt(`/workers/${seeded("Sanne Visser").id}`);

    await screen.findByRole("heading", { name: "Sanne Visser" });
    await expectNoToast();
  });

  it("shows no toast when a Nudge refreshes it, even after a save", async () => {
    const kenji = seeded("Kenji Watanabe");
    renderAt(`/workers/${kenji.id}`);
    await screen.findByRole("heading", { name: "Kenji Watanabe" });
    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );
    expect(await findToast("status")).toHaveTextContent(
      "Archived Kenji Watanabe",
    );
    dismissToasts();
    await waitFor(() => expect(queryToast("status")).not.toBeInTheDocument());

    // Someone else restores it, and the page hears of it.
    await data.restoreWorker(kenji.id);
    fireEvent.click(screen.getByRole("button", { name: "Nudge" }));

    await waitFor(() =>
      expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument(),
    );
    await expectNoToast();
  });
});

describe("an Archived Worker's edit URL", () => {
  const inigo = seeded("Íñigo Fernández");

  it("redirects to its detail page, keeping the search", async () => {
    await data.archiveWorker(inigo.id);
    renderAt(`/workers/${inigo.id}/edit?q=i`);

    expect(
      await screen.findByRole("heading", { name: "Íñigo Fernández" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Edit Íñigo Fernández" }),
    ).not.toBeInTheDocument();
  });
});

describe("an edit to a Worker Archived since its form opened", () => {
  it("shows its detail page instead, without editing, with an error toast", async () => {
    const andres = seeded("Andrés Paredes");
    renderAt(`/workers/${andres.id}/edit?q=a`);
    await screen.findByRole("heading", { name: "Edit Andrés Paredes" });

    // Someone else Archives it while the User types.
    await data.archiveWorker(andres.id);
    fireEvent.change(within(pane()).getByLabelText("Name"), {
      target: { value: "Andrés Renamed" },
    });
    fireEvent.click(within(pane()).getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("heading", { name: "Andrés Paredes" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Back to Workers" }),
    ).toHaveAttribute("href", "/?q=a");
    // Long enough for a wrong "Saved" toast to have replaced it.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t save Andrés Paredes: it was Archived by someone else",
    );
    expect(queryToast("status")).not.toBeInTheDocument();
    expect(await data.findWorker(andres.id)).toMatchObject({
      name: "Andrés Paredes",
    });
  });
});

describe("a Worker's action", () => {
  const act = (id: string, intent: string) =>
    workerAction({
      request: new Request(`http://localhost/workers/${id}`, {
        method: "POST",
        body: new URLSearchParams({ intent }),
      }),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof workerAction>[0]);

  it("refuses an unknown intent", async () => {
    await expect(
      act(seeded("Sanne Visser").id, "delete"),
    ).rejects.toMatchObject({ init: { status: 400 } });
  });

  it("finds nothing to Archive for an unknown id", async () => {
    await expect(
      act("01KH00000000000000000000AA", "archive"),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});
