import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  layout("routes/sections.tsx", [
    index("routes/to-do.tsx"),
    route("everything", "routes/everything.tsx"),
    route("counterparties/:type/:counterpartyId", "routes/counterparty.tsx"),
    route("transfers/new", "routes/new-transfer.tsx"),
    route("transfers/:transferId", "routes/transfer.tsx"),
    route("requests/new", "routes/new-file-request.tsx"),
    route("requests/:fileRequestId", "routes/file-request.tsx"),
    route("requests/:fileRequestId/edit", "routes/edit-file-request.tsx"),
    route("your-files", "routes/your-files.tsx"),
    route("your-files/send", "routes/send-to-us.tsx"),
    route("misdeliveries", "routes/misdeliveries.tsx"),
    route("downloads", "routes/person-downloads.tsx"),
  ]),
  route("misdeliveries/:transferId/timeline", "routes/misdelivery-timeline.ts"),
  route("transfers/review", "routes/transfer-review.ts"),
  route("transfers/uploads", "routes/transfer-uploads.ts"),
  route("transfers/files/:fileId/download", "routes/file-download.ts"),
  route("transfers/:transferId/recall", "routes/transfer-recall.ts"),
  route("transfers/:transferId/mistake", "routes/transfer-mistake.ts"),
  route("transfers/:transferId/erase", "routes/transfer-erase.ts"),
  route("requests/:fileRequestId/erase", "routes/file-request-erase.ts"),
  route("home", "routes/home-summary.ts"),
  // Files' Tools, for the Shell's server and the MCP gateway alone: listed,
  // and run by name (ADRs 0091 and 0101).
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  route("auth/*", "routes/auth.ts"),
  // A token for a page to hear Files' Nudges: outside `/auth/`, so only a
  // live Session reaches it.
  route("nudges/token", "routes/nudge-token.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
