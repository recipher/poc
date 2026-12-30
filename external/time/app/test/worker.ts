import { seededWorkers } from "../../db/seeded-workers.ts";

/** The seeded Worker called `name`, exactly as the seed spells it. */
export function worker(name: string): (typeof seededWorkers)[number] {
  const found = seededWorkers.find((worker) => worker.name === name);
  if (!found) throw new Error(`No seeded Worker is called ${name}`);
  return found;
}
