// `StoreAdmin` over OpenFGA's SDK: for the local OpenFGA, which needs no
// credentials, and for a stage's Auth0 FGA store, as its `deploy` client.

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
  OpenFgaClient,
} from "@openfga/sdk";
import { transformer } from "@openfga/syntax-transformer";

import { clientCredentials, type FgaLink } from "../client.ts";
import type { StoreAdmin, Tuple } from "./stores.ts";

/** Every page of a paginated call, followed by its continuation token. */
async function allPages<T>(
  page: (
    continuationToken: string | undefined,
  ) => Promise<{ items: T[]; continuationToken?: string }>,
): Promise<T[]> {
  const all: T[] = [];
  let token: string | undefined;
  do {
    const { items, continuationToken } = await page(token);
    all.push(...items);
    token = continuationToken || undefined;
  } while (token);
  return all;
}

/**
 * A `StoreAdmin` for the OpenFGA at `apiUrl`, as the client whose
 * `credentials` are given, if any. Auth0 FGA's clients belong to one store,
 * so with credentials only that store's calls work, not `listStores` or
 * `createStore`.
 */
export function openFgaAdmin(
  apiUrl: string,
  credentials?: FgaLink["credentials"],
): StoreAdmin {
  const configuration = {
    apiUrl,
    credentials: clientCredentials(apiUrl, credentials),
  };
  const client = new OpenFgaClient(configuration);
  // A client for one store, since some calls take no store id of their own.
  const forStore = (storeId: string) =>
    new OpenFgaClient({ ...configuration, storeId });
  return {
    listStores: () =>
      allPages(async (continuationToken) => {
        const response = await client.listStores({ continuationToken });
        return {
          items: response.stores.map(({ id, name }) => ({ id, name })),
          continuationToken: response.continuation_token,
        };
      }),
    async createStore(name) {
      return (await client.createStore({ name })).id;
    },
    async latestModel(storeId) {
      const { authorization_model: model } =
        await forStore(storeId).readLatestAuthorizationModel();
      return (
        model && { id: model.id, dsl: transformer.transformJSONToDSL(model) }
      );
    },
    async writeModel(storeId, dsl) {
      const { authorization_model_id: id } =
        await client.writeAuthorizationModel(
          transformer.transformDSLToJSONObject(dsl),
          { storeId },
        );
      return id;
    },
    read: (storeId, filter) =>
      allPages(async (continuationToken) => {
        const response = await client.read(filter, {
          storeId,
          continuationToken,
        });
        return {
          items: response.tuples.map(
            ({ key: { user, relation, object } }): Tuple => ({
              user,
              relation,
              object,
            }),
          ),
          continuationToken: response.continuation_token,
        };
      }),
    async write(storeId, { writes, deletes }) {
      await client.write(
        { writes, deletes },
        {
          storeId,
          conflict: {
            onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
            onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
          },
        },
      );
    },
  };
}
