import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usersQuery } from "../lib/queries";
import { aUser, fakeApi } from "../../testing/api";
import { renderPage, testQueryClient } from "../../testing/render";
import { Invite } from "./invite";

const link = "https://tenant.test/reset?ticket=1";

function renderInvite() {
  const onInvited = vi.fn();
  const queryClient = testQueryClient();
  renderPage(<Invite onInvited={onInvited} />, { queryClient });
  return { onInvited, queryClient };
}

function invite(email: string, name: string) {
  fireEvent.click(screen.getByRole("button", { name: "Invite a User" }));
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Invite" }));
}

function dialog() {
  return within(screen.getByRole("dialog"));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("inviting a User", () => {
  it("creates them, and gives the link to send them", async () => {
    const api = fakeApi([]);
    renderInvite();

    invite("dan@example.com", "Dan Day");

    expect(
      await dialog().findByText("Invited Dan Day (dan@example.com)."),
    ).toBeVisible();
    expect(dialog().getByLabelText("Invite link")).toHaveValue(link);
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
    const { queryClient } = renderInvite();
    const listKey = usersQuery({ q: "", page: 1 }).queryKey;
    queryClient.setQueryData(listKey, { users: [], page: 1, pages: 1 });

    invite("dan@example.com", "Dan Day");
    await dialog().findByLabelText("Invite link");

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
  });

  it("copies the link", async () => {
    fakeApi([]);
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderInvite();

    invite("dan@example.com", "Dan Day");
    fireEvent.click(await dialog().findByRole("button", { name: "Copy link" }));

    expect(await dialog().findByText("Copied.")).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(link);
  });

  it("says to copy the link by hand when the frame can't", async () => {
    fakeApi([]);
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
    });
    renderInvite();

    invite("dan@example.com", "Dan Day");
    fireEvent.click(await dialog().findByRole("button", { name: "Copy link" }));

    expect(
      await dialog().findByText(
        "Couldn’t copy: select the link and copy it yourself.",
      ),
    ).toBeVisible();
  });

  it("selects the link when it's focused", async () => {
    fakeApi([]);
    renderInvite();

    invite("dan@example.com", "Dan Day");
    const input = (await dialog().findByLabelText(
      "Invite link",
    )) as HTMLInputElement;
    fireEvent.focus(input);

    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(link.length);
  });

  it("closes on Done, handing over the new User", async () => {
    fakeApi([]);
    const { onInvited } = renderInvite();

    invite("dan@example.com", "Dan Day");
    fireEvent.click(await dialog().findByRole("button", { name: "Done" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onInvited).toHaveBeenCalledWith(
      aUser({
        id: "auth0|new",
        email: "dan@example.com",
        name: "Dan Day",
        emailVerified: false,
        lastSignIn: null,
        signInCount: 0,
      }),
    );
  });

  it("says why an invite failed, and starts afresh when reopened", async () => {
    fakeApi([]).refuse(400, "That email isn't valid");
    renderInvite();

    invite("dan@example.com", "Dan Day");

    expect(await dialog().findByRole("alert")).toHaveTextContent(
      "That email isn't valid",
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Invite a User" }));
    expect(dialog().queryByRole("alert")).toBeNull();
  });
});
