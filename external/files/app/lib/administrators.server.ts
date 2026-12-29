import type { Result } from "@poc/db";
import {
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { data } from "react-router";

export function refuse(): never {
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}

export function permitted<T>(answer: Result<T, "notPermitted">): T {
  return answer.ok ? answer.value : refuse();
}
