// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { listCache } from "@poc/fga/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { emailChanged } from "../test/events.ts";
import { recordUse } from "./people.server.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();

const person = (id: string) =>
  db
    .selectFrom("people")
    .select(["name", "email"])
    .where("id", "=", id)
    .executeTakeFirst();

/** `Email changed` of `userId`, confirmed at `hour` o'clock. */
const moved = (userId: string, from: string, to: string, hour: number) =>
  emailChanged({ userId, from, to, at: `2026-12-05T${hour}:00:00.000Z` });

describe("A person who uses Files", () => {
  it("is kept with their name and email now, which follow them", async () => {
    const id = "auth0|follows";
    await recordUse(db, { id, name: "Ann Lee", email: "Ann@Example.com" });
    expect(await person(id)).toEqual({
      name: "Ann Lee",
      email: "ann@example.com",
    });

    await recordUse(db, { id, name: "Ann Reid", email: "reid@example.com" });
    expect(await person(id)).toEqual({
      name: "Ann Reid",
      email: "reid@example.com",
    });
  });

  it("moves to their new email on Email changed", async () => {
    const id = "auth0|moves";
    await recordUse(db, { id, name: "Mo", email: "mo@old.test" });

    await receive(db, moved(id, "mo@old.test", "mo@new.test", 10));

    expect(await person(id)).toEqual({ name: "Mo", email: "mo@new.test" });
  });

  it("stays on the latest email when changes repeat or arrive out of order", async () => {
    const id = "auth0|order";
    await recordUse(db, { id, name: "Jo", email: "jo@one.test" });
    const first = moved(id, "jo@one.test", "jo@two.test", 10);
    const second = moved(id, "jo@two.test", "jo@three.test", 11);

    await receive(db, second);
    await receive(db, first);
    await receive(db, second);

    expect(await person(id)).toEqual({ name: "Jo", email: "jo@three.test" });
  });

  it("isn't put back on the old email by a Session from before the change", async () => {
    const id = "auth0|session";
    await recordUse(db, { id, name: "Sam", email: "sam@old.test" });
    await receive(db, moved(id, "sam@old.test", "sam@new.test", 10));

    await recordUse(db, { id, name: "Sam", email: "sam@old.test" });
    await recordUse(db, { id, name: "Samira", email: "sam@old.test" });

    expect(await person(id)).toEqual({ name: "Samira", email: "sam@new.test" });
  });

  it("may be moved back to an email they had before", async () => {
    const id = "auth0|back";
    await recordUse(db, { id, name: "Bo", email: "bo@one.test" });
    await receive(db, moved(id, "bo@one.test", "bo@two.test", 10));
    await receive(db, moved(id, "bo@two.test", "bo@one.test", 11));

    await recordUse(db, { id, name: "Bo", email: "bo@one.test" });

    expect(await person(id)).toEqual({ name: "Bo", email: "bo@one.test" });
  });

  it("is kept once, though their first requests come together", async () => {
    const user = { id: "auth0|together", name: "Kit", email: "kit@one.test" };

    await Promise.all([1, 2, 3].map(() => recordUse(db, user)));

    expect(await person(user.id)).toEqual({ name: "Kit", email: user.email });
  });
});

describe("Email changed", () => {
  it("adds no one who hasn't used Files", async () => {
    await receive(db, moved("auth0|never", "a@old.test", "a@new.test", 10));

    expect(await person("auth0|never")).toBeUndefined();
  });

  it("clears the cached lists of both emails", async () => {
    const cache = listCache<DB>(db);
    const key = (email: string) => ({
      email,
      relation: "can_exchange_files",
      type: "worker",
    });
    for (const email of ["c@old.test", "c@new.test"]) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: new Date() });
    }

    await receive(db, moved("auth0|cached", "c@old.test", "c@new.test", 10));

    for (const email of ["c@old.test", "c@new.test"]) {
      expect((await cache.get(key(email)))?.fetchedAt).toEqual(new Date(0));
    }
  });
});
