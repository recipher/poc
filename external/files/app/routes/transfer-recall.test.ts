// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { recallPath } from "../lib/recalling";
import { filesDataOf, sent } from "../test/data";
import { contextOf } from "../test/render";
import { testStorage } from "../test/storage";
import { action, loader } from "./transfer-recall";

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);
const id = await sent(files);

const why = { side: "operations_team", reason: "wrong_file" };

/** What the route answers to `body` about the Transfer `transferId`. */
const post = (
  body: unknown,
  { transferId = id, type = "application/json" } = {},
) =>
  action({
    params: { transferId },
    request: new Request(`http://localhost:3000${recallPath(transferId)}`, {
      method: "POST",
      headers: { "Content-Type": type },
      body: JSON.stringify(body),
    }),
    context: contextOf({ db, storage }),
  } as never);

const refused = (status: number) => ({ init: { status } });

it("takes JSON alone, a known reason and a short note", async () => {
  await expect(post(why, { type: "text/plain" })).rejects.toMatchObject(
    refused(415),
  );
  for (const body of [
    { side: "operations_team" },
    { ...why, reason: "because" },
    { ...why, side: "both" },
    { ...why, note: "a".repeat(1001) },
  ]) {
    await expect(post(body)).rejects.toMatchObject(refused(400));
  }
  await expect(post(why, { transferId: "nothing" })).rejects.toMatchObject(
    refused(404),
  );
  expect((await files.readTransfer(id))!.status).toBe("checking");
});

it("recalls it, and says why not the next time", async () => {
  expect(await post({ ...why, side: "counterparty" })).toEqual({
    failure: "notPermitted",
  });
  expect(await post(why)).toEqual({ failure: undefined });
  expect(await post(why)).toEqual({ failure: "finished" });
});

it("has nothing to read", () => {
  expect(loader).toThrow();
});
