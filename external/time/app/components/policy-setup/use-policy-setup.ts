import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import type { NewPolicyData } from "../../data/new-policy.server";
import type { ListedPolicy, PolicySetup } from "../../data/policies-data";
import type { PolicyPageData } from "../../data/policy-page.server";
import {
  inheritsAmountsUnit,
  type LayerAddress,
  unitIn,
} from "../../lib/effective-policy";
import { type PolicyEntry, policyHref } from "../../lib/policies";
import type { PolicyFormResult } from "../../lib/policy-forms";
import {
  type CopiedUnits,
  copied,
  listedName,
  type SetupDraft,
  unitsAfter,
} from "./copied-policy";

/** A Policy set up with nothing: it inherits everything, as Add makes it. */
const nothing: SetupDraft = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
};

/** A Policy page's data, from the Default's loader or a layer's. */
type Loaded =
  | PolicyPageData
  | { name: string; page?: PolicyPageData; fresh?: NewPolicyData };

/** What the loader at `href` gives, once loaded, or none for no `href`. */
function useLoaded(href: string | undefined) {
  const fetcher = useFetcher<Loaded>();
  const { load } = fetcher;
  useEffect(() => {
    if (href) void load(href);
  }, [href, load]);
  return href ? fetcher.data : undefined;
}

/** The page data of the Policy at `href`, once loaded, or none for no `href`. */
function usePolicyPage(href: string | undefined) {
  const loaded = useLoaded(href);
  if (!loaded) return undefined;
  return "stack" in loaded ? loaded : loaded.page;
}

/**
 * What a new Policy at `href` starts from, as first loaded: checking a
 * dialog's fields loads it again, with other ids for the Types it would add.
 */
function useFresh(href: string): NewPolicyData | undefined {
  const loaded = useLoaded(href);
  const [fresh, setFresh] = useState<NewPolicyData>();
  if (!fresh && loaded && "fresh" in loaded && loaded.fresh) {
    setFresh(loaded.fresh);
  }
  return fresh;
}

/**
 * The address of the Policy a new one at `country`'s layer, or its
 * `region`'s or `accountId`'s in it, sits under: its Country's when there is
 * one in `listed`, else the Default's, as a new Country Policy under one of
 * theirs starts empty.
 */
function parentHref(
  listed: ListedPolicy[],
  { country, region, accountId }: LayerAddress,
) {
  const countryPolicy = listed.some(
    (policy) =>
      policy.country === country &&
      policy.region === null &&
      policy.accountId === null,
  );
  return (region !== null || accountId !== null) && countryPolicy
    ? policyHref({ country, region: null, accountId: null })
    : policyHref({ country: null, region: null, accountId: null });
}

/** The part of a setup that is the Steps of the Type with `typeId`. */
export const stepsPart = (typeId: string) => `steps:${typeId}`;

/**
 * The unit each Type of `setup` with amounts that leaves it to the layers
 * above, `parentStack`, is shown in: what they come to, by Type id.
 */
const inheritedUnitsOf = (
  { entries }: SetupDraft,
  parentStack: PolicyPageData["stack"],
): PolicySetup["inheritedUnits"] =>
  Object.fromEntries(
    Object.entries(entries)
      .filter(([, entry]) => inheritsAmountsUnit(entry))
      .map(([typeId]) => [typeId, unitIn(parentStack, typeId)]),
  );

/** How many settings `setup` changes. */
export const changeCount = (setup: SetupDraft) =>
  [setup.leaveYear, setup.holidays, setup.timesheet].filter(Boolean).length +
  Object.keys(setup.entries).length;

/**
 * The state of a Policy at `country`'s layer, or its `region`'s or
 * `accountId`'s in it, set up in one go: the page of the Policy it sits under, the setup so far,
 * which setting's dialog is open, the template or the Policy it was started
 * from, and the submit that adds it, calling `onClose` once the action has added it.
 */
