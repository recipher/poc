import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { data, redirect, UNSAFE_ErrorResponseImpl } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { Toasts } from "../components/toasts";
import { expectNoToast } from "../test/toasts";
import { toastSubmission } from "./submission-toast";

/** A form's submission, posted to its server action. */
function submitted(fields: Record<string, string>) {
  return new Request("https://entities.example/entities/x", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

const edit = () => submitted({ legalName: "Recipher Ltd" });

beforeEach(() => {
  render(createElement(Toasts));
});

describe("toastSubmission", () => {
  it("says it saved when the server action redirects, as the page it leaves may never see itself load", async () => {
    const saved = redirect("/entities/x");

    expect(await toastSubmission(async () => saved, edit(), "legalName")).toBe(
      saved,
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Recipher Ltd",
    );
  });

  it("says so when the redirect arrives thrown, as React Router throws a server action's", async () => {
    const saved = redirect("/entities/x");

    await expect(
      toastSubmission(
        async () => {
          throw saved;
        },
        edit(),
        "legalName",
      ),
    ).rejects.toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Recipher Ltd",
    );
  });

  it("names what each form did", async () => {
    await toastSubmission(
      async () => redirect("/entities/x"),
      submitted({ intent: "archive", legalName: "Recipher B.V." }),
      "legalName",
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Recipher B.V.",
    );
  });

  it("names the record by the field its form says, whatever else it submits", async () => {
    await toastSubmission(
      async () => redirect("/entities/x"),
      submitted({
        intent: "add",
        legalName: "Recipher Ltd",
        payGroupName: "Weekly hourly",
      }),
      "payGroupName",
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added Weekly hourly",
    );
  });

  it("names the record as its form's fields say, for a form that submits only a code", async () => {
    await toastSubmission(
      async () => redirect("/settings"),
      submitted({ intent: "add", country: "GB" }),
      (form) => (form.get("country") === "GB" ? "United Kingdom" : "?"),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added United Kingdom",
    );
  });

  it("names the day a Working week's toggle set", async () => {
    await toastSubmission(
      async () => redirect("/settings"),
      submitted({ intent: "set-day", day: "6", working: "true", name: "UK" }),
      "name",
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saturday is now a Working day in UK",
    );
  });

  it("names the version a revert went back to", async () => {
    await toastSubmission(
      async () => redirect("/milestones/x"),
      submitted({ intent: "revert", milestoneSetName: "Busy", version: "2" }),
      "milestoneSetName",
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Reverted Busy to version 2",
    );
  });

  it("says nothing when the server refuses the form, which the page shows why", async () => {
    const refused = { errors: { legalName: "Required" }, values: {} };

    expect(
      await toastSubmission(async () => refused, edit(), "legalName"),
    ).toBe(refused);

    await expectNoToast();
  });

  it("lets a 404 go on to the page's error boundary, saying nothing", async () => {
    const notFound = new UNSAFE_ErrorResponseImpl(404, "", null);

    await expect(
      toastSubmission(
        async () => {
          throw notFound;
        },
        edit(),
        "legalName",
      ),
    ).rejects.toBe(notFound);

    await expectNoToast();
  });

  it("keeps the page, with an error toast, when the network fails", async () => {
    const result = await toastSubmission(
      async () => {
        throw new TypeError("Failed to fetch");
      },
      edit(),
      "legalName",
    );

    expect(result).toEqual(data({ unsaved: true }, { status: 500 }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Recipher Ltd: something went wrong. Try again.",
    );
  });
});
