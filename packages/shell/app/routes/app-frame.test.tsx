import { act, fireEvent, render, screen } from "@testing-library/react";
import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import {
  createMemoryRouter,
  NavLink,
  RouterContextProvider,
  RouterProvider,
  useLoaderData,
} from "react-router";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AppFrame, { loader, meta } from "./app-frame";

const { resource } = vi.hoisted(() => ({
  resource: {
    Home: { url: "https://poc-home.example" },
    Worker: { url: "https://poc-worker.example" },
    Account: { url: "https://poc-account.example" },
    Holidays: { url: "https://poc-holidays.example" },
    Entities: { url: "https://poc-entities.example" },
    Time: { url: "https://poc-time.example" },
    Track: { url: "https://poc-track.example" },
    Files: { url: "https://poc-files.example" },
    Access: { url: "https://poc-access.example" },
    Service: { url: "https://poc-service.example" },
    Inbox: { url: "https://poc-inbox.example" },
    Settings: { url: "https://poc-settings.example" },
  } as Record<string, { url?: string }>,
}));

vi.mock("sst", () => ({ Resource: resource }));

/** Auth0's sign-out for the Shell's client, from the Shell's sign-in. */
const { signOutUrl } = vi.hoisted(() => ({
  signOutUrl:
    "https://auth.example/oidc/logout?client_id=shell&post_logout_redirect_uri=https%3A%2F%2Fpoc.example%2F",
}));

vi.mock("../lib/auth.server", () => ({ auth: { signOutUrl } }));

const { recordPageView } = vi.hoisted(() => ({ recordPageView: vi.fn() }));

vi.mock("../lib/page-views", () => ({ recordPageView }));

/** What FGA says of an Administrator: they may view every gated App. */
function administrator() {
  return fakeAsker(
    Object.fromEntries(
      [
        "worker",
        "account",
        "holidays",
        "entities",
        "time",
        "track",
        "files",
        "access",
        "service",
      ].map((app) => [`app:${app}`, ["can_view"]]),
    ),
  );
}

/** What FGA says of a User who owns nothing: they may view no gated App. */
const ownsNothing = () => fakeAsker();

/**
 * The router context the Shell's middleware leaves for a signed-in User,
 * asking FGA through `fga` (an Administrator's unless told otherwise).
 */
function signedIn(fga: FakeAsker = administrator()) {
  const context = new RouterContextProvider();
  context.set(userContext, {
    id: "auth0|ada",
    name: "Ada Lovelace",
    email: "ada@example.com",
  });
  context.set(fgaContext, fga);
  return context;
}

/** The loader for a Shell URL, loaded in a frame unless `dest` says otherwise. */
function load(path: string, dest = "iframe", fga?: FakeAsker) {
  const url = new URL(path, "https://poc.example");
  const [, app = "", ...rest] = url.pathname.split("/");
  return loader({
    params: { app, "*": rest.join("/") },
    request: new Request(url, { headers: { "Sec-Fetch-Dest": dest } }),
    context: signedIn(fga),
  } as unknown as Parameters<typeof loader>[0]);
}

/** That loading `path` answers `status`. */
async function expectStatus(path: string, status: number, fga?: FakeAsker) {
  await expect(load(path, "iframe", fga), path).rejects.toMatchObject({
    init: expect.objectContaining({ status }),
  });
}

