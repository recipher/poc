import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usersQuery } from "../../../lib/queries";
import { pageSize } from "../../../lib/users";
import { fakeApi } from "../../../../testing/api";
import { navigateTo, router } from "../../../../testing/next";
import { renderPage, testQueryClient } from "../../../../testing/render";
import InviteUser from "./page";

vi.mock("next/navigation", () => import("../../../../testing/next"));
vi.mock("next/link", () => import("../../../../testing/next"));

const link = "https://tenant.test/reset?ticket=1";

function renderAt(url: string) {
  navigateTo(url);
  const queryClient = testQueryClient();
  renderPage(<InviteUser />, { queryClient });
  return queryClient;
}

function invite(email: string, name: string) {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: /^Invite/ }));
}

const field = (label: string) => screen.getByLabelText(label);
/** Moves focus out of the field labelled `label`, as tabbing away does. */
const leave = (label: string) => fireEvent.focusOut(field(label));

/** The toast showing, with `role`, in the Toaster's corner. */
async function toast(role: "status" | "alert") {
  const toaster = await screen.findByRole("region", { name: /Notifications/ });
  return within(toaster).findByRole(role);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Invite page", () => {
  it("asks for an email and a name, both required", () => {
    fakeApi([]);
    renderAt("/users/new");

    expect(
      screen.getByRole("heading", { name: "Invite a User" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Access creates their account, and gives you a link to send them, where they set their password.",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Email")).toBeRequired();
    expect(screen.getByLabelText("Name")).toBeRequired();
  });

  it("asks the browser not to fill in the User's own details", () => {
    fakeApi([]);
    renderAt("/users/new");

    // Browsers ignore "off" on fields that look like personal info, but
    // respect a token they don't know.
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "autocomplete",
      "off-invite-email",
    );
    expect(screen.getByLabelText("Name")).toHaveAttribute(
      "autocomplete",
      "off-invite-name",
    );
  });

  it("goes back to the list on Cancel, keeping the search", () => {
    fakeApi([]);
    renderAt("/users/new?q=a&page=2");

    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute(
      "href",
      "/?q=a&page=2",
    );
  });

  it("links back to the list, for a narrow screen", () => {
    fakeApi([]);
    renderAt("/users/new?q=a");

    expect(screen.getByRole("link", { name: "All Users" })).toHaveAttribute(
      "href",
      "/?q=a",
    );
  });

  it("says it's inviting, and can't invite twice meanwhile", async () => {
    const release = fakeApi([]).hold();
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");

    expect(
      await screen.findByRole("button", { name: "Inviting…" }),
    ).toBeDisabled();
    release();
    expect(await screen.findByLabelText("Invite link")).toHaveValue(link);
  });

  it("creates them, and gives the link to send them", async () => {
    const api = fakeApi([]);
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");

    expect(
      await screen.findByText("Invited Dan Day (dan@example.com)."),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Invite a User" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Send them this link to set their password. It works for five days.",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Invite link")).toHaveValue(link);
    expect(screen.queryByRole("link", { name: "Cancel" })).toBeNull();
    expect(api.requests).toEqual([
      {
        method: "POST",
        path: "/api/users",
        body: { email: "dan@example.com", name: "Dan Day" },
      },
    ]);
  });

  it("says it invited them, in a toast", async () => {
    fakeApi([]);
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");

    expect(await screen.findByLabelText("Invite link")).toHaveValue(link);
    expect(await toast("status")).toHaveTextContent("Invited Dan Day");
  });

  it("refreshes the list, which now has them", async () => {
    fakeApi([]);
    const queryClient = renderAt("/users/new");
    const listKey = usersQuery({ q: "", page: 1, size: pageSize }).queryKey;
    queryClient.setQueryData(listKey, { users: [], page: 1, pages: 1 });

    invite("dan@example.com", "Dan Day");
    await screen.findByLabelText("Invite link");

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
  });

  it("copies the link", async () => {
    fakeApi([]);
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));

    expect(await screen.findByText("Copied.")).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(link);
  });

  it("says to copy the link by hand when the frame can't", async () => {
    fakeApi([]);
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
    });
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));

    expect(
      await screen.findByText(
        "Couldn’t copy: select the link and copy it yourself.",
      ),
    ).toBeVisible();
  });

  it("selects the link when it's focused", async () => {
    fakeApi([]);
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");
    const input = (await screen.findByLabelText(
      "Invite link",
    )) as HTMLInputElement;
    fireEvent.focus(input);

    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(link.length);
  });

  it("opens the new User on Done, in place of the Invite page, keeping the search", async () => {
    fakeApi([]);
    renderAt("/users/new?q=a");

    invite("dan@example.com", "Dan Day");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));

    expect(router.replace).toHaveBeenCalledWith("/users/auth0%7Cnew?q=a");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("says by the Email, not in a toast, that a User has that email already, until it changes", async () => {
    fakeApi([]).refuse(409, "A User with that email already exists.");
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");

    await waitFor(() =>
      expect(field("Email")).toHaveAccessibleDescription(
        "A User with that email already exists.",
      ),
    );
    expect(field("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).toHaveValue("dan@example.com");
    fireEvent.change(field("Name"), { target: { value: "Dan Daly" } });
    expect(field("Email")).toHaveAccessibleDescription(
      "A User with that email already exists.",
    );
    fireEvent.change(field("Email"), { target: { value: "dan@example.org" } });
    expect(field("Email")).toHaveAccessibleDescription(
      "They'll sign in with this email",
    );
    expect(
      within(screen.getByRole("region", { name: /Notifications/ })).queryByRole(
        "alert",
      ),
    ).toBeNull();
  });

  it("says why an invite failed in a toast, keeping what was typed", async () => {
    fakeApi([]).refuse(502, "Auth0 is unavailable");
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");

    expect(await toast("alert")).toHaveTextContent(
      "Couldn't invite Dan Day: Auth0 is unavailable",
    );
    const form = screen.getByRole("button", { name: "Invite" }).closest("form");
    expect(within(form!).queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Email")).toHaveValue("dan@example.com");
    expect(screen.getByLabelText("Name")).toHaveValue("Dan Day");
    expect(screen.getByRole("button", { name: "Invite" })).toBeEnabled();
  });
});

describe("the Invite form's inline errors", () => {
  it("shows a field's error in place of its hint once the Administrator leaves it wrong, and the hint once it's fixed", () => {
    fakeApi([]);
    renderAt("/users/new");

    expect(field("Email")).toHaveAccessibleDescription(
      "They'll sign in with this email",
    );
    fireEvent.change(field("Email"), { target: { value: "dan" } });
    leave("Email");

    expect(field("Email")).toHaveAccessibleDescription("Enter a valid email");
    expect(field("Email")).toHaveAttribute("aria-invalid", "true");
    // A field the Administrator hasn't been to stays quiet.
    expect(field("Name")).not.toHaveAttribute("aria-invalid");

    fireEvent.change(field("Email"), { target: { value: "dan@example.com" } });
    leave("Email");

    expect(field("Email")).toHaveAccessibleDescription(
      "They'll sign in with this email",
    );
  });

  it("doesn't send an invite with errors, but goes to the first and counts them, then rechecks as they type", async () => {
    const api = fakeApi([]);
    renderAt("/users/new");

    invite("", "   ");

    expect(field("Email")).toHaveFocus();
    expect(field("Email")).toHaveAccessibleDescription("Enter their email");
    expect(field("Name")).toHaveAccessibleDescription("Enter their name");
    expect(
      screen.getByRole("button", { name: "Invite (2 to fix)" }),
    ).toBeInTheDocument();

    fireEvent.change(field("Name"), { target: { value: "Dan Day" } });

    expect(field("Name")).toHaveAccessibleDescription("Their full name");
    expect(
      screen.getByRole("button", { name: "Invite (1 to fix)" }),
    ).toBeInTheDocument();
    expect(api.requests.filter(({ method }) => method === "POST")).toEqual([]);
  });

  it("gives no field an id a browser would fill with the Administrator's own details", () => {
    fakeApi([]);
    renderAt("/users/new");

    for (const [label, id] of [
      ["Email", "invite-email"],
      ["Name", "invite-name"],
    ]) {
      expect(field(label)).toHaveAttribute("id", id);
      expect(field(label)).toHaveAttribute("autocomplete", `off-${id}`);
    }
  });
});
