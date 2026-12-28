// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  declared,
  put,
  testOrigin,
  testStorage,
  tagClean,
} from "../test/storage.ts";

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

describe("a download's link", () => {
  /** The key of a file that's in the bucket, tagged clean unless not. */
  async function stored({ clean = true } = {}) {
    const upload = await storage.signUpload(declared(contents, "csv"), alice);
    await put(upload, contents);
    const [file] = await storage.arrived([upload.receipt], alice);
    if (clean) await tagClean(storage.link, file!.key);
    return file!.key;
  }

  it("saves the file under its own name, never as a page", async () => {
    const link = await storage.signDownload({
      key: await stored(),
      name: "hours.csv",
    });
    const response = await fetch(link);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(contents);
    expect(response.headers.get("content-type")).toBe(
      "application/octet-stream",
    );
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="hours.csv"; filename*=UTF-8''hours.csv`,
    );
  });

  it.each([
    "Zoë’s (new) hours.csv",
    'a"; filename="b.exe".csv',
    "one\r\nSet-Cookie: x=y.csv",
    "100% 工资.csv",
  ])("keeps the name %j whole", async (name) => {
    const link = await storage.signDownload({ key: await stored(), name });
    const response = await fetch(link);
    await response.text();

    const [, ascii, full] =
      /^attachment; filename="([^"\\]*)"; filename\*=UTF-8''([\w.%~!-]*)$/.exec(
        response.headers.get("content-disposition")!,
      )!;
    expect(decodeURIComponent(full!)).toBe(name);
    expect(ascii).toMatch(/^[ -~]+\.csv$/);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it.each(["response-content-type", "response-content-disposition"])(
    "can't be given another %s",
    async (parameter) => {
      const link = new URL(
        await storage.signDownload({ key: await stored(), name: "hours.csv" }),
      );
      link.searchParams.set(parameter, "text/html");

      expect((await fetch(link)).status).toBe(403);
    },
  );

  it("lasts 60 seconds", async () => {
    const key = await stored();
    vi.useFakeTimers({ now: Date.now() - 62_000, toFake: ["Date"] });
    const link = await storage.signDownload({ key, name: "hours.csv" });
    vi.useRealTimers();

    expect(new URL(link).searchParams.get("X-Amz-Expires")).toBe("60");
    expect((await fetch(link)).status).toBe(403);
  });

  it("opens nothing that hasn't been found clean", async () => {
    const link = await storage.signDownload({
      key: await stored({ clean: false }),
      name: "hours.csv",
    });

    expect((await fetch(link)).status).toBe(403);
  });
});
