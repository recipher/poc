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
import { testDb } from "@poc/db/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import {
  networkFailure,
  overTheNetwork,
  serverError,
  withServer,
} from "../test/server-action";
import { TestRoot } from "../test/test-root";
import { expectNoToast, findToast, queryToast } from "../test/toasts";
import Account, {
  action as accountAction,
  clientAction as accountClientAction,
  loader as accountLoader,
} from "./account";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "./account-edit";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// Archiving writes, so it gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, user, memoryPublisher(), fakeWriter());

const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;

/** A request's context, as the root middleware leaves it, for an Administrator. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(accountDataContext, data);
  return withFga(context);
}

/**
 * Renders the App at `url`. `server`, if given, answers the Account's page's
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
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/:id",
                Component: Account,
                // Slow, so an edit's form sees its redirect load here.
                loader: overTheNetwork(accountLoader),
                action: withServer(
                  accountClientAction,
                  server ?? accountAction,
                ),
                children: [
                  {
                    index: true,
                    Component: AccountWorkers,
                    loader: workersLoader,
                  },
                  {
                    path: "notes",
                    Component: AccountNotes,
                    loader: notesLoader,
                  },
                ],
              },
              {
                path: "/accounts/:id/edit",
                Component: AccountEdit,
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

const pane = () => screen.getByRole("region", { name: "Selected Account" });
const list = () => screen.getByRole("region", { name: "Accounts" });
const listed = () =>
  within(list())
    .queryAllByRole("listitem")
    // A filter's chip has no link.
    .filter((item) => within(item).queryByRole("link"))
    .map((item) => item.textContent);

describe("archiving an Account", () => {
  it("asks to confirm, then shows it Archived, read-only and gone from the list, with a toast", async () => {
    const cobalt = seeded("Cobalt Facilities");
    renderAt(`/accounts/${cobalt.id}`);
    await screen.findByRole("heading", { name: "Cobalt Facilities" });
    expect(listed().join()).toContain("Cobalt Facilities");

    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Cobalt Facilities?",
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
    await waitFor(() =>
      expect(listed().join()).not.toContain("Cobalt Facilities"),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await findToast("status")).toHaveTextContent(
      "Archived Cobalt Facilities",
    );
  });

  it("shows a toast when Archived from the Notes tab, then the Workers tab", async () => {
    const harbour = seeded("Harbour Property Group");
    renderAt(`/accounts/${harbour.id}/notes`);
    await screen.findByRole("heading", { name: "Harbour Property Group" });

    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Archived Harbour Property Group",
    );
    expect(await within(pane()).findByText("Archived")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Workers" }),
    ).toHaveAttribute("aria-current", "page");
  });
});

describe("an Archive or restore that fails unexpectedly", () => {
  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])(
    "keeps an Archive's dialog open when %s, saying so inside",
    async (_, server) => {
      renderAt(`/accounts/${seeded("Acme Construction").id}`, server);
      await screen.findByRole("heading", { name: "Acme Construction" });

      fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
      fireEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", {
          name: "Archive",
        }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t archive Acme Construction: something went wrong. Try again.",
      );
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByRole("alert")).toBeInTheDocument();
      expect(dialog.getByRole("button", { name: "Archive" })).toBeEnabled();
      fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();
    },
  );

  it("keeps a restore's page as it was when the server errs, with an error toast", async () => {
    const brightside = seeded("Brightside Homes");
    await data.archiveAccount(brightside.id);
    renderAt(`/accounts/${brightside.id}`, serverError);
    await screen.findByRole("heading", { name: "Brightside Homes" });

    fireEvent.click(within(pane()).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Brightside Homes: something went wrong. Try again.",
    );
    expect(queryToast("status")).not.toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
  });
});

describe("showing archived Accounts", () => {
  it("lists only Archived Accounts behind Show Archived, and searches them", async () => {
    await data.archiveAccount(seeded("Dunmore Estates").id);
    await data.archiveAccount(seeded("Evergreen Maintenance").id);
    renderAt("/");
    await screen.findByRole("region", { name: "Accounts" });

    fireEvent.click(within(list()).getByRole("button", { name: "Filter" }));
    fireEvent.click(
      await screen.findByRole("switch", { name: "Show Archived" }),
    );

    await waitFor(() =>
      expect(listed().join()).not.toContain("Acme Construction"),
    );
    expect(listed().join()).toContain("Dunmore Estates");
    expect(listed().join()).toContain("Evergreen Maintenance");
    expect(
      within(list()).getByRole("link", { name: /Dunmore Estates/ }),
    ).toHaveAttribute(
      "href",
      `/accounts/${seeded("Dunmore Estates").id}?archived`,
    );

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "estates" },
    });
    fireEvent.submit(screen.getByRole("search"));

    await waitFor(() => expect(listed()).toHaveLength(1));
    expect(listed()[0]).toContain("Dunmore Estates");

    fireEvent.click(
      within(list()).getByRole("button", { name: "Remove filter: Archived" }),
    );

    await waitFor(() => expect(listed()).toEqual([]));
  });

  it("says when no Archived Account matches", async () => {
    renderAt("/?q=zzz&archived");

    expect(await screen.findByText("No Accounts match")).toBeInTheDocument();
    expect(
      screen.getByText("You searched for “zzz”, with these filters: Archived."),
    ).toBeInTheDocument();
  });
});

describe("restoring an Account", () => {
  it("restores it without asking, back into the list and editable, with a toast", async () => {
    const fairway = seeded("Fairway Lettings");
    await data.archiveAccount(fairway.id);
    renderAt(`/accounts/${fairway.id}`);
    await screen.findByRole("heading", { name: "Fairway Lettings" });
    expect(listed().join()).not.toContain("Fairway Lettings");

    fireEvent.click(within(pane()).getByRole("button", { name: "Restore" }));

    await waitFor(() => expect(listed().join()).toContain("Fairway Lettings"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(await findToast("status")).toHaveTextContent(
      "Restored Fairway Lettings",
    );
  });
});

describe("an Account's page", () => {
  it("shows no toast when its address is opened or reloaded", async () => {
    renderAt(`/accounts/${seeded("Acme Construction").id}`);

    await screen.findByRole("heading", { name: "Acme Construction" });
    await expectNoToast();
  });

  it("shows no toast when a Nudge refreshes it, even after a save", async () => {
    const acme = seeded("Acme Construction");
    renderAt(`/accounts/${acme.id}`);
    await screen.findByRole("heading", { name: "Acme Construction" });
    fireEvent.click(within(pane()).getByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );
    expect(await findToast("status")).toHaveTextContent(
      "Archived Acme Construction",
    );
    dismissToasts();
    await waitFor(() => expect(queryToast("status")).not.toBeInTheDocument());

    // Someone else restores it, and the page hears of it.
    await data.restoreAccount(acme.id);
    fireEvent.click(screen.getByRole("button", { name: "Nudge" }));

    await waitFor(() =>
      expect(within(pane()).queryByText("Archived")).not.toBeInTheDocument(),
    );
    await expectNoToast();
  });
});

describe("an Archived Account's edit URL", () => {
  const granite = seeded("Granite & Co");

  it("redirects to its detail page, keeping the search", async () => {
    await data.archiveAccount(granite.id);
    renderAt(`/accounts/${granite.id}/edit?q=g`);

    expect(
      await screen.findByRole("heading", { name: "Granite & Co" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Edit Granite & Co" }),
    ).not.toBeInTheDocument();
  });
});

describe("an edit to an Account Archived since its form opened", () => {
  it("shows its detail page instead, without editing, with an error toast", async () => {
    const granite = seeded("Granite & Co");
    await data.restoreAccount(granite.id);
    renderAt(`/accounts/${granite.id}/edit?q=g`);
    await screen.findByRole("heading", { name: "Edit Granite & Co" });

    // Someone else Archives it while the User types.
    await data.archiveAccount(granite.id);
    fireEvent.change(within(pane()).getByLabelText("Name"), {
      target: { value: "Granite Renamed" },
    });
    fireEvent.click(within(pane()).getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("heading", { name: "Granite & Co" }),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("link", { name: "Back to Accounts" }),
    ).toHaveAttribute("href", "/?q=g");
    // Long enough for a wrong "Saved" toast to have replaced it.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t save Granite & Co: it was Archived by someone else",
    );
    expect(queryToast("status")).not.toBeInTheDocument();
    expect(await data.findAccount(granite.id)).toMatchObject({
      name: "Granite & Co",
    });
  });
});
