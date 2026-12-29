import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { Link, redirect, useLocation } from "react-router";

import { BackLink } from "../components/back-link";
import { GradeBadge } from "../components/grade-badge";
import { PolicySetupWizard } from "../components/policy-setup-wizard";
import {
  Listed,
  NotReviewed,
  TemplateSources,
} from "../components/template-parts";
import { TemplateTypes } from "../components/template-types";
import { TimePage } from "../components/time-header";
import { policiesDataContext } from "../data/policies.server";
import {
  templatePageData,
  type TemplatePageData,
} from "../data/templates-page.server";
import type { TemplateRead } from "../lib/country-templates/reading";
import { gradeTexts, notesTitles } from "../lib/country-templates/template";
import { shortDayText } from "../lib/days";
import { isAddressOf, placeInAddress } from "../lib/place-in-address.server";
import { inText, possessive } from "../lib/place-names";
import { policyHref } from "../lib/policies";
import { requirePolicies } from "../lib/sections.server";
import {
  tableSearchFor,
  tableSearchOf,
  templateHref,
  templatesPath,
} from "../lib/template-table";

import type { Route } from "./+types/template";

/**
 * The template of the Country or Region the address names, or why it has
 * none. A code in lower case goes to its address in capitals.
 */
export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requirePolicies(context);
  const place = placeInAddress(params);
  if (!isAddressOf(params, place)) {
    throw redirect(templateHref(place) + new URL(request.url).search);
  }
  return templatePageData(context.get(policiesDataContext), place);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `${loaderData.name} template` : "Template" }];
}

/**
 * The Policy the template is for, where there's one, whatever it sets, or
 * adding it in the setup wizard, opened with the template chosen.
 */
function PolicyAction({ page }: { page: TemplatePageData }) {
  const [adding, setAdding] = useState(false);
  const layer = { country: page.country, region: page.region, accountId: null };
  if (page.hasPolicy) {
    return (
      <Button asChild variant="outline" size="sm">
        <Link to={policyHref(layer)}>Open Policy</Link>
      </Button>
    );
  }
  return (
    <>
      <Button size="sm" onClick={() => setAdding(true)}>
        <PlusIcon aria-hidden className="size-4" />
        Add Policy
      </Button>
      {adding && (
        <PolicySetupWizard
          {...layer}
          title={page.name}
          listed={page.listed}
          fromTemplate
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

/** A place's template, headed as its Policy's page is, with its sources beside it where there's room. */
function TemplateArticle({
  page,
  template,
  kept,
}: {
  page: TemplatePageData;
  template: TemplateRead;
  /** The table's search, which a link to another template keeps. */
  kept: string;
}) {
  const { name, noun, country, above } = page;
  const { grade, cannotHold, forEachWorker } = template;
  // Its first line is why it needs one.
  const workaround = grade === "workaround";
  return (
    <article className="flex flex-col gap-7 xl:grid xl:grid-cols-[minmax(0,56rem)_minmax(0,22rem)] xl:gap-10">
      <div className="flex max-w-4xl min-w-0 flex-col gap-7">
        <header className="flex flex-col gap-3">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
            <div>
              <h2 className="text-lg font-semibold">
                {name}{" "}
                <span className="font-normal text-muted-foreground">
                  template
                </span>
              </h2>
              <p className="text-sm text-muted-foreground">
                {above ? (
                  <>
                    What the {noun.toLowerCase()}’s law adds to{" "}
                    <Link
                      to={templateHref({ country }) + kept}
                      className="underline underline-offset-2"
                    >
                      {possessive(above.name)} template
                    </Link>
                  </>
                ) : (
                  "The least its law gives"
                )}
                , as of {shortDayText(template.lawAsOf)}. Version{" "}
                {template.version}.
              </p>
            </div>
            <PolicyAction page={page} />
          </div>
          <NotReviewed />
          <div className="flex items-start gap-2 text-sm">
            <GradeBadge grade={grade} />
            <p>{workaround ? cannotHold[0] : gradeTexts.fits}</p>
          </div>
        </header>
        <section className="flex flex-col gap-2">
          {above && (
            <p className="text-sm text-muted-foreground">
              A Type it sets replaces all that {inText(above.name)} says of it.
              The rest stays as {inText(above.name)} has it.
            </p>
          )}
          <TemplateTypes
            name={name}
            noun={noun}
            template={template}
            {...(above && { above })}
          />
        </section>
        <section className="flex flex-col gap-7 text-sm">
          <Listed title={notesTitles.forEachWorker} items={forEachWorker} />
          <Listed
            title={
              workaround ? notesTitles.elseCannotHold : notesTitles.cannotHold
            }
            items={workaround ? cannotHold.slice(1) : cannotHold}
          />
        </section>
      </div>
      <aside
        aria-label="Sources"
        className="max-w-4xl text-[13px] xl:sticky xl:top-6 xl:max-h-[calc(100svh-3rem)] xl:self-start xl:overflow-y-auto"
      >
        <TemplateSources sources={template.sources} />
      </aside>
    </article>
  );
}

/** That a place has no template, and why. */
function NoTemplate({ page, kept }: { page: TemplatePageData; kept: string }) {
  const { name, country, above, noTemplate } = page;
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <h2 className="text-lg font-semibold">No template for {inText(name)}</h2>
      <p className="text-sm text-muted-foreground">{noTemplate}</p>
      {above && (
        <Link
          to={templateHref({ country }) + kept}
          className="w-fit text-sm underline underline-offset-2"
        >
          Read {possessive(above.name)} template
        </Link>
      )}
    </div>
  );
}

/**
 * A Country's or a Region's template (ADR 0120), whole and read-only: what it
 * sets, what the Policy can't hold, what to do for each Worker and what it
 * was written from.
 */
export default function Template({ loaderData: page }: Route.ComponentProps) {
  const { search } = useLocation();
  const kept = tableSearchFor(tableSearchOf(search));
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col gap-3 p-6">
      <BackLink to={templatesPath + kept}>Templates</BackLink>
      {page.template ? (
        <TemplateArticle
          // Another's starts with every Type's settings closed.
          key={page.region ?? page.country}
          page={page}
          template={page.template}
          kept={kept}
        />
      ) : (
        <NoTemplate page={page} kept={kept} />
      )}
    </TimePage>
  );
}
