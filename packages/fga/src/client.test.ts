// The reader and the writer can't be mixed up: `tsc` refuses a read
// through the writer, or a write through the reader (ADR 0034). The
// `@ts-expect-error` lines are the test: `npm run typecheck` fails if any
// of them compiles.

import { describe, expect, expectTypeOf, it } from "vitest";

import { administratorCheck, type CheckClient, fgaAsker } from "./asker.ts";
import {
  type FgaLink,
  type FgaReader,
  fgaReader,
  type FgaReaderLink,
  fgaReaderLink,
  type FgaWriteClient,
  fgaWriteClient,
  type FgaWriterLink,
  fgaWriterLink,
} from "./client.ts";
import { tupleWriter, type WriteClient, fgaWriter } from "./server/writer.ts";
import { fgaUserLister } from "./users.ts";

const link: FgaLink = {
  apiUrl: "http://localhost:8089",
  storeId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  modelId: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
};

const tuple = { user: "user:a@example.com", relation: "r", object: "o:1" };

describe("the links", () => {
  it("are told apart by the resource they're read from", () => {
    const resource = {
      Fga: link,
      FgaWriter: { ...link, storeId: "01ARZ3NDEKTSV4RRFFQ69G5FAX" },
    };
    expect(fgaReaderLink(resource)).toEqual(link);
    expect(fgaWriterLink(resource)?.storeId).toBe("01ARZ3NDEKTSV4RRFFQ69G5FAX");
    expectTypeOf(fgaReaderLink(resource)).toEqualTypeOf<
      FgaReaderLink | undefined
    >();
    expectTypeOf(fgaWriterLink(resource)).toEqualTypeOf<
      FgaWriterLink | undefined
    >();
  });

  it("are absent when the resource isn't linked", () => {
    expect(fgaReaderLink({})).toBeUndefined();
    expect(fgaWriterLink({ Fga: link })).toBeUndefined();
  });

  it("reads an External App's reader under its own name", () => {
    expect(fgaReaderLink({ HolidaysFga: link }, "HolidaysFga")).toEqual(link);
    // @ts-expect-error: the writer's link is never a reader's.
    fgaReaderLink({ FgaWriter: link }, "FgaWriter");
  });

  it("reads an External App's writer under its own name", () => {
    expect(
      fgaWriterLink({ EntitiesFgaWriter: link }, "EntitiesFgaWriter"),
    ).toEqual(link);
    // @ts-expect-error: a reader's link is never the writer's.
    fgaWriterLink({ EntitiesFga: link }, "EntitiesFga");
    // @ts-expect-error: nor the writer's a reader's.
    fgaReaderLink({ EntitiesFgaWriter: link }, "EntitiesFgaWriter");
  });

  it("aren't interchangeable", () => {
    const reader = fgaReaderLink({ Fga: link })!;
    const writer = fgaWriterLink({ FgaWriter: link })!;
    // @ts-expect-error: a bare link isn't a reader's.
    fgaReader(link);
    // @ts-expect-error: a bare link isn't a writer's.
    fgaWriteClient(link);
    // @ts-expect-error: the writer's link makes no reader.
    fgaReader(writer);
    // @ts-expect-error: the reader's link makes no writer.
    fgaWriteClient(reader);
    // @ts-expect-error: nor a drain's writer.
    fgaWriter(() => reader);
    expectTypeOf(fgaReader(reader)).toEqualTypeOf<FgaReader>();
    expectTypeOf(fgaWriteClient(writer)).toEqualTypeOf<FgaWriteClient>();
  });
});

describe("the clients", () => {
  const reader = fgaReader(fgaReaderLink({ Fga: link })!);
  const writer = fgaWriteClient(fgaWriterLink({ FgaWriter: link })!);

  it("the reader asks, and doesn't write", () => {
    expectTypeOf(reader).toExtend<CheckClient>();
    expectTypeOf(reader).not.toHaveProperty("write");
    expectTypeOf(reader).not.toHaveProperty("writeTuples");
    expectTypeOf(reader).not.toHaveProperty("deleteTuples");
    // Type-only: these never run.
    const never = () => {
      fgaAsker({ client: reader, email: "a@example.com" });
      administratorCheck(reader);
      fgaUserLister({ client: reader });
      void reader.read(tuple);
      void reader.listObjects({ user: tuple.user, relation: "r", type: "o" });
      // @ts-expect-error: the reader doesn't write.
      void reader.write({ writes: [tuple] });
      // @ts-expect-error: nor delete.
      void reader.deleteTuples([tuple]);
      // @ts-expect-error: nor stand in for a drain's write client.
      tupleWriter(reader);
    };
    expect(never).toBeTypeOf("function");
  });

  it("the reader knows its store's ListObjects cap: Auth0 FGA's with credentials, the local OpenFGA's without", () => {
    expect(reader.listObjectsCap).toBe(1000);
    const credentials = {
      issuer: "auth.fga.dev",
      clientId: "id",
      clientSecret: "secret",
    };
    expect(
      fgaReader(fgaReaderLink({ Fga: { ...link, credentials } })!)
        .listObjectsCap,
    ).toBe(10_000);
  });

  it("the writer writes, and doesn't read", () => {
    expectTypeOf(writer).toExtend<WriteClient>();
    expectTypeOf(writer).not.toHaveProperty("check");
    expectTypeOf(writer).not.toHaveProperty("batchCheck");
    expectTypeOf(writer).not.toHaveProperty("listObjects");
    expectTypeOf(writer).not.toHaveProperty("read");
    const never = () => {
      tupleWriter(writer);
      void writer.write({ writes: [tuple], deletes: [] });
      void writer.deleteTuples([tuple]);
      // @ts-expect-error: the writer doesn't ask.
      fgaAsker({ client: writer, email: "a@example.com" });
      // @ts-expect-error: nor check an Administrator.
      administratorCheck(writer);
      // @ts-expect-error: nor read.
      void writer.read(tuple);
      // @ts-expect-error: nor list Users.
      fgaUserLister({ client: writer });
      // @ts-expect-error: nor list.
      void writer.listObjects({ user: tuple.user, relation: "r", type: "o" });
    };
    expect(never).toBeTypeOf("function");
  });
});
