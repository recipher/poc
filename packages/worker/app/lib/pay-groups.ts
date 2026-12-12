/** What decides which Legal Entities may pay a Worker: where, and for whom. */
export interface WorkerPlace {
  country: string;
  accountId: string | null;
}

/**
 * Whether a Legal Entity may pay a Worker (ADR 0061): it's registered in
 * the Worker's Country (the Country alone, not its Region), and it's either
 * an Internal Legal Entity (no `accountId`) or the Worker's Account's. A
 * Worker with no Account fits only Internal ones. Whether either is
 * Archived is the caller's to say. Shared by the server's check and the
 * form's choices, so the two agree.
 */
export function fitsWorker(legalEntity: WorkerPlace, worker: WorkerPlace) {
  return (
    legalEntity.country === worker.country &&
    (legalEntity.accountId === null ||
      legalEntity.accountId === worker.accountId)
  );
}

/** A Pay group an Administrator may choose, with its Legal Entity. */
export interface PayGroupChoice {
  id: string;
  name: string;
  legalEntity: WorkerPlace & { id: string; legalName: string };
}

/**
 * Of `choices`, those a Worker in `worker`'s Country and Account may be
 * paid in (`fitsWorker`), in the order given.
 */
export function payGroupsFor<C extends PayGroupChoice>(
  choices: readonly C[],
  worker: WorkerPlace,
): C[] {
  return choices.filter(({ legalEntity }) => fitsWorker(legalEntity, worker));
}
