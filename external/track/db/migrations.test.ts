// @vitest-environment node
import { readdir } from "node:fs/promises";
import { expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});
