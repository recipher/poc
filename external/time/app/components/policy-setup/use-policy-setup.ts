import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import type { ListedPolicy, PolicySetup } from "../../data/policies-data";
import type { PolicyPageData } from "../../data/policy-page.server";
import { policyHref, type Type } from "../../lib/policies";
import type { PolicyFormResult } from "../../lib/policy-forms";
import type { GridLayer } from "../policy-grid";

/** A Policy set up with nothing: it inherits everything, as Add makes it. */
const nothing: PolicySetup = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
};

/** A Policy page's data, from the Default's loader or a layer's. */
type Loaded = PolicyPageData | { name: string; page?: PolicyPageData };

/** The page data of the Policy at `href`, once loaded, or none for no `href`. */
function usePolicyPage(href: string | undefined) {
  const fetcher = useFetcher<Loaded>();
  const { load } = fetcher;
  useEffect(() => {
    if (href) void load(href);
  }, [href, load]);
  const loaded = href ? fetcher.data : undefined;
  if (!loaded) return undefined;
  return "stack" in loaded ? loaded : loaded.page;
}

/**
 * The address of the Policy a new one at `country`'s layer, or
 * `accountId`'s in it, sits under: its Country's when there is one in
 * `listed`, else the Default's, as a new Country Policy under an Account
 * Policy starts empty.
 */
function parentHref(
  listed: ListedPolicy[],
  country: string,
  accountId: string | null,
) {
  const countryPolicy = listed.some(
    (policy) => policy.country === country && policy.accountId === null,
  );
  return accountId !== null && countryPolicy
    ? policyHref({ country, accountId: null })
    : policyHref({ country: null, accountId: null });
}

/**
 * What `source`, another Policy, sets itself, as a setup for a new Policy
 * at an Account's layer or not: a Type it withdraws only a Country Policy
 * may withdraw, and an Archived Type no Policy newly sets.
 */
function copied(source: GridLayer, types: Type[], account: boolean) {
  const archived = new Set(
    types.filter((type) => type.archived).map(({ id }) => id),
  );
  return {
    leaveYear: source.leaveYear,
    holidays: source.holidays,
    timesheet: source.timesheet,
    entries: Object.fromEntries(
      Object.entries(source.entries).filter(
        ([typeId, entry]) =>
          !archived.has(typeId) && !(account && entry === "withdrawn"),
      ),
    ),
  } satisfies PolicySetup;
}

/** The part of a setup that is the Steps of the Type with `typeId`. */
export const stepsPart = (typeId: string) => `steps:${typeId}`;

/** How many settings `setup` changes. */
export const changeCount = (setup: PolicySetup) =>
  [setup.leaveYear, setup.holidays, setup.timesheet].filter(Boolean).length +
  Object.keys(setup.entries).length;

/**
 * The state of a Policy at `country`'s layer, or `accountId`'s in it, set
 * up in one go: the page of the Policy it sits under, the setup so far,
 * which setting's dialog is open, the Policy it was copied from, and the
 * submit that adds it, calling `onClose` once the action has added it.
 */
export function usePolicySetup({
  country,
  accountId,
  listed,
  onClose,
}: {
  country: string;
  accountId: string | null;
  listed: ListedPolicy[];
  onClose: () => void;
}) {
  const page = usePolicyPage(parentHref(listed, country, accountId));
  const [setup, setSetup] = useState<PolicySetup>(nothing);
  const [editing, setEditing] = useState<string>();
  const [sourceId, setSourceId] = useState<string>();
  const source = listed.find((policy) => policy.id === sourceId);
  const sourcePage = usePolicyPage(source && policyHref(source));
  const sourceLayer = sourcePage?.stack.at(-1);
  const account = accountId !== null;

  // Choosing a Policy to start from copies what it sets itself, once loaded.
  const copiedFrom = useRef<string>(undefined);
  useEffect(() => {
    if (!sourceLayer || !page || copiedFrom.current === sourceLayer.id) return;
    copiedFrom.current = sourceLayer.id;
    setSetup(copied(sourceLayer, page.types, account));
  }, [sourceLayer, page, account]);

  const adder = useFetcher<PolicyFormResult>();
  const adding = adder.state !== "idle";
  const refusal =
    adder.data && "errors" in adder.data ? adder.data.errors.form : undefined;
  // Added, the action goes to the new Policy's page, and the wizard closes.
  const submitted = useRef(false);
  useEffect(() => {
    if (adding) submitted.current = true;
    else if (submitted.current && refusal === undefined) onClose();
  }, [adding, refusal, onClose]);

  const action = policyHref({ country, accountId });

  return {
    page,
    setup,
    editing,
    /** Opens the dialog of `part`, a setting, a Type's id or its Steps (`stepsPart`). */
    edit: (part: string) => () => setEditing(part),
    stopEditing: () => setEditing(undefined),
    sourceId,
    setSourceId,
    source,
    sourceLayer,
    /** Starts from nothing again, dropping any copy. */
    startFromNothing: () => {
      setSourceId(undefined);
      copiedFrom.current = undefined;
      setSetup(nothing);
    },
    /** Sets `patch` and closes the dialog that set it. */
    set: (patch: Partial<PolicySetup>) => {
      setSetup((current) => ({ ...current, ...patch }));
      setEditing(undefined);
    },
    setEntry: (typeId: string, entry: PolicySetup["entries"][string]) =>
      setSetup((current) => ({
        ...current,
        entries: { ...current.entries, [typeId]: entry },
      })),
    /** Keeps the Type with `typeId` as the Policy above gives it. */
    keepEntry: (typeId: string) =>
      setSetup((current) => {
        const entries = Object.fromEntries(
          Object.entries(current.entries).filter(([kept]) => kept !== typeId),
        );
        return { ...current, entries };
      }),
    /** The address the setup's dialogs check their fields against, and it's added at. */
    action,
    adding,
    refusal,
    /** Adds the Policy with the whole setup. */
    submit: () =>
      void adder.submit(
        { intent: "add-policy", setup: JSON.stringify(setup) },
        { method: "post", action },
      ),
  };
}
