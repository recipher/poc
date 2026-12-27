// @vitest-environment node
import { credentialContext, userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import {
  createRequestHandler,
  Outlet,
  RouterContextProvider,
  Scripts,
  type ServerBuild,
  UNSAFE_withComponentProps as withProps,
} from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  createDashboardData,
  dashboardDataContext,
} from "./data/dashboard.server";
import * as entry from "./entry.server";
import { auth } from "./lib/auth.server";
import * as answers from "./routes/answers";
import * as home from "./routes/home";
import { deferred } from "./test/deferred";
import { seededOn } from "./test/seeded";

vi.mock("sst", () => ({
  Resource: { Entities: { url: "https://entities.poc.example" } },
}));

const today = "2027-06-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`), toFake: ["Date"] });
  db = await seededOn(today);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Home as React Router's server runs it, under a root of nothing else. */
const build = {
  entry: { module: entry },
  routes: {
    root: {
      id: "root",
      path: "",
      module: {
        default: () => (
          <html lang="en">
            {/* Without a head too, React sends nothing until it's all done. */}
            <head>
              <title>Home</title>
            </head>
            <body>
              <Outlet />
              <Scripts />
            </body>
          </html>
        ),
        loader: () => ({ shellOrigin: "https://shell.example" }),
      },
    },
    answers: {
      id: "answers",
      parentId: "root",
      module: {
        ...answers,
        default: withProps(answers.default as Parameters<typeof withProps>[0]),
      },
    },
    home: {
      id: "home",
      parentId: "answers",
      index: true,
      module: {
        ...home,
        // As the Vite plugin wraps it.
        default: withProps(home.default as Parameters<typeof withProps>[0]),
      },
    },
  },
  assets: {
    entry: { module: "/entry.js", imports: [] },
    routes: Object.fromEntries(
      ["root", "answers", "home"].map((id) => [
        id,
        { id, module: `/${id}.js`, hasLoader: true },
      ]),
    ),
    url: "/manifest.js",
    version: "1",
  },
  publicPath: "/",
  assetsBuildDirectory: "",
  future: {},
  ssr: true,
  isSpaMode: false,
  prerender: [],
  routeDiscovery: { mode: "initial" },
} as unknown as ServerBuild;

/** An Administrator's request for `path`, while Entities answers `answer`. */
async function request(path: string, answer: Promise<Response>) {
  vi.spyOn(auth.maintenance, "apps").mockResolvedValue({});
  vi.stubGlobal("fetch", () => answer);
  const context = new RouterContextProvider();
  context.set(userContext, {
    id: "auth0|lucy",
    name: "Lucy Fraser",
    email: "lucy@example.com",
  });
  context.set(fgaContext, fakeAsker({ "platform:poc": ["administrator"] }));
  context.set(dashboardDataContext, createDashboardData(db));
  context.set(credentialContext, async () => ({
    kind: "credential",
    credential: "a.b.c",
  }));
  const response = await createRequestHandler(build, "production")(
    new Request(`https://home.poc.example${path}`),
    context,
  );
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  return {
    status: response.status,
    /** What's sent up to `text`, or to the end without one. */
    async readTo(text?: string) {
      let sent = "";
      while (text === undefined || !sent.includes(text)) {
        const { done, value } = await reader.read();
        if (done) break;
        sent += value;
      }
      return sent;
    },
  };
}

const fourDrafts = () =>
  Response.json({ draftSchedules: { drafts: 4, outOfDate: 1 } });

it("sends an Administrator the page before Entities answers, then its answer", async () => {
  const entities = deferred<Response>();

  const { status, readTo } = await request("/", entities.promise);

  expect(status).toBe(200);
  const page = await readTo("Workforce changes");
  expect(page).toContain("Needs attention");
  expect(page).toContain("Overdue Pay runs");
  expect(page).not.toContain("outOfDate");

  entities.resolve(fourDrafts());
  expect(await readTo()).toContain("outOfDate");
});

it("sends a refreshed page's data before Entities answers too", async () => {
  const entities = deferred<Response>();

  const { readTo } = await request("/_.data", entities.promise);

  const data = await readTo("misassigned");
  expect(data).not.toContain("outOfDate");
  entities.resolve(fourDrafts());
  expect(await readTo()).toContain("outOfDate");
});

it.each(["/", "/_.data"])(
  "keeps %s open for as long as a paused App takes to wake",
  async (path) => {
    vi.useFakeTimers({
      now: new Date(`${today}T12:00:00Z`),
      toFake: ["Date", "setTimeout", "clearTimeout"],
    });
    const entities = deferred<Response>();
    const { readTo } = await request(path, entities.promise);
    await readTo("misassigned");

    await vi.advanceTimersByTimeAsync(24_900);
    entities.resolve(fourDrafts());

    expect(await readTo()).toContain("outOfDate");
  },
);
