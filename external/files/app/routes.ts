import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // The App header, above every page.
  layout("routes/sections.tsx", [
    index("routes/to-do.tsx"),
    route("everything", "routes/everything.tsx"),
    // Everything exchanged with one Counterparty.
    route("counterparties/:type/:counterpartyId", "routes/counterparty.tsx"),
    route("transfers/new", "routes/new-transfer.tsx"),
    route("transfers/:transferId", "routes/transfer.tsx"),
    route("requests/new", "routes/new-file-request.tsx"),
    route("requests/:fileRequestId", "routes/file-request.tsx"),
    // A Counterparty's own: everything with it, and sending us files.
    route("your-files", "routes/your-files.tsx"),
    route("your-files/send", "routes/send-to-us.tsx"),
    route("misdeliveries", "routes/misdeliveries.tsx"),
    route("downloads", "routes/person-downloads.tsx"),
  ]),
  // What an Administrator saves as evidence of one.
  route("misdeliveries/:transferId/timeline", "routes/misdelivery-timeline.ts"),
  // What the send form asks: what to look at before sending, and a link
  // before each upload.
  route("transfers/review", "routes/transfer-review.ts"),
  route("transfers/uploads", "routes/transfer-uploads.ts"),
  // What a Transfer's page asks for each file it downloads.
  route("transfers/files/:fileId/download", "routes/file-download.ts"),
  // What either side's page asks to take a Transfer back.
  route("transfers/:transferId/recall", "routes/transfer-recall.ts"),
  // What either side's page asks to put a mistake right.
  route("transfers/:transferId/mistake", "routes/transfer-mistake.ts"),
  // What an Administrator's page asks to erase one, or a File request's title.
  route("transfers/:transferId/erase", "routes/transfer-erase.ts"),
  route("requests/:fileRequestId/erase", "routes/file-request-erase.ts"),
  // What Home's server reads.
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
