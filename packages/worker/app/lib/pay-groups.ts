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
  return misfits(legalEntity, worker).length === 0;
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

/**
 * What about a Legal Entity doesn't fit a Worker: it's registered in another
 * Country, or it belongs to another Account than the Worker's.
 */
export type Misfit = "country" | "account";

/** What about `legalEntity` doesn't fit `worker`: none if it fits. */
function misfits(legalEntity: WorkerPlace, worker: WorkerPlace): Misfit[] {
  const found: Misfit[] = [];
  if (!inCountry(legalEntity, worker)) found.push("country");
  if (!forAccount(legalEntity, worker)) found.push("account");
  return found;
}

/**
 * Why a Worker who keeps a Pay group of `legalEntity` may not move from
 * `current` to `edited` (ADR 0061): what doesn't fit of what changed, so a
 * new Country is checked against the Legal Entity's Country and a new
 * Account against its Account. None if it may. Shared by the server's check
 * and the form's marker, so the two agree.
 */
export function mismatches(
  legalEntity: WorkerPlace,
  current: WorkerPlace,
  edited: WorkerPlace,
): Misfit[] {
  const changed: Record<Misfit, boolean> = {
    country: edited.country !== current.country,
    account: edited.accountId !== current.accountId,
  };
  return misfits(legalEntity, edited).filter((misfit) => changed[misfit]);
}

/** Why a Worker is Misassigned: what about their Pay group no longer fits. */
export type MisassignedReason =
  "payGroupArchived" | "legalEntityArchived" | Misfit;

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
  return [...reasons, ...misfits(legalEntity, worker)];
}

/**
 * The Internal Legal Entity that employs a Worker in `payGroup` as an EOR
 * worker (ADR 0064), or `null` if they aren't one: an EOR worker has an
 * Account, and their Pay group's Legal Entity is Internal. An Unallocated
 * Worker in an Internal Pay group isn't one, nor is a Worker with no Pay
 * group, or whose Pay group or Legal Entity the Copies don't know yet.
 * Whether either is Archived, or fits, doesn't matter: they're still paid
 * there. Worked out as a Worker is read, never stored.
 */
export function employerOfRecord<L extends { accountId: string | null }>(
  payGroup: { legalEntity: L | null } | null,
  worker: { accountId: string | null },
): L | null {
  const legalEntity = payGroup?.legalEntity;
  if (!legalEntity || worker.accountId === null) return null;
  return legalEntity.accountId === null ? legalEntity : null;
}
