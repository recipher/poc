import { describe, expect, it } from "vitest";

import {
  type StoreAdmin,
  type Tuple,
  grantAdministrators,
  resetStore,
  setUpModel,
  setUpStore,
} from "./stores.ts";

const dsl = `model
  schema 1.1

type user

type platform
  relations
    define administrator: [user]

type app
  relations
    define platform: [platform]
    define account_app: [app]
`;

const fixedTuples: Tuple[] = [
  { user: "platform:poc", relation: "platform", object: "app:worker" },
  { user: "platform:poc", relation: "platform", object: "app:account" },
  { user: "platform:poc", relation: "platform", object: "app:access" },
  { user: "platform:poc", relation: "platform", object: "app:service" },
  { user: "platform:poc", relation: "platform", object: "app:holidays" },
  { user: "app:account", relation: "account_app", object: "app:worker" },
];

function administrator(email: string): Tuple {
  return {
    user: `user:${email}`,
    relation: "administrator",
    object: "platform:poc",
  };
}

const key = ({ user, relation, object }: Tuple) =>
  `${object}#${relation}@${user}`;

/** An OpenFGA in memory: its stores, their models and tuples, and its calls. */
function fakeOpenFga() {
  const stores: {
    id: string;
    name: string;
    models: { id: string; dsl: string }[];
    tuples: Map<string, Tuple>;
  }[] = [];
  const calls: string[] = [];
  const writeSizes: number[] = [];
  let next = 0;

  function store(id: string) {
    const found = stores.find((each) => each.id === id);
    if (!found) throw new Error(`No store ${id}`);
    return found;
  }

  const admin: StoreAdmin = {
    async listStores() {
      return stores.map(({ id, name }) => ({ id, name }));
    },
    async createStore(name) {
      calls.push(`createStore ${name}`);
      const id = `store-${++next}`;
      stores.push({ id, name, models: [], tuples: new Map() });
      return id;
    },
    async latestModel(storeId) {
      return store(storeId).models.at(-1);
    },
    async writeModel(storeId, model) {
      calls.push(`writeModel ${storeId}`);
      const id = `model-${++next}`;
      store(storeId).models.push({ id, dsl: model });
      return id;
    },
    async read(storeId, filter) {
      return [...store(storeId).tuples.values()].filter(
        (tuple) =>
          !filter ||
          (tuple.object === filter.object &&
            tuple.relation === filter.relation),
      );
    },
    async write(storeId, { writes = [], deletes = [] }) {
      writeSizes.push(writes.length + deletes.length);
      const { tuples } = store(storeId);
      for (const tuple of deletes) tuples.delete(key(tuple));
      for (const tuple of writes) tuples.set(key(tuple), tuple);
    },
  };

  return {
    admin,
    calls,
    writeSizes,
    tuples: (storeId: string) => [...store(storeId).tuples.values()],
    storeNamed: (name: string) => stores.find((each) => each.name === name),
  };
}

describe("setUpStore", () => {
  it("creates a missing store, writes the model and the fixed tuples", async () => {
    const fga = fakeOpenFga();

    const ids = await setUpStore(fga.admin, { name: "dev", dsl, fixedTuples });

    const store = fga.storeNamed("dev");
    expect(ids).toEqual({
      storeId: store?.id,
      modelId: store?.models[0]?.id,
    });
    expect(fga.tuples(ids.storeId)).toEqual(
      expect.arrayContaining(fixedTuples),
    );
    expect(fga.tuples(ids.storeId)).toHaveLength(fixedTuples.length);
  });

  it("changes nothing when run again", async () => {
    const fga = fakeOpenFga();
    const first = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
    });
    fga.calls.length = 0;

    const second = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
    });

    expect(second).toEqual(first);
    expect(fga.calls).toEqual([]);
    expect(fga.tuples(second.storeId)).toHaveLength(fixedTuples.length);
  });

  it("finds its own store by name among others", async () => {
    const fga = fakeOpenFga();
    const e2e = await setUpStore(fga.admin, {
      name: "e2e",
      dsl,
      fixedTuples,
    });
    const dev = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
    });

    expect(dev.storeId).not.toBe(e2e.storeId);
    expect(
      (await setUpStore(fga.admin, { name: "e2e", dsl, fixedTuples })).storeId,
    ).toBe(e2e.storeId);
  });

  it("writes the model again only when it changed", async () => {
    const fga = fakeOpenFga();
    const first = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
    });
    const changed = `${dsl}
type account
  relations
    define owner: [user]
`;

    const second = await setUpStore(fga.admin, {
      name: "dev",
      dsl: changed,
      fixedTuples,
    });

    expect(second.storeId).toBe(first.storeId);
    expect(second.modelId).not.toBe(first.modelId);
    expect(fga.storeNamed("dev")?.models.at(-1)?.dsl).toBe(changed);
  });

  it("treats a model that differs only in comments and spacing as unchanged", async () => {
    const fga = fakeOpenFga();
    const first = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
    });

    const second = await setUpStore(fga.admin, {
      name: "dev",
      dsl: `# The model.\n${dsl}\n\n`,
      fixedTuples,
    });

    expect(second.modelId).toBe(first.modelId);
  });

  it("treats a model with its relations in another order as unchanged, as OpenFGA gives them back sorted", async () => {
    const fga = fakeOpenFga();
    const first = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
    });

    const second = await setUpStore(fga.admin, {
      name: "dev",
      dsl: dsl.replace(
        "    define platform: [platform]\n    define account_app: [app]",
        "    define account_app: [app]\n    define platform: [platform]",
      ),
      fixedTuples,
    });

    expect(second.modelId).toBe(first.modelId);
  });

  it("makes the given Administrators, and removes any no longer given", async () => {
    const fga = fakeOpenFga();
    await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
      administrators: ["ada@example.com", "bob@example.com"],
    });

    const { storeId } = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
      administrators: ["bob@example.com", "cat@example.com"],
    });

    const administrators = fga
      .tuples(storeId)
      .filter(({ relation }) => relation === "administrator");
    expect(administrators).toEqual(
      expect.arrayContaining([
        administrator("bob@example.com"),
        administrator("cat@example.com"),
      ]),
    );
    expect(administrators).toHaveLength(2);
  });

  it("knows an Administrator by their lowercased email", async () => {
    const fga = fakeOpenFga();

    const { storeId } = await setUpStore(fga.admin, {
      name: "dev",
      dsl,
      fixedTuples,
      administrators: [" Ada@Example.com "],
    });

    expect(fga.tuples(storeId)).toContainEqual(
      administrator("ada@example.com"),
    );
  });

  it("refuses an Administrator whose email has # or :", async () => {
    const fga = fakeOpenFga();

    await expect(
      setUpStore(fga.admin, {
        name: "dev",
        dsl,
        fixedTuples,
        administrators: ["a#b@example.com"],
      }),
    ).rejects.toThrow("a#b@example.com");
  });

  it("leaves the Administrators alone when given none to sync", async () => {
    const fga = fakeOpenFga();
    await setUpStore(fga.admin, {
      name: "e2e",
      dsl,
      fixedTuples,
      administrators: ["ada@example.com"],
    });

    const { storeId } = await setUpStore(fga.admin, {
      name: "e2e",
      dsl,
      fixedTuples,
    });

    expect(fga.tuples(storeId)).toContainEqual(
      administrator("ada@example.com"),
    );
  });
});

