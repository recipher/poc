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

function inCountry(legalEntity: WorkerPlace, worker: WorkerPlace) {
  return legalEntity.country === worker.country;
}

function forAccount(legalEntity: WorkerPlace, worker: WorkerPlace) {
  return (
    legalEntity.accountId === null || legalEntity.accountId === worker.accountId
  );
}

export interface PayGroupChoice {
  id: string;
  name: string;
  legalEntity: WorkerPlace & { id: string; legalName: string };
}

export function payGroupsFor<C extends PayGroupChoice>(
  choices: readonly C[],
  worker: WorkerPlace,
): C[] {
  return choices.filter(({ legalEntity }) => fitsWorker(legalEntity, worker));
}

export type Misfit = "country" | "account";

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

export type MisassignedReason =
  "payGroupArchived" | "legalEntityArchived" | Misfit;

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