export function usePolicySetup({
  country,
  region,
  accountId,
  listed,
  onClose,
}: {
  country: string;
  region: string | null;
  accountId: string | null;
  listed: ListedPolicy[];
  onClose: () => void;
}) {
  // As first loaded: checking a dialog's fields loads it again, and what
  // it came to is what the setup's amounts are shown in and added as.
  const loaded = usePolicyPage(
    parentHref(listed, { country, region, accountId }),
  );
  const [page, setPage] = useState(loaded);
  if (loaded && !page) setPage(loaded);
  const [setup, setSetup] = useState<SetupDraft>(nothing);
  const [copiedUnits, setCopiedUnits] = useState<CopiedUnits>();
  const [editing, setEditing] = useState<string>();
  const [sourceId, setSourceId] = useState<string>();
  const [adopting, setAdopting] = useState(false);
  const action = policyHref({ country, region, accountId });
  const fresh = useFresh(action);
  const template = adopting ? fresh?.template : undefined;
  const source = listed.find((policy) => policy.id === sourceId);
  const sourcePage = usePolicyPage(source && policyHref(source));
  // Until another Policy chosen has loaded, the page is still the last one's.
  const lastLayer = sourcePage?.stack.at(-1);
  const sourceLayer = lastLayer?.id === sourceId ? lastLayer : undefined;
  const account = accountId !== null;

  // Choosing a Policy to start from copies what it sets itself, once loaded.
  const copiedFrom = useRef<string>(undefined);
  useEffect(() => {
    if (!sourcePage || !sourceLayer || !page) return;
    if (copiedFrom.current === sourceLayer.id) return;
    copiedFrom.current = sourceLayer.id;
    const copy = copied(sourcePage.stack, page.stack, page.types, account);
    const from = listed.find(({ id }) => id === sourceLayer.id);
    setSetup(copy.setup);
    setCopiedUnits({
      from: from ? listedName(from) : sourceLayer.name,
      units: copy.units,
    });
  }, [sourcePage, sourceLayer, page, account, listed]);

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

  /** Starts from `draft`, dropping any copy. */
  const startFrom = (draft: SetupDraft) => {
    setSourceId(undefined);
    copiedFrom.current = undefined;
    setSetup(draft);
    setCopiedUnits(undefined);
  };

  return {
    page,
    setup,
    /** The units the copy set itself, of the Types still in them. */
    copiedUnits,
    editing,
    /** Opens the dialog of `part`, a setting, a Type's id or its Steps (`stepsPart`). */
    edit: (part: string) => () => setEditing(part),
    stopEditing: () => setEditing(undefined),
    /** What it starts from, once loaded. */
    fresh,
    /** The template it was started from, if it was. */
    template,
    /** Starts from the Country's template, its settings copied, dropping any copy. */
    startFromTemplate: () => {
      if (!fresh?.template) return;
      const { leaveYear, holidays, timesheet, entries } = fresh.template.setup;
      startFrom({ leaveYear, holidays, timesheet, entries });
      setAdopting(true);
    },
    sourceId,
    /** Starts from a copy of what the Policy with `id` sets, once loaded. */
    copyFrom: (id: string | undefined) => {
      if (adopting) startFrom(nothing);
      setAdopting(false);
      setSourceId(id);
    },
    source,
    sourceLayer,
    /** Starts from nothing again, dropping any copy or template. */
    startFromNothing: () => {
      startFrom(nothing);
      setAdopting(false);
    },
    /** Sets `patch` and closes the dialog that set it. */
    set: (patch: Partial<SetupDraft>) => {
      setSetup((current) => ({ ...current, ...patch }));
      setEditing(undefined);
    },
    setEntry: (typeId: string, entry: PolicyEntry) => {
      setSetup((current) => ({
        ...current,
        entries: { ...current.entries, [typeId]: entry },
      }));
      setCopiedUnits((current) => unitsAfter(current, typeId, entry));
    },
    /** Keeps the Type with `typeId` as the Policy above gives it. */
    keepEntry: (typeId: string) => {
      setSetup((current) => {
        const entries = Object.fromEntries(
          Object.entries(current.entries).filter(([kept]) => kept !== typeId),
        );
        return { ...current, entries };
      });
      setCopiedUnits((current) => unitsAfter(current, typeId, undefined));
    },
    /** The address the setup's dialogs check their fields against, and it's added at. */
    action,
    adding,
    refusal,
    /** Adds the Policy with the whole setup. */
    submit: () =>
      void adder.submit(
        {
          intent: "add-policy",
          setup: JSON.stringify({
            ...setup,
            inheritedUnits: inheritedUnitsOf(setup, page?.stack ?? []),
            ...(template && {
              newTypes: template.setup.newTypes,
              template: template.setup.template,
            }),
          } satisfies PolicySetup),
        },
        { method: "post", action },
      ),
  };
}
