import type { Result } from "@poc/db";
import {
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { data } from "react-router";

/** Not permitted, as the App gate refuses, for anyone but an Administrator. */
export function refuse(): never {
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}

/** What Files' data answered an Administrator, refusing anyone else. */
export function permitted<T>(answer: Result<T, "notPermitted">): T {
  return answer.ok ? answer.value : refuse();
}
