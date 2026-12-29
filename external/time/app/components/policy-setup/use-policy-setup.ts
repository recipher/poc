import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import type { NewPolicyData } from "../../data/new-policy.server";
import type { PolicySetup } from "../../data/policies-data";
import type { PolicyPageData } from "../../data/policy-page.server";
import type { AdoptableTemplate } from "../../lib/country-templates/template";
import { inheritsAmountsUnit, unitIn } from "../../lib/effective-policy";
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

/** What `template` sets, as a setup starts from it. */
const draftOf = ({
  setup: { leaveYear, holidays, timesheet, entries },
}: AdoptableTemplate): SetupDraft => ({
  leaveYear,
  holidays,
  timesheet,
  entries,
});

/** The page data of the Policy at `href`, once loaded, or none for no `href`. */
function usePolicyPage(href: string | undefined): PolicyPageData | undefined {
  // The Default's loader gives its page's data, a layer's under `page`.
  const fetcher = useFetcher<PolicyPageData | { page?: PolicyPageData }>();
  const { load } = fetcher;
  useEffect(() => {
    if (href) void load(href);
  }, [href, load]);
  const loaded = href ? fetcher.data : undefined;
  return loaded && "stack" in loaded ? loaded : loaded?.page;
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

/** The parts of a setup that aren't a Type's. */
export const baseParts = ["leaveYear", "holidays", "timesheet"] as const;
export type BasePart = (typeof baseParts)[number];
const isBasePart = (part: string): part is BasePart =>
  (baseParts as readonly string[]).includes(part);

/**
 * The state of a Policy set up in one go, from `fresh`, what its page
 * loaded: the setup so far, the template or the Policy it was started from,
 * and the submit that adds it, which goes to the Policy once added.
 */
export function usePolicySetup({
  fresh,
  fromTemplate,
}: {
  fresh: NewPolicyData;
  /** Whether it's started from its template, where it has one, rather than nothing. */
  fromTemplate: boolean;
}) {
  const { layer, listed, above, types } = fresh;
  const startsAdopting = fromTemplate && fresh.template !== undefined;
  const [setup, setSetup] = useState<SetupDraft>(
    startsAdopting ? draftOf(fresh.template!) : nothing,
  );
  const [copiedUnits, setCopiedUnits] = useState<CopiedUnits>();
  const [sourceId, setSourceId] = useState<string>();
  const [adopting, setAdopting] = useState(startsAdopting);
  const action = policyHref(layer);
  const template = adopting ? fresh.template : undefined;
  const source = listed.find((policy) => policy.id === sourceId);
  const sourcePage = usePolicyPage(source && policyHref(source));
  // Until another Policy chosen has loaded, the page is still the last one's.
  const lastLayer = sourcePage?.stack.at(-1);
  const sourceLayer = lastLayer?.id === sourceId ? lastLayer : undefined;
  const account = layer.accountId !== null;

  // Choosing a Policy to start from copies what it sets itself, once loaded.
  const [copiedFrom, setCopiedFrom] = useState<string>();
  useEffect(() => {
    if (!sourcePage || !sourceLayer) return;
    if (copiedFrom === sourceLayer.id) return;
    setCopiedFrom(sourceLayer.id);
    const copy = copied(sourcePage.stack, above, types, account);
    const from = listed.find(({ id }) => id === sourceLayer.id);
    setSetup(copy.setup);
    setCopiedUnits({
      from: from ? listedName(from) : sourceLayer.name,
      units: copy.units,
    });
  }, [sourcePage, sourceLayer, copiedFrom, above, types, account, listed]);
  const copying = source !== undefined && copiedFrom !== sourceId;

  const adder = useFetcher<PolicyFormResult>();
  const adding = adder.state !== "idle";
  const refusal =
    adder.data && "errors" in adder.data ? adder.data.errors.form : undefined;
  /** The whole setup, as its form sends it. */
  const sent = {
    ...setup,
    inheritedUnits: inheritedUnitsOf(setup, above),
    ...(template && {
      newTypes: template.setup.newTypes,
      template: template.setup.template,
    }),
  } satisfies PolicySetup;

  /** Starts from `draft`, dropping any copy. */
  const startFrom = (draft: SetupDraft) => {
    setSourceId(undefined);
    setCopiedFrom(undefined);
    setSetup(draft);
    setCopiedUnits(undefined);
  };

  /** Keeps the Type with `typeId` as the Policy above gives it. */
  const keepEntry = (typeId: string) => {
    setSetup((current) => {
      const entries = Object.fromEntries(
        Object.entries(current.entries).filter(([kept]) => kept !== typeId),
      );
      return { ...current, entries };
    });
    setCopiedUnits((current) => unitsAfter(current, typeId, undefined));
  };

  return {
    setup,
    /** The units the copy set itself, of the Types still in them. */
    copiedUnits,
    /** The template it was started from, if it was. */
    template,
    /** Starts from the Country's or Region's template, its settings copied, dropping any copy. */
    startFromTemplate: () => {
      if (!fresh.template) return;
      startFrom(draftOf(fresh.template));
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
    /** Whether the copy is still on its way, which replaces the whole setup once it's here. */
    copying,
    /** Starts from nothing again, dropping any copy or template. */
    startFromNothing: () => {
      startFrom(nothing);
      setAdopting(false);
    },
    /** Sets `patch`, what isn't a Type's. */
    set: (patch: Partial<Pick<SetupDraft, BasePart>>) =>
      setSetup((current) => ({ ...current, ...patch })),
    setEntry: (typeId: string, entry: PolicyEntry) => {
      setSetup((current) => ({
        ...current,
        entries: { ...current.entries, [typeId]: entry },
      }));
      setCopiedUnits((current) => unitsAfter(current, typeId, entry));
    },
    /** Leaves `part`, a setting or a Type's id, as the Policy above gives it. */
    keep: (part: string) => {
      if (isBasePart(part)) {
        setSetup((current) => ({ ...current, [part]: null }));
      } else keepEntry(part);
    },
    /** The address the setup's forms check their fields against, and it's added at. */
    action,
    adding,
    refusal,
    sent,
    /** Adds the Policy with the whole setup. */
    submit: () =>
      void adder.submit(
        { intent: "add-policy", setup: JSON.stringify(sent) },
        { method: "post", action },
      ),
  };
}
