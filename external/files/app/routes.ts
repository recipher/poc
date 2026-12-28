import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // The App header, above every page.
  layout("routes/sections.tsx", [
    index("routes/home.tsx"),
    route("transfers/new", "routes/new-transfer.tsx"),
    route("transfers/:transferId", "routes/transfer.tsx"),
  ]),
  // What the send form asks: what to look at before sending, and a link
  // before each upload.
  route("transfers/review", "routes/transfer-review.ts"),
  route("transfers/uploads", "routes/transfer-uploads.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
