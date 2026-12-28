// Files' Tools for tests: run as a User, over a test database, as the
// endpoints would run them for that request.
import { fakeAsker } from "@poc/fga/testing";
import { toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { slug } from "../lib/slug.ts";
import { filesTools } from "../tools/index.ts";
import { filesDataOf, type FilesDataOptions, memberGrants } from "./data.ts";
import type { TestStorage } from "./storage.ts";

/**
 * Files' Tools as `options` says who, who may use them: a member of the UK
 * Payroll Team's unless given.
 */
export const filesToolsAs = (
  db: Kysely<DB>,
  storage: TestStorage,
  {
    grants = memberGrants("UK Payroll Team"),
    unavailable = false,
    ...options
  }: FilesDataOptions = {},
) =>
  toolsAs({
    slug,
    tools: filesTools,
    asker: fakeAsker(
      { "app:files": ["can_view", "can_use_tools"] },
      { unavailable },
    ),
    context: {
      files: filesDataOf(db, storage, { grants, unavailable, ...options }),
    },
  });

/** `tools`' answer from the Tool `name`, failing the case for any other. */
export async function resultOf<Result>(
  tools: ReturnType<typeof filesToolsAs>,
  name: string,
  input: Record<string, unknown> = {},
): Promise<Result & { bytes: number }> {
  const ran = await tools.run(name, input);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Result), bytes: ran.bytes };
}
