/** As much of a Lambda function URL's event as the gateway reads. */
export interface FunctionUrlEvent {
  rawPath: string;
  rawQueryString: string;
  headers: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
  requestContext: { http: { method: string } };
}

export interface FunctionUrlResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * Serves `answer` as a Lambda behind a function URL. Its requests are at
 * `origin`, the public one, since CloudFront hands Lambda its own host. An
 * answer is sent whole, not streamed.
 */
export function functionUrlHandler(
  origin: string,
  answer: (request: Request) => Promise<Response>,
): (event: FunctionUrlEvent) => Promise<FunctionUrlResult> {
  return async ({
    rawPath,
    rawQueryString,
    headers,
    body,
    isBase64Encoded,
    requestContext,
  }) => {
    const { method } = requestContext.http;
    const query = rawQueryString && `?${rawQueryString}`;
    // `Request` won't take a body with either, whatever a caller sent.
    const bodiless = method === "GET" || method === "HEAD";
    const response = await answer(
      new Request(`${origin}${rawPath}${query}`, {
        method,
        headers: Object.entries(headers).filter(
          (header): header is [string, string] => header[1] !== undefined,
        ),
        body: bodiless
          ? undefined
          : Buffer.from(body ?? "", isBase64Encoded ? "base64" : "utf8"),
      }),
    );
    return {
      statusCode: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    };
  };
}
