import type { ApiErrorBody } from "./users";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Calls Access's API; reloads the document on 401 (ADR 0008) and never settles. */
export async function api<T>(
  path: string,
  init?: { method: "POST" | "PATCH" | "DELETE"; body?: unknown },
): Promise<T> {
  const response = await fetch(path, {
    method: init?.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(init?.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (response.status === 401) {
    window.location.reload();
    // The page is going: nothing waiting on the call should show an error.
    return new Promise<never>(() => {});
  }
  if (!response.ok) {
    const body = (await response
      .json()
      .catch(() => ({}))) as Partial<ApiErrorBody>;
    throw new ApiError(response.status, body.error ?? response.statusText);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
