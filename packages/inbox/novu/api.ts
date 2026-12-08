// Calling Novu's HTTP API as one environment, with plain `fetch`: no SDK, so
// nothing retries behind our back, and `node` runs it directly for
// `novu:dev`. Every refusal throws.

/** A Novu environment, by its API's URL and its secret key. */
export interface NovuEnvironment {
  apiUrl: string;
  secretKey: string;
}

/** A failed call to Novu's API, with its status. */
export class NovuApiError extends Error {
  readonly status: number;
  constructor(method: string, path: string, status: number, body: string) {
    super(`Novu answered ${method} ${path} with ${status}: ${body}`);
    this.name = "NovuApiError";
    this.status = status;
  }
}

/** How long a call may take, well inside a subscriber's 30 s. */
const timeout = 10_000;

/**
 * Calls Novu's API as the environment, unwrapping its `{ data }`
 * (`undefined` for a 204, which has none). Any
 * answer but a 2xx throws a `NovuApiError`, 429 included, whatever its
 * `Retry-After`; a network failure or a call over 10 s throws as `fetch`
 * does.
 */
export async function call<T>(
  { apiUrl, secretKey }: NovuEnvironment,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(new URL(path, apiUrl), {
    method,
    headers: {
      Authorization: `ApiKey ${secretKey}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    throw new NovuApiError(
      method,
      path,
      response.status,
      await response.text(),
    );
  }
  // A 204 (a delete) has no body.
  if (response.status === 204) return undefined as T;
  return ((await response.json()) as { data: T }).data;
}
