import { MoonIcon, SunIcon } from "@heroicons/react/20/solid";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import {
  createMemoryRouter,
  Link,
  NavLink,
  RouterProvider,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@poc/ui/components/sidebar";

import type { Theme } from "../theme";
import { ShellHeader } from "./shell-header";
import type { AppLink } from "./app-sidebar";
import type {
  ImpersonationState,
  ImpersonationCandidate,
} from "./impersonation";
import { RouterLinksContext } from "./router-links";

const ada = { id: "auth0|ada", name: "Ada Lovelace", email: "ada@example.com" };

function header(theme?: Theme) {
  return (
    <SidebarProvider>
      <ShellHeader user={ada} theme={theme} />
    </SidebarProvider>
  );
}

function renderHeader() {
  const router = createMemoryRouter([{ path: "*", element: header() }]);
  render(<RouterProvider router={router} />);
  const form = screen
    .getByRole("banner")
    .querySelector<HTMLFormElement>("form");
  if (!form) throw new Error("no sign-out form in the Shell header");
  return { form };
}

describe("the User menu", () => {
  it("sits in the Shell header as one form that signs out of the whole window", () => {
    const { form } = renderHeader();

    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/auth/logout");
    expect(form).toHaveAttribute("target", "_top");
  });

  it("shows the name, and opens a menu with the email and Sign out on large screens", async () => {
    const user = userEvent.setup();
    const { form } = renderHeader();

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("ada@example.com")).toBeInTheDocument();
    const signOut = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOut).toHaveAttribute("type", "submit");
    expect((signOut as HTMLButtonElement).form).toBe(form);
  });

  it("opens a sheet with the name, email and Sign out from the Account button on small screens", async () => {
    const user = userEvent.setup();
    const { form } = renderHeader();

    await user.click(
      screen.getByRole("button", { name: "Account: Ada Lovelace" }),
    );

    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByRole("heading", { name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("ada@example.com")).toBeInTheDocument();
    const signOut = within(sheet).getByRole("button", { name: "Sign out" });
    expect(signOut).toHaveAttribute("type", "submit");
    expect((signOut as HTMLButtonElement).form).toBe(form);
  });

  it("tells the Assistant the User is signing out, so it forgets its panel", async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();
    const router = createMemoryRouter([
      {
        path: "*",
        element: (
          <SidebarProvider>
            <ShellHeader
              user={ada}
              assistant={{ open: false, onToggle: () => {}, onSignOut }}
            />
          </SidebarProvider>
        ),
      },
    ]);
    render(<RouterProvider router={router} />);
    const form = screen
      .getByRole("banner")
      .querySelector<HTMLFormElement>("form")!;
    // jsdom can't navigate: keep the submit in the page.
    form.addEventListener("submit", (event) => event.preventDefault());

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    expect(onSignOut).toHaveBeenCalledOnce();
  });
});

const bob = { id: "auth0|bob", name: "Bob Dylan", email: "bob@example.com" };

/**
 * The Shell header for ada, its Settings item going to `settings`, in a router
 * at `/home`.
 */
function renderWithSettings(
  settings: AppLink | undefined,
  impersonation?: ImpersonationState,
) {
  const element = (
    <RouterLinksContext value={{ Link, NavLink }}>
      <SidebarProvider>
        <ShellHeader
          user={impersonation?.impersonator ? bob : ada}
          impersonation={impersonation}
          settings={settings}
        />
      </SidebarProvider>
    </RouterLinksContext>
  );
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: ["/home"],
  });
  render(<RouterProvider router={router} />);
  return { router };
}

