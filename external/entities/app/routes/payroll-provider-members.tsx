import {
  ArrowPathIcon,
  InformationCircleIcon,
} from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { formatDate } from "@poc/ui/lib/date";
import { data, Form, redirect } from "react-router";

import { AddDomainForm } from "../components/add-domain-form";
import { AddMemberForm } from "../components/add-member-form";
import { RemoveDomain, RemoveMember } from "../components/remove-member";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { domainInput, memberInput } from "../data/member-input.server";
import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { memberFields, memberRefusals } from "../lib/members";
import {
  domainFields,
  domainOf,
  endingSoonUntil,
  isPublicDomain,
  membershipEndFrom,
  payrollProviderMemberRefusals as refusals,
  type PayrollProviderMember,
} from "../lib/payroll-provider-members";
import { payrollProvidersPath } from "../lib/payroll-provider-search";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";
import { todayInUk } from "../lib/uk-days";

import type { Route } from "./+types/payroll-provider-members";

/**
 * The Payroll provider, its email domains and its members: Not found for an
 * unknown id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [payrollProvider, { domains, members }] = await Promise.all([
    entities.findPayrollProvider(params.id),
    entities.findPayrollProviderMembership(params.id),
  ]);
  if (!payrollProvider) throw data(null, { status: 404 });
  const today = todayInUk();
  return {
    payrollProvider,
    domains,
    members,
    endsIfRenewed: membershipEndFrom(today),
    endingSoon: endingSoonUntil(today),
  };
}

/**
 * Adds, renews or removes a member, renews them all, or lists a domain or
 * takes one off, as the form's `intent` says, then shows the tab again,
 * keeping the list's search. What's refused comes back with its error and
 * what was typed. A provider Archived since the form opened, or a member
 * whose membership is over, changes nothing, which the `clientAction` says.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const text = (field: string) => {
    const value = form.get(field);
    return typeof value === "string" ? value : "";
  };
  const values = { email: text("email"), domain: text("domain") };
  const entities = context.get(entitiesDataContext);
  const { id } = params;
  const page = `${payrollProvidersPath}/${id}/members${url.search}`;
  const invalid = (errors: Partial<Record<keyof typeof values, string>>) =>
    data({ errors, values }, { status: 400 });

  const written = await (async () => {
    switch (form.get("intent")) {
      case "add": {
        const parsed = memberInput.safeParse(values);
        return parsed.success
          ? entities.addPayrollProviderMember(id, parsed.data.email)
          : invalid(fieldErrors(parsed.error, memberFields));
      }
      case "renew":
        return entities.renewPayrollProviderMembers(id, values.email);
      case "renew-all":
        return entities.renewPayrollProviderMembers(id);
      case "remove":
        return entities.removePayrollProviderMember(id, values.email);
      case "add-domain": {
        const parsed = domainInput.safeParse(values);
        return parsed.success
          ? entities.addPayrollProviderDomain(id, parsed.data.domain)
          : invalid(fieldErrors(parsed.error, domainFields));
      }
      case "remove-domain":
        return entities.removePayrollProviderDomain(id, values.domain);
      default:
        throw data(null, { status: 400 });
    }
  })();
  if (!("ok" in written)) return written;
  if (written.ok) return redirect(page);
  switch (written.failure) {
    case "notFound":
      throw data(null, { status: 404 });
    case "archived":
      return { refused: "the payroll provider is archived now", page };
    case "internal":
      return { refused: "the payroll provider is internal now", page };
    case "notMember":
      return { refused: "they’re no longer a member", page };
    case "alreadyMember":
      return invalid({ email: memberRefusals.alreadyMember });
    case "otherDomain": {
      const provider = await entities.findPayrollProvider(id);
      return invalid({
        email:
          provider?.kind === "internal"
            ? memberRefusals.otherDomain(written.domains)
            : written.domains.length === 0
              ? refusals.noDomains
              : refusals.otherDomain(written.domains),
      });
    }
    case "ownDomain":
    case "ownDomainsUnknown":
    case "alreadyListed":
      return invalid({ domain: refusals[written.failure] });
  }
}

/**
 * Says what it did once it's done, naming the member, the domain or, for all
 * of them, the Payroll provider, or keeps the page as it was, with an error
 * toast, if it fails. What can't be tried again says why, and shows the page
 * as it is now.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const named = String(
    form.get("email") ?? form.get("domain") ?? form.get("payrollProviderName"),
  );
  const written = await toastSubmission(serverAction, request, () => named);
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t change ${named}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

/**
 * The Payroll provider's Members tab (ADR 0110): an External one's email
 * domains, then who exchanges files for it, by email, each with the day
 * their membership ends, Renew and Remove. An Archived one's members have no
 * access, and can only be removed.
 */
