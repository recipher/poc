import { databaseConnection } from "@poc/auth/core/connection";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSettingsData } from "../data/settings.server";
import { fakeAuth0Tenant } from "../test/auth0";
import {
  renderPage,
  settingsClientId,
  tenantDomain,
  testDeps,
} from "../test/render-page";

/**
 * A User of their own for each test, since the file's tests share its
 * database.
 */
function someone(name: string) {
  return { id: `auth0|${name}`, name, email: `${name}@example.com`, roles: [] };
}

const sendLink = () => screen.getByRole("button", { name: "Send link" });

/** Records that `user` asked for a link at `at`, as another server would. */
async function askedAt(user: ReturnType<typeof someone>, at: Date) {
  const settings = createSettingsData(testDeps({ user, now: () => at }));
  await settings.sendPasswordLink();
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the Password tab", () => {
  it("says where the link to set a new password goes, with a Send link button", async () => {
    renderPage("/password", { user: someone("ann") });

    expect(
      await screen.findByText(
        "We'll email a link to set a new password to ann@example.com.",
      ),
    ).toBeVisible();
    expect(sendLink()).toBeEnabled();
    expect(
      screen.queryByText("Sent: check your email"),
    ).not.toBeInTheDocument();
  });

  it("asks Auth0 to email the link, then says it's sent and waits before sending another", async () => {
    const tenant = fakeAuth0Tenant({ domain: tenantDomain });
    const user = userEvent.setup();
    renderPage("/password", { user: someone("ben") });

    await user.click(await screen.findByRole("button", { name: "Send link" }));

    expect(await screen.findByText("Sent: check your email")).toBeVisible();
    expect(sendLink()).toBeDisabled();
    expect(tenant.passwordEmails).toEqual([
      {
        client_id: settingsClientId,
        email: "ben@example.com",
        connection: databaseConnection,
      },
    ]);
  });

  it("keeps the button disabled after a reload until 60 seconds have passed since the last link", async () => {
    fakeAuth0Tenant({ domain: tenantDomain });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const cat = someone("cat");
    const sent = new Date();
    await askedAt(cat, new Date(sent.getTime() - 40_000));

    renderPage("/password", { user: cat, now: () => sent });

    expect(await screen.findByText("Sent: check your email")).toBeVisible();
    expect(sendLink()).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(19_000));
    expect(sendLink()).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(sendLink()).toBeEnabled();
  });

  it("shows a failure to send as a toast, and lets the User try again", async () => {
    const tenant = fakeAuth0Tenant({ domain: tenantDomain });
    tenant.refuseNext(503);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage("/password", { user: someone("dot") });

    await user.click(await screen.findByRole("button", { name: "Send link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't send the link: something went wrong. Try again.",
    );
    expect(sendLink()).toBeEnabled();
    expect(
      screen.queryByText("Sent: check your email"),
    ).not.toBeInTheDocument();
  });

  it("says when another link was sent too recently, as from another window", async () => {
    fakeAuth0Tenant({ domain: tenantDomain });
    const user = userEvent.setup();
    const eve = someone("eve");
    renderPage("/password", { user: eve });
    const button = await screen.findByRole("button", { name: "Send link" });
    await askedAt(eve, new Date());

    await user.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A link was sent less than a minute ago. Check your email, or try again in a minute.",
    );
    expect(await screen.findByText("Sent: check your email")).toBeVisible();
    expect(sendLink()).toBeDisabled();
  });

  it("can't be used during an Impersonation, and says so", async () => {
    renderPage("/password", { user: someone("fin"), impersonating: true });

    expect(
      await screen.findByText(
        "We'll email a link to set a new password to fin@example.com.",
      ),
    ).toBeVisible();
    expect(sendLink()).toBeDisabled();
    expect(
      screen.getByText(
        "You're impersonating this User, so you can't send them a link. Only they can ask for one.",
      ),
    ).toBeVisible();
  });
});
