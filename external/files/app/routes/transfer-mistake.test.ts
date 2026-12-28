// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { mistakePath } from "../lib/mistakes";
import { available } from "../test/checked";
import { filesDataOf } from "../test/data";
import { contextOf } from "../test/render";
import { testStorage } from "../test/storage";
import { action, loader } from "./transfer-mistake";

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);
const { id } = await available(db, storage);

const side = "operations_team";
const why = { act: "mistake", side, reason: "wrong_file" };

/** What the route answers to `body` about the Transfer `transferId`. */
const post = (
  body: unknown,
  { transferId = id, type = "application/json" } = {},
) =>
  action({
    params: { transferId },
    request: new Request(`http://localhost:3000${mistakePath(transferId)}`, {
      method: "POST",
      headers: { "Content-Type": type },
      body: JSON.stringify(body),
    }),
    context: contextOf({ db, storage }),
  } as never);

const refused = (status: number) => ({ init: { status } });

it("takes JSON alone, and all that each thing needs", async () => {
  await expect(post(why, { type: "text/plain" })).rejects.toMatchObject(
    refused(415),
  );
  for (const body of [
    { side },
    { side, act: "sorry" },
    { act: "report" },
    { act: "right", side: "both" },
    { act: "mistake", side },
    // Which is no mistake.
    { ...why, reason: "no_longer_needed" },
    { ...why, note: "a".repeat(1001) },
    { act: "cannotConfirm", side },
    { act: "cannotConfirm", side, note: "  " },
    { act: "settle", personId: "auth0|x" },
    { act: "settle", personId: "auth0|x", note: "  " },
    { act: "settle", note: "Phoned her" },
  ]) {
    await expect(post(body)).rejects.toMatchObject(refused(400));
  }
  await expect(post(why, { transferId: "nothing" })).rejects.toMatchObject(
    refused(404),
  );
  expect((await files.readTransfer(id))!.status).toBe("available");
});

it("does it, and says why not the next time", async () => {
  expect(await post({ act: "right", side })).toEqual({
    failure: "notReported",
  });
  expect(await post(why)).toEqual({ failure: undefined });
  expect(await post(why)).toEqual({ failure: "alreadyMistake" });
  expect(await post({ act: "deleted", side })).toEqual({
    failure: "notPermitted",
  });
});

it("has nothing to read", () => {
  expect(loader).toThrow();
});
