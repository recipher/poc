// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { declared, put, testOrigin, testStorage } from "../test/storage.ts";

const storage = await testStorage();

const alice = "auth0|alice";
const contents = "%PDF-1.7 a made-up payslip";

afterEach(() => {
  vi.useRealTimers();
});

describe("an upload's link", () => {
  it("takes the file it was signed for, once", async () => {
    const upload = await storage.signUpload(declared(contents), alice);

    expect(await put(upload, contents)).toBe(200);
    expect(await put(upload, contents)).toBe(412);
  });

  it("refuses other contents of the same size", async () => {
    const upload = await storage.signUpload(declared(contents), alice);

    expect(await put(upload, contents.toUpperCase())).toBe(400);
    expect(await storage.arrived([upload.receipt], alice)).toEqual([undefined]);
  });

  it.each([
    ["size", {}, `${contents} and more`],
    ["type", { "content-type": "text/html" }, contents],
    ["checksum", { "x-amz-checksum-sha256": declared("x").sha256 }, contents],
    ["leave to write twice", { "if-none-match": "" }, contents],
  ])("refuses another %s", async (_, headers, body) => {
    const upload = await storage.signUpload(declared(contents), alice);

    expect(
      await put(
        { ...upload, headers: { ...upload.headers, ...headers } },
        body,
      ),
    ).toBe(403);
  });

  it("is under a random key", async () => {
    const urls = await Promise.all(
      [1, 2].map(() => storage.signUpload(declared(contents), alice)),
    );
    const keys = urls.map(({ url }) => new URL(url).pathname.split("/").at(-1));

    expect(keys[0]).toMatch(/^[\w-]{43}$/);
    expect(keys[1]).not.toEqual(keys[0]);
  });

  it("can be used from Files' own pages alone", async () => {
    const { url } = await storage.signUpload(declared(contents), alice);
    const allowed = async (origin: string) => {
      const response = await fetch(url, {
        method: "OPTIONS",
        headers: {
          origin,
          "access-control-request-method": "PUT",
          "access-control-request-headers":
            "content-type,if-none-match,x-amz-checksum-sha256",
        },
      });
      return response.headers.get("access-control-allow-origin");
    };

    expect(await allowed(testOrigin)).toBe(testOrigin);
    expect(await allowed("https://evil.example")).toBeNull();
  });
});

describe("what has arrived", () => {
  it("is each uploaded file, as it was signed for", async () => {
    const here = await storage.signUpload(declared(contents, "csv"), alice);
    const missing = await storage.signUpload(declared(contents), alice);
    await put(here, contents);

    expect(
      await storage.arrived([here.receipt, missing.receipt], alice),
    ).toEqual([
      { ...declared(contents, "csv"), key: expect.any(String) },
      undefined,
    ]);
  });

  it("is only for whoever the link was signed for", async () => {
    const upload = await storage.signUpload(declared(contents), alice);
    await put(upload, contents);

    expect(await storage.arrived([upload.receipt], "auth0|bob")).toEqual([
      undefined,
    ]);
  });

  it("never goes by an altered receipt", async () => {
    const upload = await storage.signUpload(declared(contents), alice);
    await put(upload, contents);
    const [body, seal] = upload.receipt.split(".");
    const claim = JSON.parse(Buffer.from(body!, "base64url").toString());
    const altered = Buffer.from(
      JSON.stringify({ ...claim, format: "png" }),
    ).toString("base64url");

    expect(
      await storage.arrived([`${altered}.${seal}`, "nonsense", ""], alice),
    ).toEqual([undefined, undefined, undefined]);
  });

  it("is forgotten after 12 hours", async () => {
    const upload = await storage.signUpload(declared(contents), alice);
    await put(upload, contents);

    vi.useFakeTimers({
      now: Date.now() + 12 * 60 * 60 * 1000 + 1000,
      toFake: ["Date"],
    });

    expect(await storage.arrived([upload.receipt], alice)).toEqual([undefined]);
  });
});
