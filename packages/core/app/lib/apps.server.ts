import { Resource } from "sst";

import type { AppSlug } from "./apps";

/** Where each app is served: behind the Router when deployed, localhost in dev. */
export function appUrl(slug: AppSlug): string {
  switch (slug) {
    case "home":
      return Resource.Home.url;
    case "worker":
      return Resource.Worker.url;
    case "account":
      return Resource.Account.url;
  }
}
