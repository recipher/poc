import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { formatDate } from "@poc/ui/lib/date";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
  useSubmission,
} from "@poc/ui/react-router";
import { data, Form, redirect } from "react-router";

import { AddDomainForm } from "../components/add-domain-form";
import { AddMemberForm } from "../components/add-member-form";
import { OperationsTeamIcon } from "../components/record-icons";
import { RemoveDomain, RemoveMember } from "../components/remove-member";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { domainInput, memberInput } from "../data/member-input.server";
import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { memberFields, memberRefusals } from "../lib/members";
import { memberNoun } from "../lib/nouns";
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
import { nameIn, recordToasts } from "../lib/record-toasts";
import { todayInUk } from "../lib/uk-days";

import type { Route } from "./+types/payroll-provider-members";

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
      return { refused: "the Payroll provider is Archived now", page };
    case "internal":
      return { refused: "the Payroll provider is Internal now", page };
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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const named = nameIn(await request.clone().formData());
  const written = await toastSubmission(serverAction, request, recordToasts);
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t change ${named}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

export default function PayrollProviderMembers({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payrollProvider, domains, members, endsIfRenewed, endingSoon } =
    loaderData;
  const { archived, kind, name } = payrollProvider;
  useLeaveUnsaved();
  const renewingAll = useSubmission({ intent: "renew-all" });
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
            ? "This Payroll provider is Archived, so its members have no access. Restoring it brings back those whose membership hasn’t ended."
            : "Members exchange this Payroll provider’s files in Files. Each membership ends after 6 months unless it’s renewed."}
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
          <NothingYet icon={OperationsTeamIcon} noun={memberNoun} />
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
              disabled={renewingAll.running}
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
  const renewing = useSubmission({ intent: "renew", email });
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
              disabled={renewing.running}
            >
              Renew
            </Button>
          </Form>
        )}
        <RemoveMember
          email={email}
          text={
            archived
              ? `Restoring ${name} won’t bring them back, but you can add them again then.`
              : `They lose their access through ${name} at once. You can add them again.`
          }
        />
      </div>
    </li>
  );
}
