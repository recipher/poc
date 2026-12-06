import { memoryPublisher } from "@poc/events/server";
import { dismissToasts } from "@poc/ui/components/sonner";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { TestRoot } from "../test/test-root";
import { expectNoToast } from "../test/toasts";
import Worker, {
  action as workerAction,
  loader as workerLoader,
} from "./worker";
import WorkerEdit, {
  action as editAction,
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
  roles: [],
};
const data = createWorkerData(db, user, memoryPublisher());

const seeded = (name: string) =>
  workers.find((worker) => worker.name === name)!;

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(workerDataContext, data);
  return context;
}

function renderAt(url: string) {
  const Stub = createRoutesStub(
    [
      {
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
                loader: workerLoader,
                action: workerAction,
              },
              {
                path: "/workers/:id/edit",
                Component: WorkerEdit,
                loader: editLoader,
                action: editAction,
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

const pane = () => screen.getByRole("region", { name: "Selected worker" });
const list = () => screen.getByRole("region", { name: "Workers" });
const listed = () =>
  within(list())
    .queryAllByRole("listitem")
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
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Tendai Moyo",
    );
  });
});

describe("showing archived Workers", () => {
  it("lists only Archived Workers behind Show archived, and searches them", async () => {
    await data.archiveWorker(seeded("Mariana Quispe").id);
    await data.archiveWorker(seeded("Aminata Diop").id);
    renderAt("/");
    await screen.findByRole("heading", { name: "Workers" });

    const show = within(list()).getByRole("link", { name: "Show archived" });
    expect(show).toHaveAttribute("href", "/?archived");
    fireEvent.click(show);

    await within(list()).findByRole("link", { name: "Hide archived" });
    expect(listed().join()).not.toContain("Sanne Visser");
    expect(listed().join()).toContain("Mariana Quispe");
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
    expect(
      within(list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/?q=diop");
  });

  it("says when no Archived Worker matches", async () => {
    renderAt("/?q=zzz&archived");

    expect(
      (await screen.findByText("zzz", { selector: "strong" })).closest("p"),
    ).toHaveTextContent(/^No archived workers match zzz\.$/);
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
      expect(listed().join()).toContain("Valentina Rodríguez"),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent(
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
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Kenji Watanabe",
    );
    dismissToasts();
    await waitFor(() =>
      expect(screen.queryByRole("status")).not.toBeInTheDocument(),
    );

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

  it("redirects a save to its detail page without editing", async () => {
    await data.archiveWorker(inigo.id);

    const { id, accountId, ...fields } = inigo;
    const form = new URLSearchParams({
      ...fields,
      accountId: accountId ?? "",
      name: "Íñigo Renamed",
    });

    const response = await editAction({
      request: new Request(`http://localhost/workers/${id}/edit?q=i`, {
        method: "POST",
        body: form,
      }),
      params: { id },
      context: requestContext(),
    } as unknown as Parameters<typeof editAction>[0]);

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe(
      `/workers/${id}?q=i`,
    );
    expect(await data.findWorker(id)).toMatchObject({
      name: "Íñigo Fernández",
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
