import { fireEvent, render, screen } from "@testing-library/react";
import {
  createRoutesStub,
  Form,
  redirect,
  UNSAFE_ErrorResponseImpl,
  useActionData,
  useRouteError,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dismissToasts, Toaster } from "../components/sonner";
import {
  invalidIn,
  leaveUnsaved,
  toastOutcome,
  toastSubmission,
  useLeaveUnsaved,
} from ".";

afterEach(dismissToasts);

const messages = (form: FormData) => ({
  saved: `Saved ${form.get("name")}`,
  failed: `Couldn’t save ${form.get("name")}. Try again.`,
});

interface Refused {
  errors: { name: string };
}

function EditPage() {
  const actionData = useActionData<Refused | undefined>();
  useLeaveUnsaved();
  return (
    <Form method="post">
      <h1>Edit</h1>
      <input aria-label="Name" name="name" defaultValue="Ada Lovelace" />
      <p>{invalidIn(actionData)?.errors.name}</p>
      <button>Save</button>
    </Form>
  );
}

function ErrorPage() {
  const error = useRouteError() as { status: number };
  return <h1>Error {error.status}</h1>;
}

/**
 * Saves the edit form, whose server action answers as `serverAction` does.
 * `/record` is where a save goes, and `recordLoader` how it loads.
 */
async function save(
  serverAction: () => Promise<unknown>,
  {
    action = (request: Request) =>
      toastSubmission(serverAction, request, messages),
    recordLoader = () => null,
  }: {
    action?: (request: Request) => Promise<unknown>;
    recordLoader?: () => unknown;
  } = {},
) {
  const editLoader = vi.fn(() => null);
  const recordShown = vi.fn();
  function RecordPage() {
    recordShown();
    return <h1>Record</h1>;
  }
  const Stub = createRoutesStub([
    {
      path: "/edit",
      Component: EditPage,
      ErrorBoundary: ErrorPage,
      HydrateFallback: () => null,
      loader: editLoader,
      action: ({ request }) => action(request),
    },
    {
      path: "/record",
      Component: RecordPage,
      HydrateFallback: () => null,
      loader: recordLoader,
    },
    { path: "/list", Component: () => <h1>List</h1> },
  ]);
  render(
    <>
      <Stub initialEntries={["/edit"]} />
      <Toaster theme="light" />
    </>,
  );
  const button = await screen.findByRole("button", { name: "Save" });
  editLoader.mockClear();
  fireEvent.click(button);
  return { editLoader, recordShown };
}

/** The Toaster draws a toast a tick after it's asked to, so wait before asserting none appeared. */
async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}

describe("a save that works", () => {
  it("shows the App's message, and goes where the server sends it", async () => {
    await save(async () => redirect("/record"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Ada Lovelace",
    );
    expect(
      await screen.findByRole("heading", { name: "Record" }),
    ).toBeInTheDocument();
  });

  it("shows it when the redirect arrives thrown, as React Router throws a server action's", async () => {
    await save(async () => {
      throw redirect("/record");
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Ada Lovelace",
    );
    expect(
      await screen.findByRole("heading", { name: "Record" }),
    ).toBeInTheDocument();
  });

  it("shows it when a fast load skips the render of the page it was saved to", async () => {
    const { recordShown } = await save(async () => redirect("/record"), {
      recordLoader: () => redirect("/list"),
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Ada Lovelace",
    );
    expect(
      await screen.findByRole("heading", { name: "List" }),
    ).toBeInTheDocument();
    expect(recordShown).not.toHaveBeenCalled();
  });
});

describe("a save that fails", () => {
  it("keeps the page and what was typed, reloading nothing, when the network fails", async () => {
    const { editLoader } = await save(async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Ada Lovelace. Try again.",
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Ada Lovelace",
    );
    expect(editLoader).not.toHaveBeenCalled();
  });

  it("does the same when the server answers with a 5xx", async () => {
    await save(async () => {
      throw new UNSAFE_ErrorResponseImpl(503, "", null);
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Ada Lovelace. Try again.",
    );
    expect(screen.getByRole("heading", { name: "Edit" })).toBeInTheDocument();
  });

  it("lets a 404 go on to the page's error boundary, showing no toast", async () => {
    await save(async () => {
      throw new UNSAFE_ErrorResponseImpl(404, "", null);
    });

    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();
    await expectNoToast();
  });

  it("leaves a refusal to the page, which shows it beside the field", async () => {
    await save(async () => ({ errors: { name: "Enter a name" } }));

    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    await expectNoToast();
  });

  it("leaves the page, saying why, when the save can't be tried again", async () => {
    const { editLoader } = await save(async () => null, {
      action: async () => leaveUnsaved("It was Archived", "/record"),
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "It was Archived",
    );
    expect(
      await screen.findByRole("heading", { name: "Record" }),
    ).toBeInTheDocument();
    expect(editLoader).not.toHaveBeenCalled();
  });
});

describe("a save that posts something other than a form", () => {
  const said = { saved: "Transfer sent", failed: "Couldn’t send it." };
  const sending = (serverAction: () => Promise<unknown>) =>
    save(serverAction, {
      action: () =>
        toastOutcome(
          serverAction,
          said,
          (answer) => (answer as { failure?: string }).failure === undefined,
        ),
    });

  it("is said of a redirect, and of an answer the App says is a save", async () => {
    await sending(() => Promise.resolve(redirect("/record")));
    expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
    dismissToasts();

    await expect(
      toastOutcome(
        () => Promise.resolve({}),
        said,
        () => true,
      ),
    ).resolves.toEqual({});
    expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  });

  it("isn't said of an answer that only gives a place, with no redirect", async () => {
    const created = new Response(null, {
      status: 201,
      headers: { Location: "/record" },
    });
    await sending(() => Promise.reject(created));

    expect(await screen.findByText("Error 201")).toBeInTheDocument();
    expect(screen.queryByText("Transfer sent")).toBeNull();
  });
});