describe("the Settings item", () => {
  it("sits above Sign out in the menu, and opens Settings", async () => {
    const user = userEvent.setup();
    const { router } = renderWithSettings({ to: "/settings" });

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    const menu = await screen.findByRole("menu");

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Settings", "Sign out"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Settings" }));

    expect(router.state.location.pathname).toBe("/settings");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  it("sits above Sign out in the small screens' sheet, and opens Settings", async () => {
    const user = userEvent.setup();
    const { router } = renderWithSettings({ to: "/settings" });

    await user.click(
      screen.getByRole("button", { name: "Account: Ada Lovelace" }),
    );
    const sheet = await screen.findByRole("dialog");
    const settings = within(sheet).getByRole("link", { name: "Settings" });
    const signOut = within(sheet).getByRole("button", { name: "Sign out" });

    expect(
      settings.compareDocumentPosition(signOut) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(settings);

    expect(router.state.location.pathname).toBe("/settings");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("sits above Switch back while impersonating, in the menu and the sheet", async () => {
    const user = userEvent.setup();
    renderWithSettings(
      { to: "/settings" },
      { offered: false, impersonator: ada },
    );

    await user.click(
      screen.getByRole("button", {
        name: "Ada Lovelace signed in as Bob Dylan",
      }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Settings", "Switch back to Ada Lovelace"]);
    await user.keyboard("{Escape}");

    await user.click(
      screen.getByRole("button", {
        name: "Account: Ada Lovelace signed in as Bob Dylan",
      }),
    );
    const sheet = await screen.findByRole("dialog");
    const settings = within(sheet).getByRole("link", { name: "Settings" });
    const switchBack = within(sheet).getByRole("button", {
      name: "Switch back to Ada Lovelace",
    });
    expect(
      settings.compareDocumentPosition(switchBack) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("goes to an href in the window its target names, as in a Bridged Shell", async () => {
    const user = userEvent.setup();
    renderWithSettings({
      href: "https://platform.example/settings",
      target: "_top",
    });

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    const settings = within(await screen.findByRole("menu")).getByRole(
      "menuitem",
      { name: "Settings" },
    );

    expect(settings).toHaveAttribute(
      "href",
      "https://platform.example/settings",
    );
    expect(settings).toHaveAttribute("target", "_top");
  });

  it("is inert without a link, as in another App's Isolation", async () => {
    const user = userEvent.setup();
    const { router } = renderWithSettings(undefined);

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    const settings = within(await screen.findByRole("menu")).getByRole(
      "menuitem",
      { name: "Settings" },
    );

    expect(settings).toHaveAttribute("aria-disabled", "true");
    expect(settings).not.toHaveAttribute("href");
    await user.click(settings);
    expect(router.state.location.pathname).toBe("/home");
  });
});

function renderImpersonationHeader(impersonation: ImpersonationState) {
  const router = createMemoryRouter([
    {
      path: "*",
      element: (
        <SidebarProvider>
          <ShellHeader
            user={impersonation.impersonator ? bob : ada}
            impersonation={impersonation}
          />
        </SidebarProvider>
      ),
    },
  ]);
  render(<RouterProvider router={router} />);
  const forms = screen.getByRole("banner").querySelectorAll("form");
  const formFor = (action: string) =>
    [...forms].find((form) => form.getAttribute("action") === action);
  return { formFor };
}

describe("Sign in as…", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Answers the list route with these Users. */
  function listing(users: ImpersonationCandidate[]) {
    const fetch = vi.fn(async () => Response.json({ users }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("isn't in the menu unless it's offered", async () => {
    const user = userEvent.setup();
    renderImpersonationHeader({ offered: false });

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));

    const menu = await screen.findByRole("menu");
    expect(
      within(menu).queryByRole("menuitem", { name: "Sign in as…" }),
    ).not.toBeInTheDocument();
  });

  it("opens a dialog listing the Users, and chooses one with a top-level form post", async () => {
    const fetch = listing([
      { email: bob.email, name: bob.name, choosable: true },
      {
        email: "nobody@example.com",
        choosable: false,
        reason: "not in the dev tenant",
      },
    ]);
    const user = userEvent.setup();
    const { formFor } = renderImpersonationHeader({ offered: true });

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Sign in as…" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Sign in as…" });
    // An effect fetches the list, which can run a tick after the render above.
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/auth/impersonation",
        expect.objectContaining({ headers: { Accept: "application/json" } }),
      ),
    );
    const choose = await within(dialog).findByRole("button", {
      name: /Bob Dylan/,
    });
    expect(choose).toHaveTextContent(bob.email);
    expect(choose).toBeEnabled();
    expect(choose).toHaveAttribute("type", "submit");
    expect(choose).toHaveAttribute("name", "email");
    expect(choose).toHaveAttribute("value", bob.email);
    const start = formFor("/auth/impersonation");
    expect(start).toHaveAttribute("method", "post");
    expect(start).toHaveAttribute("target", "_top");
    expect((choose as HTMLButtonElement).form).toBe(start);

    const nobody = within(dialog).getByRole("button", {
      name: /nobody@example.com/,
    });
    expect(nobody).toBeDisabled();
    expect(nobody).toHaveTextContent("not in the dev tenant");
  });

  it("shows each User who can't be chosen disabled, saying why", async () => {
    listing([
      {
        email: "nobody@example.com",
        choosable: false,
        reason: "not in the dev tenant",
      },
      { email: "eve@example.com", choosable: false, reason: "blocked" },
      { email: "grace@example.com", name: "Grace Hopper", choosable: true },
    ]);
    const user = userEvent.setup();
    renderImpersonationHeader({ offered: true });

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Sign in as…" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Sign in as…" });

    const entries = await within(dialog).findAllByRole("button", {
      name: /@example\.com/,
    });
    expect(
      entries.map((entry) => [
        entry.textContent,
        (entry as HTMLButtonElement).disabled,
      ]),
    ).toEqual([
      ["nobody@example.comnot in the dev tenant", true],
      ["eve@example.comblocked", true],
      ["Grace Hoppergrace@example.com", false],
    ]);
  });

  it("is in the small screens' sheet too", async () => {
    listing([{ email: bob.email, name: bob.name, choosable: true }]);
    const user = userEvent.setup();
    renderImpersonationHeader({ offered: true });

    await user.click(
      screen.getByRole("button", { name: "Account: Ada Lovelace" }),
    );
    const sheet = await screen.findByRole("dialog");
    await user.click(
      within(sheet).getByRole("button", { name: "Sign in as…" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Sign in as…" });
    expect(
      await within(dialog).findByRole("button", { name: /Bob Dylan/ }),
    ).toBeEnabled();
  });
});

describe("the Shell header while impersonating", () => {
  const impersonating = { offered: false, impersonator: ada };

  it("reads 'Ada signed in as Bob', with Bob's email, Settings and Switch back to Ada", async () => {
    const user = userEvent.setup();
    const { formFor } = renderImpersonationHeader(impersonating);
    const trigger = screen.getByRole("button", {
      name: "Ada Lovelace signed in as Bob Dylan",
    });
    // Only the names are bold.
    expect(within(trigger).getByText("signed in as")).toHaveClass(
      "font-normal",
    );

    await user.click(trigger);

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText(bob.email)).toBeInTheDocument();
    const items = within(menu).getAllByRole("menuitem");
    // Settings, then the one action.
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAccessibleName("Settings");
    expect(items[1]).toHaveAccessibleName("Switch back to Ada Lovelace");
    expect(items[1]).toHaveAttribute("type", "submit");
    const switchBack = formFor("/auth/impersonation/end");
    expect(switchBack).toHaveAttribute("method", "post");
    expect(switchBack).toHaveAttribute("target", "_top");
    expect((items[1] as HTMLButtonElement).form).toBe(switchBack);
    expect(formFor("/auth/logout")).toBeUndefined();
  });

  it("switches back to the page it's on", async () => {
    const user = userEvent.setup();
    const { formFor } = renderImpersonationHeader(impersonating);
    const switchBack = formFor("/auth/impersonation/end")!;
    // jsdom doesn't navigate: catch the submission instead.
    let returnTo: FormDataEntryValue | null = null;
    switchBack.addEventListener("submit", (event) => {
      event.preventDefault();
      returnTo = new FormData(switchBack).get("returnTo");
    });

    await user.click(
      screen.getByRole("button", {
        name: "Ada Lovelace signed in as Bob Dylan",
      }),
    );
    await user.click(
      await screen.findByRole("menuitem", {
        name: "Switch back to Ada Lovelace",
      }),
    );

    expect(returnTo).toBe(window.location.href);
  });

  it("offers only Switch back in the small screens' sheet", async () => {
    const user = userEvent.setup();
    const { formFor } = renderImpersonationHeader(impersonating);

    await user.click(
      screen.getByRole("button", {
        name: "Account: Ada Lovelace signed in as Bob Dylan",
      }),
    );

    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByRole("heading", {
        name: "Ada Lovelace signed in as Bob Dylan",
      }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText(bob.email)).toBeInTheDocument();
    const buttons = within(sheet)
      .getAllByRole("button")
      .filter((button) => button.getAttribute("type") === "submit");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName("Switch back to Ada Lovelace");
    expect((buttons[0] as HTMLButtonElement).form).toBe(
      formFor("/auth/impersonation/end"),
    );
  });
});

describe("the theme toggle", () => {
  const html = document.documentElement;

  afterEach(() => {
    document.cookie = "theme=; Max-Age=0; Path=/";
    html.className = "";
    html.style.colorScheme = "";
  });

  /** The markup of a Heroicon, to tell which one the toggle shows. */
  function icon(Icon: typeof SunIcon) {
    return renderToString(<Icon className="size-5" />);
  }

  it("shows a moon in light mode, offering to switch to dark", () => {
    renderHeader();

    const toggle = screen.getByRole("button", { name: "Switch to dark theme" });
    expect(toggle.innerHTML).toContain(icon(MoonIcon));
  });

  it("switches to dark and back, storing each choice in the cookie", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );

    expect(html).toHaveClass("dark");
    expect(html.style.colorScheme).toBe("dark");
    expect(document.cookie).toContain("theme=dark");
    const toggle = screen.getByRole("button", {
      name: "Switch to light theme",
    });
    expect(toggle.innerHTML).toContain(icon(SunIcon));

    await user.click(toggle);

    expect(html).not.toHaveClass("dark");
    expect(html.style.colorScheme).toBe("light");
    expect(document.cookie).toContain("theme=light");
    expect(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    ).toBeInTheDocument();
  });

  it("says what it does in a tooltip", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.hover(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );

    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Switch to dark theme",
    );
  });

  it("renders the icon of the theme it switches to on the server", () => {
    const router = createMemoryRouter([{ path: "*", element: header("dark") }]);
    const markup = renderToString(<RouterProvider router={router} />);

    expect(markup).toContain('aria-label="Switch to light theme"');
    expect(markup).toContain(icon(SunIcon));
  });
});

describe("the Notification bell", () => {
  it("is drawn but inert without one, as in Isolation", () => {
    renderHeader();

    expect(
      screen.getByRole("button", { name: "Notifications" }),
    ).toBeDisabled();
  });

  it("shows the bell it's given", () => {
    const router = createMemoryRouter([
      {
        path: "*",
        element: (
          <SidebarProvider>
            <ShellHeader
              user={ada}
              bell={{
                unread: 3,
                connected: true,
                notifications: [],
                loadedAt: 0,
                inbox: { href: "/inbox" },
                onOpen: () => {},
                onClose: () => {},
                onMarkAllRead: () => {},
                onChoose: () => {},
                onViewAll: () => {},
              }}
            />
          </SidebarProvider>
        ),
      },
    ]);
    render(<RouterProvider router={router} />);

    expect(
      screen.getByRole("button", { name: "Notifications, 3 unread" }),
    ).toBeEnabled();
  });
});