describe("app frame loader", () => {
  it("frames the app's root", async () => {
    expect(await load("/home")).toEqual({
      slug: "home",
      label: "Home",
      origin: "https://poc-home.example",
      bridged: false,
      src: "https://poc-home.example/",
      signOutUrl,
    });
  });

  it("frames an External App at the URL the platform computes for it", async () => {
    expect((await load("/holidays")).src).toBe("https://poc-holidays.example/");
  });

  it("frames Entities, an External App, at the URL the platform computes for it", async () => {
    expect(
      await load("/entities/entities/42?belongs-to=internal"),
    ).toMatchObject({
      slug: "entities",
      label: "Legal Entities",
      origin: "https://poc-entities.example",
      src: "https://poc-entities.example/entities/42?belongs-to=internal",
    });
  });

  it("frames Time, an External App, at the URL the platform computes for it", async () => {
    expect(await load("/time/workers/42")).toMatchObject({
      slug: "time",
      label: "Time",
      origin: "https://poc-time.example",
      src: "https://poc-time.example/workers/42",
    });
  });

  it("frames Track, an External App, at its Pay runs", async () => {
    expect(await load("/track/pay-runs")).toMatchObject({
      slug: "track",
      label: "Track",
      origin: "https://poc-track.example",
      src: "https://poc-track.example/pay-runs",
    });
  });

  it("frames Files, an External App, at the URL the platform computes for it", async () => {
    expect(await load("/files")).toMatchObject({
      slug: "files",
      label: "Files",
      origin: "https://poc-files.example",
      src: "https://poc-files.example/",
    });
  });

  it.each([
    ["Holidays", "/holidays"],
    ["Entities", "/entities"],
    ["Time", "/time"],
    ["Track", "/track"],
    ["Files", "/files"],
  ])(
    "can't show %s, an External App with no URL, on a stage without a domain",
    async (name, path) => {
      const url = resource[name];
      resource[name] = {};
      try {
        await expectStatus(path, 404);
      } finally {
        resource[name] = url;
      }
    },
  );

  it("passes the deeper path and query through to the app", async () => {
    expect((await load("/worker/jobs/42?x=1")).src).toBe(
      "https://poc-worker.example/jobs/42?x=1",
    );
  });

  it("notices a bridge framing the shell, and keeps the marker from the app", async () => {
    const framed = await load("/worker/jobs?x=1&_shell=bridge");

    expect(framed.bridged).toBe(true);
    expect(framed.src).toBe("https://poc-worker.example/jobs?x=1");
  });

  it("frames Access, the Next.js App, at its own URL", async () => {
    expect((await load("/access/users?q=a")).src).toBe(
      "https://poc-access.example/users?q=a",
    );
  });

  it("frames Service at its own URL for an Administrator", async () => {
    expect((await load("/service")).src).toBe("https://poc-service.example/");
  });

  it("frames the Inbox for any User, titled Inbox", async () => {
    const inbox = await load("/inbox?page=2", "iframe", ownsNothing());

    expect(inbox.src).toBe("https://poc-inbox.example/?page=2");
    expect(inbox.label).toBe("Inbox");
  });

  it("frames Settings for any User, titled Settings", async () => {
    const settings = await load("/settings/info", "iframe", ownsNothing());

    expect(settings.src).toBe("https://poc-settings.example/info");
    expect(settings.label).toBe("Settings");
  });

  it("ignores the marker on a top-level load", async () => {
    expect((await load("/worker?_shell=bridge", "document")).bridged).toBe(
      false,
    );
  });

  it("responds 404 for an unknown app", async () => {
    await expectStatus("/nope", 404);
  });

  it("frames Home, the Inbox and Settings for any User, even while FGA is unavailable", async () => {
    const unavailable = fakeAsker({}, { unavailable: true });
    for (const path of ["/home", "/inbox", "/settings"]) {
      expect((await load(path, "iframe", unavailable)).src, path).toMatch(
        /^https:/,
      );
    }
  });

  it("frames Worker and Account for an Account Owner, and no other gated App", async () => {
    const owner = fakeAsker({
      "app:worker": ["can_view"],
      "app:account": ["can_view"],
    });

    expect((await load("/worker", "iframe", owner)).slug).toBe("worker");
    expect((await load("/account", "iframe", owner)).slug).toBe("account");
    await expectStatus("/access", 404, owner);
  });

  it("answers 503 for a gated App while FGA is unavailable, never 404", async () => {
    await expectStatus("/worker", 503, fakeAsker({}, { unavailable: true }));
  });

  // As if Holidays, Entities, Time, Track, Files, Payroll, Expenses, Access and Service didn't exist, with no frame. A Bridged Shell asks
  // the same loader, so their Own URLs answer the same.
  it("responds 404 for a gated app FGA says the User may not view", async () => {
    for (const path of [
      "/worker",
      "/worker/workers/42",
      "/account",
      "/access",
      "/access/users/42",
      "/access?_shell=bridge",
      "/service",
      "/service/anything",
      "/holidays",
      "/holidays/anything",
      "/entities",
      "/entities/entities/42",
      "/time",
      "/time/workers/42",
      "/track",
      "/track/pay-runs",
      "/files",
      "/files/anything",
      "/payroll",
      "/expenses",
    ]) {
      await expectStatus(path, 404, ownsNothing());
    }
  });
});

