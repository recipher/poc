/**
 * Runs a role step again when it collides with one on another database:
 * roles and database grants live in catalogs every database shares. Its
 * transaction rolls back whole, so it's safe to run again. Each wait is
 * random, up to twice the last, so steps that collided don't collide again
 * in step: a dozen at once, as concurrent test runs make, all get through.
 */
export async function retryingRaces<T>(step: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step();
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !racedAnotherRoleStep(error)) throw error;
      const ceiling = Math.min(MAX_WAIT_MS, 25 * 2 ** attempt);
      await new Promise((resolve) =>
        setTimeout(resolve, Math.random() * ceiling),
      );
    }
  }
}

const MAX_ATTEMPTS = 12;
const MAX_WAIT_MS = 1000;

function racedAnotherRoleStep(error: unknown): boolean {
  const { code, message } = error as { code?: string; message?: string };
  return (
    code === "42710" || // duplicate_object: it created the role first
    code === "23505" || // unique_violation, the same, caught lower down
    (code === "XX000" && /concurrently/.test(message ?? ""))
  );
}
