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

    expect(await toastSubmission(async () => saved, edit())).toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Recipher Ltd",
    );
  });

  it("says so when the redirect arrives thrown, as React Router throws a server action's", async () => {
    const saved = redirect("/entities/x");

    await expect(
      toastSubmission(async () => {
        throw saved;
      }, edit()),
    ).rejects.toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Recipher Ltd",
    );
  });

  it("names what each form did", async () => {
    await toastSubmission(
      async () => redirect("/entities/x"),
      submitted({ intent: "archive", legalName: "Recipher B.V." }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Recipher B.V.",
    );
  });

  it("names a Pay group by its name, as the Pay group forms submit it", async () => {
    await toastSubmission(
      async () => redirect("/entities/x"),
      submitted({ intent: "add", payGroupName: "Weekly hourly" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added Weekly hourly",
    );
  });

  it("names the Legal Entity when Add a legal entity submits its first Pay group's name too", async () => {
    await toastSubmission(
      async () => redirect("/entities/x"),
      submitted({
        intent: "add",
        legalName: "Recipher Ltd",
        payGroupName: "Monthly",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added Recipher Ltd",
    );
  });

  it("says nothing when the server refuses the form, which the page shows why", async () => {
    const refused = { errors: { legalName: "Required" }, values: {} };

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
    const result = await toastSubmission(async () => {
      throw new TypeError("Failed to fetch");
    }, edit());

    expect(result).toEqual(data({ unsaved: true }, { status: 500 }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Recipher Ltd: something went wrong. Try again.",
    );
  });
});
