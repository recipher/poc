import { describe, expect, it } from "vitest";

import { administratorArgs, deployLink } from "./administrator.ts";

describe("administratorArgs", () => {
  it("reads the stage and the emails", () => {
    expect(
      administratorArgs([
        "--stage",
        "qa",
        "ada@example.com",
        "bob@example.com",
      ]),
    ).toEqual({ stage: "qa", emails: ["ada@example.com", "bob@example.com"] });
  });

  it("reads the stage given as --stage=<stage>, anywhere", () => {
    expect(administratorArgs(["ada@example.com", "--stage=qa"])).toEqual({
      stage: "qa",
      emails: ["ada@example.com"],
    });
  });

  it("refuses no stage", () => {
    expect(() => administratorArgs(["ada@example.com"])).toThrow("--stage");
  });

  it("refuses no emails", () => {
    expect(() => administratorArgs(["--stage", "qa"])).toThrow("email");
  });

  it("refuses an email with # or :, before anything is written", () => {
    expect(() =>
      administratorArgs([
        "--stage",
        "qa",
        "ada@example.com",
        "a#b@example.com",
      ]),
    ).toThrow("a#b@example.com");
  });
});

describe("deployLink", () => {
  const link = {
    apiUrl: "https://api.eu1.fga.dev",
    storeId: "store",
    credentials: {
      issuer: "auth.fga.dev",
      clientId: "id",
      clientSecret: "secret",
    },
  };

  it("reads the FgaDeploy link sst shell gives", () => {
    expect(
      deployLink(
        {
          SST_RESOURCE_FgaDeploy: JSON.stringify({
            ...link,
            type: "sst.sst.Linkable",
          }),
        },
        "qa",
      ),
    ).toEqual(link);
  });

  it("says the stage has no FGA without it", () => {
    expect(() => deployLink({}, "dev")).toThrow(
      "The dev stage has no FgaDeploy link",
    );
  });
});