describe("resetStore", () => {
  it("deletes every tuple, 40 at a time, then rewrites the fixed tuples and the Administrators", async () => {
    const fga = fakeOpenFga();
    const { storeId } = await setUpStore(fga.admin, {
      name: "e2e",
      dsl,
      fixedTuples,
      administrators: ["bob@example.com"],
    });
    const owners = Array.from({ length: 95 }, (_, i) => ({
      user: `user:owner-${i}@example.com`,
      relation: "owner",
      object: `account:${i}`,
    }));
    await fga.admin.write(storeId, { writes: owners });
    fga.writeSizes.length = 0;

    await resetStore(fga.admin, storeId, {
      fixedTuples,
      administrators: ["alice@example.com"],
    });

    const tuples = fga.tuples(storeId);
    expect(tuples).toEqual(
      expect.arrayContaining([
        ...fixedTuples,
        administrator("alice@example.com"),
      ]),
    );
    expect(tuples).toHaveLength(fixedTuples.length + 1);
    expect(Math.max(...fga.writeSizes)).toBe(40);
  });
});

describe("setUpModel", () => {
  it("writes the model and the fixed tuples to a store made by hand", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");

    const modelId = await setUpModel(fga.admin, storeId, { dsl, fixedTuples });

    expect(modelId).toBe(fga.storeNamed("qa")?.models[0]?.id);
    expect(fga.tuples(storeId)).toEqual(expect.arrayContaining(fixedTuples));
    expect(fga.tuples(storeId)).toHaveLength(fixedTuples.length);
  });

  it("keeps the store's latest model, and its id, when the model is unchanged", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");
    const first = await setUpModel(fga.admin, storeId, { dsl, fixedTuples });
    fga.calls.length = 0;

    const second = await setUpModel(fga.admin, storeId, {
      dsl: `# A comment\n${dsl}`,
      fixedTuples,
    });

    expect(second).toBe(first);
    expect(fga.calls).toEqual([]);
  });

  it("writes a new model when it changed, giving its id", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");
    const first = await setUpModel(fga.admin, storeId, { dsl, fixedTuples });

    const second = await setUpModel(fga.admin, storeId, {
      dsl: `${dsl}
type account
  relations
    define owner: [user]
`,
      fixedTuples,
    });

    expect(second).not.toBe(first);
    expect(second).toBe(fga.storeNamed("qa")?.models.at(-1)?.id);
  });

  it("leaves other tuples alone", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");
    await fga.admin.write(storeId, {
      writes: [administrator("ada@example.com")],
    });

    await setUpModel(fga.admin, storeId, { dsl, fixedTuples });

    expect(fga.tuples(storeId)).toContainEqual(
      administrator("ada@example.com"),
    );
  });
});

describe("grantAdministrators", () => {
  it("makes each email an Administrator, lowercased, keeping the others", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");
    await fga.admin.write(storeId, {
      writes: [administrator("bob@example.com")],
    });

    await grantAdministrators(fga.admin, storeId, [
      " Ada@Example.com ",
      "cat@example.com",
    ]);

    expect(fga.tuples(storeId)).toEqual([
      administrator("bob@example.com"),
      administrator("ada@example.com"),
      administrator("cat@example.com"),
    ]);
  });

  it("changes nothing for an Administrator already made", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");
    await grantAdministrators(fga.admin, storeId, ["ada@example.com"]);

    await grantAdministrators(fga.admin, storeId, ["ADA@example.com"]);

    expect(fga.tuples(storeId)).toEqual([administrator("ada@example.com")]);
  });

  it("refuses every email, writing none, if any has # or :", async () => {
    const fga = fakeOpenFga();
    const storeId = await fga.admin.createStore("qa");

    await expect(
      grantAdministrators(fga.admin, storeId, [
        "ada@example.com",
        "a:b@example.com",
      ]),
    ).rejects.toThrow("a:b@example.com");
    expect(fga.tuples(storeId)).toEqual([]);
  });
});
