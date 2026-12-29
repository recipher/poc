import { appLabel } from "@poc/chrome/apps";
import { StatusPage } from "@poc/chrome/components/status-page";

import { slug } from "./app";

export default function NotFound() {
  return (
    <>
      <title>Not found</title>
      <StatusPage error={{ status: 404 }} app={appLabel(slug)} />
    </>
  );
}