const worker = {
  slug: "worker",
  label: "Worker",
  origin: "https://poc-worker.example",
  bridged: false,
  src: "https://poc-worker.example/",
  signOutUrl,
} as const;

const jobMessage = {
  type: "poc:location",
  path: "/jobs/42",
  search: "?x=1",
  hash: "",
  title: "Job 42",
};

/** A router showing the Worker's App frame at `/worker`. */
function frameRouter({ bridged = false } = {}) {
  const loaderData = { ...worker, bridged };
  const element = (
    <AppFrame {...({ loaderData } as Parameters<typeof AppFrame>[0])} />
  );
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: ["/worker"],
  });
  return { router, element: <RouterProvider router={router} /> };
}

function renderFrame(options: { bridged?: boolean } = {}) {
  const { router, element } = frameRouter(options);
  render(element);
  return { router, frame: screen.getByTitle("Worker") as HTMLIFrameElement };
}

function postFromApp(
  frame: HTMLIFrameElement,
  location: Partial<typeof jobMessage> = {},
) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: worker.origin,
        source: frame.contentWindow,
        data: { ...jobMessage, ...location },
      }),
    );
  });
}

describe("AppFrame", () => {
  it("shows the app in a titled frame", () => {
    const { frame } = renderFrame();

    expect(frame).toHaveAttribute("src", "https://poc-worker.example/");
  });

  it("mirrors the app's location and title without reloading it", () => {
    const { frame } = renderFrame();
    postFromApp(frame);

    expect(window.location.pathname + window.location.search).toBe(
      "/worker/jobs/42?x=1",
    );
    expect(document.title).toBe("Job 42");
    expect(screen.getByTitle("Worker")).toBe(frame);
  });

  it("passes the app's location on to the bridge framing the shell", () => {
    const post = vi.spyOn(window.parent, "postMessage");
    const { frame } = renderFrame({ bridged: true });
    postFromApp(frame);

    expect(post).toHaveBeenCalledWith(jobMessage, worker.origin);
    expect(window.location.pathname + window.location.search).toBe(
      "/worker/jobs/42?x=1&_shell=bridge",
    );
    post.mockRestore();
  });

  describe("with the Shell's theme chosen as dark", () => {
    beforeEach(() => {
      document.cookie = "theme=dark; Path=/";
      document.documentElement.classList.add("dark");
    });

    afterEach(() => {
      document.cookie = "theme=; Max-Age=0; Path=/";
      document.documentElement.classList.remove("dark");
      vi.restoreAllMocks();
    });

    it("tells the App its theme when it first speaks", () => {
      const { frame } = renderFrame();
      const post = vi
        .spyOn(frame.contentWindow!, "postMessage")
        .mockImplementation(() => {});
      postFromApp(frame);

      expect(post).toHaveBeenCalledWith(
        { type: "poc:theme", theme: "dark" },
        worker.origin,
      );
    });
  });

  describe("when the app signed in to a Session that was signed out", () => {
    function postRequest(frame: HTMLIFrameElement) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: worker.origin,
            source: frame.contentWindow,
            data: { type: "poc:sign-out-required" },
          }),
        );
      });
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("finishes the sign-out at Auth0 with the whole window", () => {
      const { frame } = renderFrame();
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(assign).toHaveBeenCalledExactlyOnceWith(signOutUrl);
    });

    it("passes the request up unchanged to the bridge framing the shell", () => {
      const post = vi.spyOn(window.parent, "postMessage");
      const { frame } = renderFrame({ bridged: true });
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(post).toHaveBeenCalledWith(
        { type: "poc:sign-out-required" },
        worker.origin,
      );
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe("when the app's silent sign-in fails", () => {
    const request = {
      type: "poc:sign-in-required",
      client: "app",
      path: "/jobs/42",
      search: "?x=1",
    };

    function postRequest(frame: HTMLIFrameElement) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: worker.origin,
            source: frame.contentWindow,
            data: request,
          }),
        );
      });
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("signs in at the top level as the app, back to the Shell URL", () => {
      const { frame } = renderFrame();
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(assign).toHaveBeenCalledWith(
        `https://poc-worker.example/auth/login?returnTo=${encodeURIComponent(
          "https://poc.example/worker/jobs/42?x=1",
        )}`,
      );
    });

    it("passes the request up unchanged to the bridge framing the shell", () => {
      const post = vi.spyOn(window.parent, "postMessage");
      const { frame } = renderFrame({ bridged: true });
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(post).toHaveBeenCalledWith(request, worker.origin);
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe("when the App sends a Navigation request", () => {
    const request = {
      type: "poc:navigate",
      slug: "account",
      path: "/accounts/7",
      search: "?x=1",
      hash: "#top",
    };

    function postRequest(
      frame: HTMLIFrameElement,
      data: object = request,
      origin: string = worker.origin,
    ) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin,
            source: frame.contentWindow,
            data,
          }),
        );
      });
    }

    function shownAt(router: ReturnType<typeof renderFrame>["router"]) {
      const { pathname, search, hash } = router.state.location;
      return pathname + search + hash;
    }

    afterEach(() => vi.restoreAllMocks());

    it("shows the target at its Shell URL, as a Shell navigation", async () => {
      const { router, frame } = renderFrame();
      postRequest(frame);

      await vi.waitFor(() =>
        expect(shownAt(router)).toBe("/account/accounts/7?x=1#top"),
      );
      expect(router.state.historyAction).toBe("PUSH");
    });

    it("shows an App's root at its bare slug", async () => {
      const { router, frame } = renderFrame();
      postRequest(frame, { ...request, path: "/", search: "", hash: "" });

      await vi.waitFor(() => expect(shownAt(router)).toBe("/account"));
    });

    it("drops a request for an unknown App, a path off the Shell, or from elsewhere", async () => {
      const { router, frame } = renderFrame();
      postRequest(frame, { ...request, slug: "nope" });
      postRequest(frame, { ...request, path: "//evil.example/x" });
      postRequest(frame, { ...request, path: "accounts" });
      postRequest(frame, request, "https://evil.example");
      await act(() => Promise.resolve());

      expect(shownAt(router)).toBe("/worker");
    });

    it("passes the request up unchanged to the bridge framing the shell", async () => {
      const post = vi.spyOn(window.parent, "postMessage");
      const { router, frame } = renderFrame({ bridged: true });
      postRequest(frame);
      await act(() => Promise.resolve());

      expect(post).toHaveBeenCalledWith(request, worker.origin);
      expect(shownAt(router)).toBe("/worker");
    });

    it("passes nothing to the bridge for an unknown App", () => {
      const post = vi.spyOn(window.parent, "postMessage");
      const { frame } = renderFrame({ bridged: true });
      postRequest(frame, { ...request, slug: "nope" });

      expect(post).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "poc:navigate" }),
        expect.anything(),
      );
    });
  });

  describe("when the App has something to lose", () => {
    const say = (frame: HTMLIFrameElement, data: object) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: worker.origin,
            source: frame.contentWindow,
            data,
          }),
        );
      });
    const warn = (frame: HTMLIFrameElement, message?: string) =>
      say(frame, { type: "poc:leave-warning", active: true, message });
    const dialog = () => screen.queryByRole("dialog");
    const answer = (name: string) =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name }));
      });

    /** At Worker, come to from Account. */
    async function atWorker() {
      const { router } = renderFrame();
      await act(() => router.navigate("/account"));
      await act(() => router.navigate("/worker"));
      const frame = screen.getByTitle("Worker") as HTMLIFrameElement;
      return { router, frame };
    }

    it.each([
      ["another App", "/account", "/account"],
      ["the App already showing", "/worker", "/worker"],
      ["the browser's Back", -1, "/account"],
    ])(
      "asks before leaving for %s, and stays or goes",
      async (_, to, arrivesAt) => {
        const { router, frame } = await atWorker();
        warn(frame, "Your draft will be lost.");
        const leave = () => act(() => router.navigate(to as string));

        await leave();
        expect(dialog()).toHaveAccessibleName("Leave this page?");
        expect(dialog()).toHaveAccessibleDescription(
          "Your draft will be lost.",
        );
        await answer("Cancel");
        expect(dialog()).toBeNull();
        expect(router.state.location.pathname).toBe("/worker");
        expect(screen.getByTitle("Worker")).toBe(frame);

        await leave();
        await answer("Leave");
        await vi.waitFor(() =>
          expect(router.state.location.pathname).toBe(arrivesAt),
        );
        expect(dialog()).toBeNull();
        expect(screen.getByTitle("Worker")).not.toBe(frame);
      },
    );

    it("asks before carrying out a Navigation request", async () => {
      const { router, frame } = await atWorker();
      warn(frame);
      await say(frame, {
        type: "poc:navigate",
        slug: "account",
        path: "/",
        search: "",
        hash: "",
      });

      expect(dialog()).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/worker");
    });

    it.each([undefined, "", "  "])(
      "uses words of its own where the App gives none (%j)",
      async (message) => {
        const { router, frame } = await atWorker();
        warn(frame, message);
        await act(() => router.navigate("/account"));

        expect(dialog()).toHaveAccessibleDescription(
          "Changes you made may not be saved.",
        );
      },
    );

    it("stays on Escape", async () => {
      const { router, frame } = await atWorker();
      warn(frame);
      await act(() => router.navigate("/account"));
      fireEvent.keyDown(dialog()!, { key: "Escape" });

      expect(dialog()).toBeNull();
      expect(screen.getByTitle("Worker")).toBe(frame);
    });

    it("doesn't ask once the App has nothing to lose, or in the frame after", async () => {
      const { router, frame } = await atWorker();
      warn(frame);
      say(frame, { type: "poc:leave-warning", active: false });
      await act(() => router.navigate("/account"));
      expect(dialog()).toBeNull();
      expect(router.state.location.pathname).toBe("/account");

      warn(screen.getByTitle("Worker") as HTMLIFrameElement);
      await act(() => router.navigate("/worker"));
      await answer("Leave");
      await act(() => router.navigate("/account"));
      expect(dialog()).toBeNull();
      expect(router.state.location.pathname).toBe("/account");
    });
  });

  it("drops the marker from a top-level shell's address", () => {
    window.history.replaceState(null, "", "/worker?x=1&_shell=bridge");
    renderFrame();

    expect(window.location.search).toBe("?x=1");
  });

  describe("at a Shell URL with a fragment", () => {
    beforeEach(() => window.history.replaceState(null, "", "/worker#notes"));
    afterEach(() => window.history.replaceState(null, "", "/"));

    it("loads the App at it, as part of its first address", () => {
      const { frame } = renderFrame();

      expect(frame).toHaveAttribute("src", "https://poc-worker.example/#notes");
    });

    it("loads the App at it once the server-rendered Shell hydrates", () => {
      // The server never sees the fragment.
      const container = document.createElement("div");
      container.innerHTML = renderToString(frameRouter().element);
      expect(container.querySelector("iframe")).toHaveAttribute(
        "src",
        "https://poc-worker.example/",
      );
      document.body.append(container);

      render(frameRouter().element, { container, hydrate: true });

      expect(screen.getByTitle("Worker")).toHaveAttribute(
        "src",
        "https://poc-worker.example/#notes",
      );
      container.remove();
    });

    it("keeps the frame as it is when the App moves to another fragment", () => {
      const { frame } = renderFrame();
      postFromApp(frame, { hash: "#jobs" });
      postFromApp(frame, { hash: "#jobs" });

      expect(screen.getByTitle("Worker")).toBe(frame);
      expect(frame).toHaveAttribute("src", "https://poc-worker.example/#notes");
    });
  });

  it("reloads the app when the shell navigates, even to the same app", async () => {
    const { router, frame } = renderFrame();
    await act(() => router.navigate("/worker"));

    expect(screen.getByTitle("Worker")).not.toBe(frame);
  });

  it("records each Location report as a Page view, keyed to its frame, with how the Shell came to the frame", async () => {
    recordPageView.mockClear();
    const { router } = renderFrame();
    const report = () => postFromApp(screen.getByTitle("Worker"));
    report();
    // An App's Navigation request: a link.
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: worker.origin,
          source: (screen.getByTitle("Worker") as HTMLIFrameElement)
            .contentWindow,
          data: {
            type: "poc:navigate",
            slug: "account",
            path: "/",
            search: "",
            hash: "",
          },
        }),
      );
    });
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe("/account"),
    );
    report();
    // The Shell's own navigation, then Back.
    await act(() => router.navigate("/worker"));
    report();
    await act(() => router.navigate(-1));
    report();

    const calls = recordPageView.mock.calls as [
      { bridged: boolean; frame: string; arrival: string },
      { app: string; location: string; title: string },
    ][];
    expect(calls.map(([{ arrival }]) => arrival)).toEqual([
      "history",
      "link",
      "navigation",
      "history",
    ]);
    // Each frame keyed apart from the one it replaced.
    const frames = calls.map(([{ frame }]) => frame);
    expect(frames.slice(1).every((frame, i) => frame !== frames[i])).toBe(true);
    expect(calls[0]).toEqual([
      expect.objectContaining({ bridged: false }),
      { app: "worker", location: "/jobs/42?x=1", title: "Job 42" },
    ]);
  });
});

