// @vitest-environment node
import { matchRoutes, type RouteObject } from "react-router";
import { describe, expect, it } from "vitest";

import routes from "./routes";

/** The route modules `routes.ts` matches `path` to, outermost first. */
function filesAt(path: string) {
  return (
    matchRoutes(routes as RouteObject[], path)?.map(
      ({ route }) => (route as { file: string }).file,
    ) ?? []
  );
}

describe("Files' routes", () => {
  it.each([
    ["/", ["routes/sections.tsx", "routes/to-do.tsx"]],
    ["/everything", ["routes/sections.tsx", "routes/everything.tsx"]],
    [
      "/counterparties/worker/01KX",
      ["routes/sections.tsx", "routes/counterparty.tsx"],
    ],
    ["/transfers/new", ["routes/sections.tsx", "routes/new-transfer.tsx"]],
    ["/transfers/review", ["routes/transfer-review.ts"]],
    ["/transfers/uploads", ["routes/transfer-uploads.ts"]],
    ["/transfers/files/01KX/download", ["routes/file-download.ts"]],
    ["/transfers/01KX/recall", ["routes/transfer-recall.ts"]],
    ["/transfers/01KX/mistake", ["routes/transfer-mistake.ts"]],
    ["/transfers/01KX/erase", ["routes/transfer-erase.ts"]],
    ["/requests/01KX/erase", ["routes/file-request-erase.ts"]],
    ["/transfers/01KX", ["routes/sections.tsx", "routes/transfer.tsx"]],
    ["/requests", ["routes/not-found.tsx"]],
    ["/requests/new", ["routes/sections.tsx", "routes/new-file-request.tsx"]],
    ["/requests/01KX", ["routes/sections.tsx", "routes/file-request.tsx"]],
    ["/your-files", ["routes/sections.tsx", "routes/your-files.tsx"]],
    ["/your-files/send", ["routes/sections.tsx", "routes/send-to-us.tsx"]],
    ["/misdeliveries", ["routes/sections.tsx", "routes/misdeliveries.tsx"]],
    ["/misdeliveries/01KX/timeline", ["routes/misdelivery-timeline.ts"]],
    ["/downloads", ["routes/sections.tsx", "routes/person-downloads.tsx"]],
    ["/home", ["routes/home-summary.ts"]],
    ["/tools", ["routes/tools.ts"]],
    ["/tools/find_transfers", ["routes/tool.ts"]],
    ["/auth/callback", ["routes/auth.ts"]],
    ["/nudges/token", ["routes/nudge-token.ts"]],
    ["/workers", ["routes/not-found.tsx"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });
});
