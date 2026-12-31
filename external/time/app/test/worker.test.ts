import { expect, it } from "vitest";

import { worker } from "./worker.ts";

it("finds a seeded Worker by name", () => {
  expect(worker("Sanne Visser")).toMatchObject({
    id: "01KE5Q8600QHD3G5NVDNREMKPT",
    name: "Sanne Visser",
    email: "sannevisser@recipher.co.uk",
  });
});

it("throws an error naming a Worker the seed doesn't have", () => {
  expect(() => worker("Sanne Viser")).toThrow("Sanne Viser");
});
