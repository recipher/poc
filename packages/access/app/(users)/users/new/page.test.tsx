import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usersQuery } from "../../../lib/queries";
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
  fireEvent.click(screen.getByRole("button", { name: "Invite" }));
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

  it("refreshes the list, which now has them", async () => {
    fakeApi([]);
    const queryClient = renderAt("/users/new");
    const listKey = usersQuery({ q: "", page: 1 }).queryKey;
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

  it("says why an invite failed, keeping what was typed", async () => {
    fakeApi([]).refuse(400, "That email isn't valid");
    renderAt("/users/new");

    invite("dan@example.com", "Dan Day");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That email isn't valid",
    );
    expect(screen.getByLabelText("Email")).toHaveValue("dan@example.com");
    expect(screen.getByLabelText("Name")).toHaveValue("Dan Day");
    expect(screen.getByRole("button", { name: "Invite" })).toBeEnabled();
  });
});
