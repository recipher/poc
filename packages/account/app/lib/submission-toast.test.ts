import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { data, redirect, UNSAFE_ErrorResponseImpl } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { Toasts } from "../components/toasts";
import { expectNoToast } from "../test/toasts";
import { toastSubmission } from "./submission-toast";

/** A form's submission, posted to its server action. */
function submitted(fields: Record<string, string>) {
  return new Request("https://account.example/accounts/x", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

const edit = () => submitted({ name: "Acme Construction" });

beforeEach(() => {
  render(createElement(Toasts));
});

describe("toastSubmission", () => {
  it("says it saved when the server action redirects, as the page it leaves may never see itself load", async () => {
    const saved = redirect("/accounts/x");

    expect(await toastSubmission(async () => saved, edit())).toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Acme Construction",
    );
  });

  it("says so when the redirect arrives thrown, as React Router throws a server action's", async () => {
    const saved = redirect("/accounts/x");

    await expect(
      toastSubmission(async () => {
        throw saved;
      }, edit()),
    ).rejects.toBe(saved);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Acme Construction",
    );
  });

  it("names what each form did", async () => {
    await toastSubmission(
      async () => redirect("/accounts/x"),
      submitted({ intent: "archive", name: "Acme Holdings" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Acme Holdings",
    );
  });

  it("says a link was sent when the save changed the owner's email for the same person", async () => {
    await toastSubmission(
      async () => redirect("/accounts/x"),
      submitted({
        name: "Acme Construction",
        ownerEmail: " sam@acme.example ",
        ownerChange: "samePerson",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Acme Construction. A link was sent to sam@acme.example: their email changes once they confirm it.",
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
    const result = await toastSubmission(async () => {
      throw new TypeError("Failed to fetch");
    }, edit());

    expect(result).toEqual(data({ unsaved: true }, { status: 500 }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save Acme Construction: something went wrong. Try again.",
    );
  });
});
