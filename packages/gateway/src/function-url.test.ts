import { describe, expect, it } from "vitest";

import { functionUrlHandler } from "./function-url.ts";

const event = {
  rawPath: "/mcp",
  rawQueryString: "a=1&b=%20",
  headers: { host: "abc.lambda-url.eu-west-2.on.aws", accept: "text/plain" },
  requestContext: { http: { method: "POST" } },
};

describe("functionUrlHandler", () => {
  it("hands over the request at the public origin, and the answer back", async () => {
    const handler = functionUrlHandler("https://mcp.example.com", (request) =>
      request
        .text()
        .then(
          (body) =>
            new Response(
              `${request.method} ${request.url} ${request.headers.get("accept")} ${body}`,
              { status: 201, headers: { "x-test": "yes" } },
            ),
        ),
    );

    expect(await handler({ ...event, body: "héllo" })).toEqual({
      statusCode: 201,
      headers: { "content-type": "text/plain;charset=UTF-8", "x-test": "yes" },
      body: "POST https://mcp.example.com/mcp?a=1&b=%20 text/plain héllo",
    });
  });

  it("decodes a body Lambda encoded", async () => {
    const handler = functionUrlHandler(
      "https://mcp.example.com",
      async (request) => new Response(await request.text()),
    );

    const { body } = await handler({
      ...event,
      body: Buffer.from("héllo").toString("base64"),
      isBase64Encoded: true,
    });

    expect(body).toBe("héllo");
  });

  it("takes a GET, dropping any body", async () => {
    const handler = functionUrlHandler(
      "https://mcp.example.com",
      async (request) => new Response(request.url),
    );

    const { body } = await handler({
      rawPath: "/",
      rawQueryString: "",
      headers: {},
      body: "ignored",
      requestContext: { http: { method: "GET" } },
    });

    expect(body).toBe("https://mcp.example.com/");
  });
});
