import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { fixture } from "../../test/fixture.ts";
import { generateTypes } from "./types.ts";

const dir = await mkdtemp(join(tmpdir(), "poc-db-types-"));
afterAll(() => rm(dir, { recursive: true }));

const options = {
  migrations: fixture.migrations,
  outFile: join(dir, "types.ts"),
  columns: { "things.name": "ThingName" },
  imports: { ThingName: "./values.ts#ThingName" },
};

// Each call starts a PGlite, which takes seconds on a busy machine.
describe("generateTypes", { timeout: 60_000 }, () => {
  it("writes camelCase types from the migrations, with the overrides", async () => {
    await generateTypes(options);

    const types = await readFile(options.outFile, "utf8");
    expect(types).toContain(`import type { ThingName } from "./values.ts";`);
    expect(types).toMatch(/interface Things \{[^}]*madeOn: string;/);
    expect(types).toMatch(/interface Things \{[^}]*name: ThingName;/);
    expect(types).toMatch(/interface DB \{\s*things: Things;\s*\}/);
  });

  it("verifies the committed types, failing when they've drifted", async () => {
    await generateTypes(options);
    await expect(
      generateTypes({ ...options, verify: true }),
    ).resolves.toBeUndefined();

    await writeFile(options.outFile, "export interface DB {}\n");
    await expect(generateTypes({ ...options, verify: true })).rejects.toThrow(
      /npm run db:types/,
    );
  });
});
