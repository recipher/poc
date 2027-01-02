import { Toasts } from "@poc/chrome/components/toasts";
import { expectNoToast, findToast } from "@poc/ui/testing";
import { render, screen } from "@testing-library/react";
import {
  createRoutesStub,
  redirect,
  UNSAFE_ErrorResponseImpl,
} from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import {
  askedToast,
  closedToasts,
  editedToast,
  erasedToasts,
  givenToast,
  mistakeToasts,
  recalledToast,
  sentToast,
} from "./files-toasts";
import { toastSave } from "./toast-save";

const fails = (status: number) => () =>
  Promise.reject(new UNSAFE_ErrorResponseImpl(status, "", null));

beforeEach(() => {
  const Stub = createRoutesStub([{ path: "/", Component: Toasts }]);
  render(<Stub />);
});

describe("saving", () => {
  it("is said once it has answered with no failure", async () => {
    await toastSave(
      () => Promise.resolve({ failure: undefined }),
      recalledToast,
    );

    expect(await findToast("status")).toHaveTextContent("Transfer recalled");
  });

  it("is said of a redirect, which React Router throws", async () => {
    const to = redirect("/transfers/1");

    await expect(
      toastSave(() => Promise.reject(to as never), sentToast),
    ).rejects.toBe(to);
    expect(await findToast("status")).toHaveTextContent("Transfer sent");
  });

  it("says nothing of a refusal, which the page shows", async () => {
    const answer = { failure: "finished" };

    expect(await toastSave(() => Promise.resolve(answer), recalledToast)).toBe(
      answer,
    );
    await expectNoToast();
  });

  it("says so when a page's form fails, and leaves a dialog to say it", async () => {
    await toastSave(fails(503), recalledToast);
    await expectNoToast();

    await toastSave(fails(503), sentToast);
    expect(await findToast("alert")).toHaveTextContent(
      "Couldn’t send the Transfer: something went wrong. Try again.",
    );
    expect(screen.queryByText(/Transfer sent/)).toBeNull();
  });
});

it("never names what was sent, as a toast shows on a shared screen", () => {
  const said = [
    sentToast,
    askedToast,
    editedToast,
    recalledToast,
    givenToast,
    ...Object.values(closedToasts),
    ...Object.values(erasedToasts),
    ...Object.values(mistakeToasts),
  ].map(({ saved }) => saved);

  // Each is fixed words, with nothing from the record.
  expect(said).toEqual([
    "Transfer sent",
    "File request sent",
    "File request saved",
    "Transfer recalled",
    "Operations team saved",
    "File request completed",
    "File request cancelled",
    "Transfer erased",
    "File request’s title erased",
    "Transfer reported",
    "Answer sent",
    "Transfer marked as a Misdelivery",
    "Copies confirmed deleted",
    "Administrators told",
    "Copies marked settled",
  ]);
});
