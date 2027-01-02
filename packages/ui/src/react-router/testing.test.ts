import { data, isRouteErrorResponse } from "react-router";
import { describe, expect, it } from "vitest";

import { withServer } from "./testing";

interface ClientArgs {
  serverAction: () => Promise<unknown>;
}

/** What a `clientAction` gets from a fetch `server` answers. */
async function fetched(server: (args: unknown) => unknown) {
  let answer: unknown;
  await withServer(async ({ serverAction }: ClientArgs) => {
    answer = await serverAction();
  }, server)({ params: { id: "ana" } });
  return answer;
}

describe("withServer", () => {
  it("gives the server action the route's args, and its plain answer back", async () => {
    expect(await fetched((args) => ({ saved: args }))).toEqual({
      saved: { params: { id: "ana" } },
    });
  });

  it("unwraps a data() the server returns", async () => {
    expect(
      await fetched(() => data({ invalid: "name" }, { status: 400 })),
    ).toEqual({ invalid: "name" });
  });

  it("turns a data() the server throws into an error response", async () => {
    const error = await fetched(() => {
      throw data("No", { status: 403, statusText: "Not permitted" });
    }).catch((thrown: unknown) => thrown);

    expect(isRouteErrorResponse(error)).toBe(true);
    expect(error).toMatchObject({
      status: 403,
      statusText: "Not permitted",
      data: "No",
    });
  });

  it("leaves a plain error as it is", async () => {
    const error = new TypeError("Failed to fetch");
    await expect(
      fetched(() => {
        throw error;
      }),
    ).rejects.toBe(error);
  });

  it("keeps the server's status on what the route returns, so a refusal reloads nothing", async () => {
    const refuse = () => data({ invalid: "name" }, { status: 400 });
    const passOn = ({ serverAction }: ClientArgs) => serverAction();

    expect(await withServer(passOn, refuse)({})).toEqual(refuse());
    expect(await withServer(passOn, () => "saved")({})).toBe("saved");
  });

  it("leaves the status a route gives its own answer", async () => {
    const unsaved = data({ unsaved: true }, { status: 500 });
    const fail = async ({ serverAction }: ClientArgs) => {
      await serverAction().catch(() => undefined);
      return unsaved;
    };

    expect(
      await withServer(fail, () => {
        throw data(null, { status: 403 });
      })({}),
    ).toBe(unsaved);
  });
});
