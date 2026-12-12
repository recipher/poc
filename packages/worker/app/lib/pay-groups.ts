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
  return inCountry(legalEntity, worker) && forAccount(legalEntity, worker);
}

/** Whether a Legal Entity is registered in the Worker's Country. */
function inCountry(legalEntity: WorkerPlace, worker: WorkerPlace) {
  return legalEntity.country === worker.country;
}

/** Whether a Legal Entity is Internal or the Worker's Account's. */
function forAccount(legalEntity: WorkerPlace, worker: WorkerPlace) {
  return (
    legalEntity.accountId === null || legalEntity.accountId === worker.accountId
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

/** Why a Worker is Misassigned: what about their Pay group no longer fits. */
export type MisassignedReason =
  | "payGroupArchived"
  | "legalEntityArchived"
  /** The Legal Entity is registered in another Country. */
  | "country"
  /** The Legal Entity belongs to another Account than the Worker's. */
  | "account";

/** A Worker's Pay group as Misassigned needs it, with its Legal Entity. */
interface AssignedPayGroup {
  archived: boolean;
  legalEntity: (WorkerPlace & { archived: boolean }) | null;
}

/**
 * Why a Worker in `payGroup` is Misassigned (ADR 0061), or none if they
 * aren't: a Worker with no Pay group, or whose Pay group or Legal Entity
 * the Copies don't know yet, isn't.
 */
export function whyMisassigned(
  payGroup: AssignedPayGroup | null,
  worker: WorkerPlace,
): MisassignedReason[] {
  if (!payGroup?.legalEntity) return [];
  const { legalEntity } = payGroup;
  const reasons: MisassignedReason[] = [];
  if (payGroup.archived) reasons.push("payGroupArchived");
  if (legalEntity.archived) reasons.push("legalEntityArchived");
  if (!inCountry(legalEntity, worker)) reasons.push("country");
  if (!forAccount(legalEntity, worker)) reasons.push("account");
  return reasons;
}
