/**
 * Runs a role step again when it collides with one on another database:
 * roles and database grants live in catalogs every database shares. Its
 * transaction rolls back whole, so it's safe to run again.
 */
export async function retryingRaces<T>(step: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step();
    } catch (error) {
      if (attempt >= 5 || !racedAnotherRoleStep(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }
}

function racedAnotherRoleStep(error: unknown): boolean {
  const { code, message } = error as { code?: string; message?: string };
  return (
    code === "42710" || // duplicate_object: it created the role first
    code === "23505" || // unique_violation, the same, caught lower down
    (code === "XX000" && /concurrently/.test(message ?? ""))
  );
}
