import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  createRoutesStub,
  redirect,
  UNSAFE_ErrorResponseImpl,
  useFetcher,
  useRouteError,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dismissToasts, Toaster } from "../components/sonner";
import { type SubmissionMessages, submissionOf, toastSubmission } from ".";

afterEach(dismissToasts);

type Answer = { ok: true } | { refused: string };

function Page() {
  const fetcher = useFetcher();
  const { running, error } = submissionOf(fetcher);
  const answer = fetcher.data as Answer | undefined;
  return (
    <>
      <h1>Milestones</h1>
      <p>
        {running ? "running" : "idle"}
        {error && `, ${error}`}
      </p>
      {answer && "refused" in answer && <p>{answer.refused}</p>}
      <fetcher.Form method="post">
        <input type="hidden" name="name" value="Inputs due" />
        <button>Save</button>
      </fetcher.Form>
    </>
  );
}

function ErrorPage() {
  return <h1>Error {(useRouteError() as { status: number }).status}</h1>;
}

const moved = (form: FormData): SubmissionMessages => ({
  saved: `Saved ${form.get("name")}`,
  failed: `Couldn’t save ${form.get("name")}.`,
});

/** Saves from a fetcher, whose server action answers when the test says. */
async function save(
  messages: (form: FormData) => SubmissionMessages | undefined = moved,
) {
  let works!: (value: unknown) => void;
  let fails!: (error: unknown) => void;
  const answered = new Promise((resolve, reject) => {
    works = resolve;
    fails = reject;
  });
  const loader = vi.fn(() => null);
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: Page,
      ErrorBoundary: ErrorPage,
      HydrateFallback: () => null,
      loader,
      action: ({ request }) =>
        toastSubmission(
          () => answered as Promise<Answer>,
          request,
          messages,
          (answer) => "ok" in answer,
        ),
    },
    { path: "/next", Component: () => <h1>Next</h1> },
  ]);
  render(
    <>
      <Stub />
      <Toaster theme="light" />
    </>,
  );
  const button = await screen.findByRole("button", { name: "Save" });
  loader.mockClear();
  fireEvent.click(button);
  expect(await screen.findByText("running")).toBeInTheDocument();
  return { works, fails, loader };
}

/** The Toaster draws a toast a tick after it's asked to, so wait before asserting none appeared. */
async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}

describe("a save sent by a fetcher", () => {
  it("shows the App's message once the answer is one it says is saved, and reloads the page", async () => {
    const { works, loader } = await save();
    act(() => works({ ok: true }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Inputs due",
    );
    expect(await screen.findByText("idle")).toBeInTheDocument();
    expect(loader).toHaveBeenCalledOnce();
  });

  it("shows it for a redirect too", async () => {
    const { works } = await save();
    act(() => works(redirect("/next")));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Inputs due",
    );
    expect(await screen.findByText("Next")).toBeInTheDocument();
  });

  it("leaves a refusal to the page", async () => {
    const { works } = await save();
    act(() => works({ refused: "Give a reason" }));

    expect(await screen.findByText("Give a reason")).toBeInTheDocument();
    await expectNoToast();
  });

  it("keeps the page, reloading nothing, when it fails", async () => {
    const { fails, loader } = await save();
    act(() => fails(new TypeError("Failed to fetch")));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Inputs due.",
    );
    expect(await screen.findByText("idle")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Milestones" }),
    ).toBeInTheDocument();
    expect(loader).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, "Couldn’t save Inputs due."],
    [403, "You can’t save it."],
  ])(
    "has why it failed for the dialog that asked (%s)",
    async (status, said) => {
      const { fails } = await save((form) => ({
        ...moved(form),
        refused: "You can’t save it.",
        failedIn: "dialog",
      }));
      act(() =>
        fails(
          status
            ? new UNSAFE_ErrorResponseImpl(status, "", null)
            : new TypeError("Failed to fetch"),
        ),
      );

      expect(await screen.findByText(`idle, ${said}`)).toBeInTheDocument();
      await expectNoToast();
    },
  );
});

describe("a submission that saves nothing, such as a preview", () => {
  it("says nothing when it's answered", async () => {
    const { works } = await save(() => undefined);
    act(() => works({ ok: true }));

    expect(await screen.findByText("idle")).toBeInTheDocument();
    await expectNoToast();
  });

  it("fails as it would without the toast", async () => {
    const { fails } = await save(() => undefined);
    act(() => fails(new UNSAFE_ErrorResponseImpl(503, "", null)));

    expect(await screen.findByText("Error 503")).toBeInTheDocument();
    await expectNoToast();
  });
});
