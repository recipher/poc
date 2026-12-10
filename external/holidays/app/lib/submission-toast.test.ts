import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { data, redirect, UNSAFE_ErrorResponseImpl } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { Toasts } from "../components/toasts";
import { expectNoToast } from "../test/toasts";
import { toastSubmission } from "./submission-toast";

/** A form's submission, posted to its server action. */
function submitted(fields: Record<string, string>) {
  return new Request("https://holidays.example/countries/gb/2026/holidays/x", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

const edit = () => submitted({ name: "Christmas Day" });
const page = "/countries/gb/2026/holidays/x";

beforeEach(() => {
  render(createElement(Toasts));
});

describe("toastSubmission", () => {
  it("says it saved when the server action redirects, as the page it leaves may never see itself load", async () => {
    const saved = redirect(page);

    expect(await toastSubmission(async () => saved, edit())).toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Christmas Day",
    );
  });

  it("says so when the redirect arrives thrown, as React Router throws a server action's", async () => {
    const saved = redirect(page);

    await expect(
      toastSubmission(async () => {
        throw saved;
      }, edit()),
    ).rejects.toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Christmas Day",
    );
  });

  it("names what each form did", async () => {
    await toastSubmission(
      async () => redirect(page),
      submitted({ intent: "remove", name: "Plough Monday" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Removed Plough Monday",
    );
  });

  it("says an add added", async () => {
    await toastSubmission(
      async () => redirect(page),
      submitted({ intent: "add", name: "Boxing Day" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added Boxing Day",
    );
  });

  it("adds the server action's note, then goes where it says, when the redirect can't carry it", async () => {
    const result = await toastSubmission(
      async () => ({
        saved: {
          to: page,
          note: "HolidayAPI no longer lists it, so it's Dropped",
        },
      }),
      submitted({ intent: "restore", name: "Platinum Jubilee" }),
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).headers.get("Location")).toBe(page);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Platinum Jubilee: HolidayAPI no longer lists it, so it's Dropped",
    );
  });

  it("says nothing when the server refuses the form, which the page shows why", async () => {
    const refused = { errors: { name: "Required" }, values: {} };

    expect(await toastSubmission(async () => refused, edit())).toBe(refused);

    await expectNoToast();
  });

  it("lets a 404 go on to the page's error boundary, saying nothing", async () => {
    const notFound = new UNSAFE_ErrorResponseImpl(404, "", null);

    await expect(
      toastSubmission(async () => {
        throw notFound;
      }, edit()),
    ).rejects.toBe(notFound);

    await expectNoToast();
  });

  it("keeps the page, with an error toast, when the network fails", async () => {
    const result = await toastSubmission(
      async () => {
        throw new TypeError("Failed to fetch");
      },
      submitted({ intent: "add", name: "Boxing Day" }),
    );

    expect(result).toEqual(data({ unsaved: true }, { status: 500 }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't add Boxing Day: something went wrong. Try again.",
    );
  });
});