export default function PayrollProviderMembers({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payrollProvider, domains, members, endsIfRenewed, endingSoon } =
    loaderData;
  const { archived, kind, name } = payrollProvider;
  useLeaveUnsaved();
  const invalid = invalidIn(actionData);
  const canAdd = !archived && (kind === "internal" || domains.length > 0);

  return (
    <div className="flex flex-col gap-6">
      {kind === "external" && (
        <section
          aria-labelledby="email-domains"
          className="flex flex-col gap-3"
        >
          <h3 id="email-domains" className="font-medium">
            Email domains
          </h3>
          <p className="text-sm text-muted-foreground">
            A member’s email must be at one of these.
          </p>
          {domains.length > 0 && (
            <ul
              aria-label="Email domains"
              className="flex max-w-md flex-col divide-y"
            >
              {domains.map((domain) => (
                <li
                  key={domain}
                  className="flex items-center justify-between gap-4 py-2"
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm break-all">
                    {domain}
                    {isPublicDomain(domain) && (
                      <Badge variant="outline">Open to anyone</Badge>
                    )}
                  </span>
                  {!archived && (
                    <RemoveDomain
                      domain={domain}
                      members={
                        members.filter(
                          ({ email }) => domainOf(email) === domain,
                        ).length
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {!archived && (
            <AddDomainForm
              // Each change to the domains starts it again, empty.
              key={domains.join()}
              invalid={invalid?.errors.domain ? invalid : undefined}
            />
          )}
        </section>
      )}
      <section aria-labelledby="members" className="flex flex-col gap-3">
        <h3 id="members" className="font-medium">
          Members
        </h3>
        <p className="text-sm text-muted-foreground">
          {archived
            ? "This payroll provider is archived, so its members have no access. Restoring it brings back those whose membership hasn’t ended."
            : "Members exchange this payroll provider’s files in Files. Each membership ends after 6 months unless it’s renewed."}
        </p>
        {canAdd && (
          <AddMemberForm
            // Each change to the members starts it again, empty.
            key={JSON.stringify(members)}
            invalid={invalid?.errors.email ? invalid : undefined}
            hint={`They’ll be a member until ${formatDate(endsIfRenewed)}`}
          />
        )}
        {!archived && !canAdd && (
          <p className="text-sm">{refusals.noDomains}.</p>
        )}
        {members.length === 0 ? (
          <Alert role="note" className="border-0 bg-transparent px-0">
            <InformationCircleIcon aria-hidden className="size-4" />
            <AlertTitle>This payroll provider has no members yet.</AlertTitle>
          </Alert>
        ) : (
          <ul aria-label="Members" className="flex max-w-xl flex-col divide-y">
            {members.map((member) => (
              <MemberRow
                key={member.email}
                member={member}
                archived={archived}
                endingSoon={member.endsOn <= endingSoon}
                name={name}
              />
            ))}
          </ul>
        )}
        {!archived && members.length > 1 && (
          <Form method="post">
            <input type="hidden" name="payrollProviderName" value={name} />
            <Button
              type="submit"
              name="intent"
              value="renew-all"
              variant="outline"
              size="sm"
            >
              <ArrowPathIcon aria-hidden className="size-4" />
              Renew all until {formatDate(endsIfRenewed)}
            </Button>
          </Form>
        )}
      </section>
    </div>
  );
}

/** A member, the day their membership ends, and what can be done with it. */
function MemberRow({
  member: { email, endsOn },
  archived,
  endingSoon,
  name,
}: {
  member: PayrollProviderMember;
  archived: boolean;
  endingSoon: boolean;
  name: string;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm break-all">{email}</span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          Ends {formatDate(endsOn)}
          {endingSoon && <Badge variant="secondary">Ending soon</Badge>}
        </span>
      </div>
      <div className="flex gap-2">
        {!archived && (
          <Form method="post">
            <input type="hidden" name="email" value={email} />
            <Button
              type="submit"
              name="intent"
              value="renew"
              variant="outline"
              size="sm"
              aria-label={`Renew ${email}`}
            >
              Renew
            </Button>
          </Form>
        )}
        <RemoveMember
          email={email}
          consequence={
            archived
              ? `Restoring ${name} won’t bring them back.`
              : `They lose their access through ${name} at once. You can add them again.`
          }
        />
      </div>
    </li>
  );
}
