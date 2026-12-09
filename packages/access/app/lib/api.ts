import type { ApiErrorBody } from "./users";

/** A refusal from Access's API: its status, and its `{ error }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Calls Access's own API at `path` from the browser, answering with its
 * JSON (undefined for a 204), and throws an {@link ApiError} for a refusal. Without a Session
 * (401), it reloads the document (ADR 0008), whose load signs in at the top
 * level or silently, as any page's does, and never settles.
 *
 * Mutations pass `init`: a `method`, and a JSON `body`.
 */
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
  // No Content, as a DELETE answers: nothing to read.
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
