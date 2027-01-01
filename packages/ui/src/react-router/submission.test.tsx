import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  createRoutesStub,
  Form,
  redirect,
  UNSAFE_ErrorResponseImpl,
  useRouteError,
} from "react-router";
import { afterEach, expect, it } from "vitest";

import { dismissToasts, Toaster } from "../components/sonner";
import { toastSubmission, useSubmission } from ".";

afterEach(dismissToasts);

function Row({ id }: { id: string }) {
  const { running, error } = useSubmission({ intent: "remove", id });
  return (
    <li>
      {`${id}: ${running ? "running" : "idle"}${error ? `, ${error}` : ""}`}
    </li>
  );
}

function Page() {
  return (
    <>
      <ul>
        <Row id="ana" />
        <Row id="ben" />
      </ul>
      <Form method="post">
        <input type="hidden" name="id" value="ana" />
        <button name="intent" value="remove">
          Remove
        </button>
      </Form>
    </>
  );
}

function ErrorPage() {
  return <h1>Error {(useRouteError() as { status: number }).status}</h1>;
}

/** Removes Ana, whose server action answers when the test says. */
async function remove(failedIn: "toast" | "dialog", refused?: string) {
  let settle!: {
    works: (value: unknown) => void;
    fails: (status?: number) => void;
  };
  const answered = new Promise((resolve, reject) => {
    settle = {
      works: resolve,
      fails: (status) =>
        reject(
          status
            ? new UNSAFE_ErrorResponseImpl(status, "", null)
            : new TypeError("Failed"),
        ),
    };
  });
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: Page,
      ErrorBoundary: ErrorPage,
      action: ({ request }) =>
        toastSubmission(
          () => answered,
          request,
          () => ({
            saved: "Removed Ana",
            failed: "Couldn’t remove Ana.",
            refused,
            failedIn,
          }),
        ),
    },
  ]);
  render(
    <>
      <Stub />
      <Toaster theme="light" />
    </>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
  return settle;
}

it("runs only for the submission with the same fields, until the page has loaded", async () => {
  const { works } = await remove("dialog");
  expect(await screen.findByText("ana: running")).toBeInTheDocument();
  expect(screen.getByText("ben: idle")).toBeInTheDocument();

  act(() => works(redirect("/")));

  expect(await screen.findByText("ana: idle")).toBeInTheDocument();
  expect(await screen.findByText("Removed Ana")).toBeInTheDocument();
});

it("has why it failed, for a dialog to show in place of a toast", async () => {
  const { fails } = await remove("dialog");
  act(() => fails());

  expect(
    await screen.findByText("ana: idle, Couldn’t remove Ana."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("has no error where a toast says it", async () => {
  const { fails } = await remove("toast");
  act(() => fails());

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn’t remove Ana.",
  );
  expect(await screen.findByText("ana: idle")).toBeInTheDocument();
});

it.each([
  ["what the App says of it", "You can’t remove Ana."],
  ["the failure, where the App says nothing of it", undefined],
])("leaves a refusal to the dialog too, as %s", async (_, refused) => {
  const { fails } = await remove("dialog", refused);
  act(() => fails(403));

  expect(
    await screen.findByText(`ana: idle, ${refused ?? "Couldn’t remove Ana."}`),
  ).toBeInTheDocument();
});

it("lets a 404 go on to the error boundary from a dialog, as the record has gone", async () => {
  const { fails } = await remove("dialog");
  act(() => fails(404));

  expect(await screen.findByText("Error 404")).toBeInTheDocument();
});
