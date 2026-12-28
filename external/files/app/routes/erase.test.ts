// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { eraseFileRequestTitlePath, eraseTransferPath } from "../lib/erasing";
import { asked, filesDataOf, oliver, sent } from "../test/data";
import { contextOf } from "../test/render";
import { testStorage } from "../test/storage";
import * as fileRequestErase from "./file-request-erase";
import * as transferErase from "./transfer-erase";

const db = await testDb<DB>();
const erasure = await testDb<DB>({ role: "files_erasure" });
const storage = await testStorage();
const files = filesDataOf(db, storage);
const transferId = await sent(files);
const fileRequestId = await asked(files, {
  ...oliver,
  title: "Hours",
  kinds: ["payroll_input"],
  dueOn: null,
});

const context = contextOf({
  db,
  erasure,
  storage,
  grants: administratorGrants(),
});
const requestTo = (path: string, body: unknown, type = "application/json") =>
  new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "Content-Type": type },
    body: JSON.stringify(body),
  });

/** What each route answers, of the record `id`. */
const routes = {
  Transfer: {
    id: transferId,
    post: (id: string, body: unknown, type?: string) =>
      transferErase.action({
        params: { transferId: id },
        request: requestTo(eraseTransferPath(id), body, type),
        context,
      } as never),
    loader: transferErase.loader,
  },
  "File request": {
    id: fileRequestId,
    post: (id: string, body: unknown, type?: string) =>
      fileRequestErase.action({
        params: { fileRequestId: id },
        request: requestTo(eraseFileRequestTitlePath(id), body, type),
        context,
      } as never),
    loader: fileRequestErase.loader,
  },
};
const refused = (status: number) => ({ init: { status } });

it.each(Object.entries(routes))(
  "takes JSON alone, and a reason: a %s",
  async (_what, { id, post, loader }) => {
    await expect(
      post(id, { reason: "Asked to" }, "text/plain"),
    ).rejects.toMatchObject(refused(415));
    for (const body of [
      {},
      { reason: "" },
      { reason: "  " },
      { reason: "a".repeat(1001) },
    ]) {
      await expect(post(id, body)).rejects.toMatchObject(refused(400));
    }
    await expect(post("nothing", { reason: "Asked to" })).rejects.toMatchObject(
      refused(404),
    );
    expect(loader).toThrow(expect.objectContaining(refused(405)));
    expect((await files.readTransfer(transferId))!.status).toBe("checking");
  },
);

it("erases one, and says why not the next time", async () => {
  const { Transfer: transfer, "File request": request } = routes;
  const why = { reason: "Asked to" };
  expect(await transfer.post(transferId, why)).toEqual({ failure: undefined });
  expect(await transfer.post(transferId, why)).toEqual({
    failure: "alreadyErased",
  });
  expect(await request.post(fileRequestId, why)).toEqual({
    failure: "stillOpen",
  });
});