describe("AppFrame while the Shell switches Apps", () => {
  /** Holds the Shell's loader back until released, when set. */
  let gate: { promise: Promise<void>; resolve: () => void } | undefined;

  function Page() {
    const loaderData = useLoaderData<typeof loader>();
    return (
      <>
        {/* The Worker's entry in the Shell's navigation. */}
        <NavLink to="/worker">Worker</NavLink>
        <AppFrame {...({ loaderData } as Parameters<typeof AppFrame>[0])} />
      </>
    );
  }

  async function renderShell(path = "/worker") {
    const router = createMemoryRouter(
      [
        {
          path: ":app/*",
          HydrateFallback: () => null,
          loader: async (args) => {
            await gate?.promise;
            return loader(args as Parameters<typeof loader>[0]);
          },
          Component: Page,
          ErrorBoundary: () => <p>Not found</p>,
        },
      ],
      { initialEntries: [path], getContext: () => signedIn() },
    );
    render(<RouterProvider router={router} />);
    await act(async () => {});
    return router;
  }

  type Router = Awaited<ReturnType<typeof renderShell>>;

  /** Starts a Shell navigation held in its loader; returns its release. */
  function navigateSlowly(router: Router, to: string) {
    let resolve = () => {};
    const promise = new Promise<void>((r) => (resolve = r));
    gate = { promise, resolve };
    const done = router.navigate(to);
    return async () => {
      await act(async () => {
        gate?.resolve();
        gate = undefined;
        await done;
      });
    };
  }

  async function navigate(router: Router, to: string) {
    await act(() => router.navigate(to));
  }

  function post(
    frame: HTMLIFrameElement,
    data: unknown,
    {
      origin = new URL(frame.src).origin,
      source = frame.contentWindow,
    }: { origin?: string; source?: Window | null } = {},
  ) {
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", { origin, source, data }),
      );
    });
  }

  function wait(ms: number) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  const frameOf = (label: string) =>
    screen.getByTitle(label) as HTMLIFrameElement;
  const content = () => document.querySelector("[aria-busy]");
  const indicator = () => screen.queryByRole("status");

  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    vi.useRealTimers();
    gate = undefined;
  });

  it("hides the App on the first load and shows the indicator after 200 ms", async () => {
    await renderShell();

    expect(frameOf("Worker")).not.toBeVisible();
    wait(199);
    expect(indicator()).toBeNull();
    wait(1);
    expect(indicator()).toHaveTextContent("Loading Worker…");
    expect(content()).toHaveAttribute("aria-busy", "true");
  });

  it.each([
    ["a Location report", jobMessage],
    [
      "a request to sign in",
      { type: "poc:sign-in-required", client: "app", path: "/", search: "" },
    ],
    ["a request to finish signing out", { type: "poc:sign-out-required" }],
  ])("shows the App once it sends %s", async (_, data) => {
    await renderShell();
    vi.stubGlobal("location", {
      href: "https://poc.example/worker",
      origin: "https://poc.example",
      assign: vi.fn(),
    });
    wait(200);
    post(frameOf("Worker"), data);

    expect(indicator()).toBeNull();
    expect(frameOf("Worker")).toBeVisible();
    expect(content()).toHaveAttribute("aria-busy", "false");
  });

  it("shows no indicator for the App's own navigations", async () => {
    await renderShell();
    post(frameOf("Worker"), jobMessage);
    post(frameOf("Worker"), { ...jobMessage, path: "/jobs/43" });
    wait(2000);

    expect(indicator()).toBeNull();
    expect(frameOf("Worker")).toBeVisible();
  });

  it("keeps loading for a message from another origin or window", async () => {
    await renderShell();
    wait(200);
    post(frameOf("Worker"), jobMessage, { origin: "https://evil.example" });
    post(frameOf("Worker"), jobMessage, { source: window });

    expect(indicator()).toHaveTextContent("Loading Worker…");
    expect(frameOf("Worker")).not.toBeVisible();
  });

  it("keeps loading for a message from a frame that has been replaced", async () => {
    const router = await renderShell();
    const old = frameOf("Worker");
    const oldWindow = old.contentWindow;
    await navigate(router, "/worker");
    wait(200);
    post(old, jobMessage, { source: oldWindow });

    expect(indicator()).toHaveTextContent("Loading Worker…");
    expect(frameOf("Worker")).not.toBe(old);
    expect(frameOf("Worker")).not.toBeVisible();
  });

  it("shows the App about a second after it loads, if it never speaks", async () => {
    await renderShell();
    wait(200);
    fireEvent.load(frameOf("Worker"));
    wait(999);
    expect(indicator()).toHaveTextContent("Loading Worker…");
    wait(1);

    expect(indicator()).toBeNull();
    expect(frameOf("Worker")).toBeVisible();
  });

  it("shows the App about a second after the Shell hydrates, if its frame had already loaded", async () => {
    // A frame showing its App's page, on another origin, rather than the
    // blank document it starts with: it loaded before anyone listened.
    const crossOrigin = {
      postMessage: vi.fn(),
      get location(): Location {
        throw new DOMException("Blocked a frame", "SecurityError");
      },
    } as unknown as Window;
    vi.spyOn(
      HTMLIFrameElement.prototype,
      "contentWindow",
      "get",
    ).mockReturnValue(crossOrigin);
    try {
      await renderShell();
      wait(200);
      expect(indicator()).toHaveTextContent("Loading Worker…");
      wait(1000);

      expect(indicator()).toBeNull();
      expect(frameOf("Worker")).toBeVisible();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("starts loading as soon as the Shell starts navigating to an App", async () => {
    const router = await renderShell();
    post(frameOf("Worker"), jobMessage);
    const release = navigateSlowly(router, "/home");

    await act(async () => {});
    expect(screen.queryByTitle("Worker")).toBeNull();
    expect(content()).toHaveAttribute("aria-busy", "true");
    wait(199);
    expect(indicator()).toBeNull();
    wait(1);
    expect(indicator()).toHaveTextContent("Loading Home…");

    await release();
    expect(indicator()).toHaveTextContent("Loading Home…");
    expect(frameOf("Home")).not.toBeVisible();
    post(frameOf("Home"), jobMessage);
    expect(indicator()).toBeNull();
    expect(frameOf("Home")).toBeVisible();
  });

  it("starts again for a new Shell navigation during a load", async () => {
    const router = await renderShell();
    wait(200);
    const oldWindow = frameOf("Worker").contentWindow;
    const release = navigateSlowly(router, "/account");

    await act(async () => {});
    expect(indicator()).toBeNull();
    wait(200);
    expect(indicator()).toHaveTextContent("Loading Account…");

    await release();
    post(frameOf("Account"), jobMessage, {
      origin: "https://poc-worker.example",
      source: oldWindow,
    });
    expect(indicator()).toHaveTextContent("Loading Account…");
  });

  it.each([
    ["Back", -1, "Worker"],
    ["Forward", 1, "Home"],
  ])("loads again on %s between Shell entries", async (_, delta, label) => {
    const router = await renderShell();
    post(frameOf("Worker"), jobMessage);
    await navigate(router, "/home");
    post(frameOf("Home"), jobMessage);
    if (delta > 0) {
      await act(() => router.navigate(-1));
      post(frameOf("Worker"), jobMessage);
    }

    await act(() => router.navigate(delta));
    expect(frameOf(label)).not.toBeVisible();
    expect(content()).toHaveAttribute("aria-busy", "true");
    wait(199);
    expect(indicator()).toBeNull();
    wait(1);
    expect(indicator()).toHaveTextContent(`Loading ${label}…`);

    post(frameOf(label), jobMessage);
    expect(indicator()).toBeNull();
    expect(frameOf(label)).toBeVisible();
    expect(content()).toHaveAttribute("aria-busy", "false");
  });

  it("loads again on Back to an App before the App left had spoken", async () => {
    const router = await renderShell();
    post(frameOf("Worker"), jobMessage);
    await navigate(router, "/home");
    await act(() => router.navigate(-1));

    expect(frameOf("Worker")).not.toBeVisible();
    wait(199);
    expect(indicator()).toBeNull();
    wait(1);
    expect(indicator()).toHaveTextContent("Loading Worker…");

    post(frameOf("Worker"), jobMessage);
    expect(indicator()).toBeNull();
    expect(frameOf("Worker")).toBeVisible();
  });

  it("loads again when the App already shown is clicked", async () => {
    await renderShell();
    const old = frameOf("Worker");
    post(old, jobMessage);

    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: "Worker" }));
    });
    expect(frameOf("Worker")).not.toBe(old);
    expect(frameOf("Worker")).not.toBeVisible();
    expect(content()).toHaveAttribute("aria-busy", "true");
    wait(200);
    expect(indicator()).toHaveTextContent("Loading Worker…");

    post(frameOf("Worker"), jobMessage);
    expect(indicator()).toBeNull();
    expect(frameOf("Worker")).toBeVisible();
    expect(content()).toHaveAttribute("aria-busy", "false");
  });

  it("shows no indicator over an unknown App's 404", async () => {
    const router = await renderShell();
    await navigate(router, "/nope");
    wait(2000);

    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(indicator()).toBeNull();
  });
});

describe("the App frame's title", () => {
  type MetaArgs = Parameters<typeof meta>[0];

  it("is the App's label", () => {
    expect(
      meta({ loaderData: { label: "Worker" } } as unknown as MetaArgs),
    ).toEqual([{ title: "Worker" }]);
  });

  it("is the platform's name when the loader failed", () => {
    expect(meta({ loaderData: undefined } as unknown as MetaArgs)).toEqual([
      { title: "Pock" },
    ]);
  });
});
