/**
 * PROTOTYPE VARIANT B — "Editorial Briefing"
 *
 * Zero card boxes! Uses crisp hairline rules, strong typographic hierarchy,
 * and an asymmetric 2-column split (wide primary queue on the left, narrow
 * reference rail on the right separated by a vertical hairline) so "what needs
 * action" is immediately distinct from "context at a glance".
 */

import * as React from "react";
import {
  ArrowRightIcon,
  ChevronRightIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@heroicons/react/16/solid";

import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { Flag } from "@poc/ui/components/flag";
import { cn } from "@poc/ui/lib/utils";

import type { AttentionItem, ResolvedHomeData } from "./model";
import {
  ComingUpBadge,
  MaintenanceBadge,
  PayRunStatusBadge,
  ProtoLink,
  TimeColdStartNotice,
  TimeMaintenanceNotice,
  WarningChip,
} from "./shared";
import type { VariantProps } from "./variant-a";

export function VariantB({ data, onSelectAccount, onNavigate }: VariantProps) {
  if (data.ownsNothing) {
    return (
      <section className="max-w-lg py-6">
        <p className="text-xl font-medium tracking-tight">
          Hello, {data.userName}.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          You don’t have access to any Workers or Accounts yet. When an
          Administrator or Account Owner adds you, your overview will appear
          here.
        </p>
      </section>
    );
  }

  if (data.isAdmin) {
    return <AdminEditorialView data={data} onNavigate={onNavigate} />;
  }

  const showBothSides =
    (data.activeAccounts.length > 0 || data.archivedAccounts.length > 0) &&
    data.hasWorkerHat;

  const accountsSection =
    data.activeAccounts.length > 0 || data.archivedAccounts.length > 0 ? (
      <section className="flex flex-col gap-6">
        {/* Hairline section header + inline Account tabs/switcher + quick links */}
        <div className="flex flex-col gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {showBothSides && (
                <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  {data.selectedAccount
                    ? data.selectedAccount.name
                    : data.activeAccounts.length === 1
                      ? data.activeAccounts[0].name
                      : "Accounts"}
                </h2>
              )}
              {data.activeAccounts.length >= 2 && (
                <div
                  role="tablist"
                  aria-label="Filter by Account"
                  className="flex flex-wrap items-center gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={data.selectedAccountId === null}
                    onClick={() => onSelectAccount(null)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      data.selectedAccountId === null
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    All Accounts
                  </button>
                  {data.activeAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      role="tab"
                      aria-selected={data.selectedAccountId === acc.id}
                      onClick={() => onSelectAccount(acc.id)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        data.selectedAccountId === acc.id
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {acc.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Slim inline quick-link */}
            <AccountsInlineLinksB data={data} onNavigate={onNavigate} />
          </div>
        </div>

        {/* Asymmetric 2-col split: primary action queues (left) + reference rail (right) */}
        {data.activeAccounts.length > 0 && (
          <div className="grid gap-10 xl:grid-cols-[minmax(0,1.65fr)_minmax(19rem,1fr)]">
            {/* Primary column: Leave to decide + Active Pay runs */}
            <div className="flex flex-col gap-8">
              {data.hasWorkforceHat &&
                (data.timeLoading ||
                  data.timeMaintenance ||
                  data.leaveToDecide.length > 0) && (
                  <EditorialBlock
                    title="Leave to decide"
                    count={
                      data.timeLoading || data.timeMaintenance
                        ? undefined
                        : data.leaveToDecide.length
                    }
                    actionHref={
                      data.selectedAccountId
                        ? `/time/team?decide=1&account=${data.selectedAccountId}`
                        : "/time/team?decide=1"
                    }
                    actionLabel="Open queue"
                    onNavigate={onNavigate}
                  >
                    {data.timeMaintenance ? (
                      <TimeMaintenanceNotice />
                    ) : data.timeLoading ? (
                      <TimeColdStartNotice />
                    ) : (
                      <ul className="divide-y divide-border/80">
                        {data.leaveToDecide.map((row) => (
                          <li key={row.id}>
                            <ProtoLink
                              href={row.href}
                              onNavigate={onNavigate}
                              className="group -mx-2 flex flex-wrap items-center justify-between gap-3 rounded-md px-2 py-3 transition-colors hover:bg-muted/40"
                            >
                              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                <span className="font-medium text-foreground">
                                  {row.workerName}
                                </span>
                                <span className="text-sm text-muted-foreground">
                                  {row.type}
                                </span>
                                {!data.selectedAccountId &&
                                  data.activeAccounts.length >= 2 && (
                                    <Badge variant="outline">
                                      {row.accountName}
                                    </Badge>
                                  )}
                                {row.warning && (
                                  <WarningChip text={row.warning} />
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
                                <span className="font-medium text-foreground">
                                  {row.dateRange}
                                </span>
                                <span>({row.duration})</span>
                                <ChevronRightIcon className="size-4 opacity-40 group-hover:opacity-100" />
                              </div>
                            </ProtoLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </EditorialBlock>
                )}

              {data.hasPayrollHat && (
                <EditorialPayRunsB
                  data={data}
                  showAccountTag={
                    !data.selectedAccountId && data.activeAccounts.length >= 2
                  }
                  onNavigate={onNavigate}
                />
              )}
            </div>

            {/* Right reference rail: Who's off + Workforce snapshot + Entities & Pay groups */}
            <aside className="flex flex-col gap-8 xl:border-l xl:border-border xl:pl-8">
              {data.hasWorkforceHat && (
                <EditorialBlock
                  title="Who’s off"
                  subtitle="Today & next 14 days"
                  actionHref={
                    data.selectedAccountId
                      ? `/time/team?account=${data.selectedAccountId}`
                      : "/time/team"
                  }
                  actionLabel="Team"
                  onNavigate={onNavigate}
                >
                  {data.timeMaintenance ? (
                    <TimeMaintenanceNotice />
                  ) : data.timeLoading ? (
                    <TimeColdStartNotice compact />
                  ) : data.whosOff.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No one is off over the next 14 days.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {(["today", "upcoming"] as const).map((bucket) => {
                        const rows = data.whosOff.filter(
                          (r) => r.bucket === bucket,
                        );
                        if (rows.length === 0) return null;
                        return (
                          <div key={bucket} className="flex flex-col gap-1.5">
                            <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                              {bucket === "today"
                                ? "Off today"
                                : "Next 14 days"}
                            </p>
                            <ul className="flex flex-col gap-1">
                              {rows.map((row) => (
                                <li key={row.id}>
                                  <ProtoLink
                                    href={row.href}
                                    onNavigate={onNavigate}
                                    className="-mx-1.5 flex items-baseline justify-between gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/40"
                                  >
                                    <span className="truncate font-medium">
                                      {row.workerName}
                                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                        {row.type}
                                      </span>
                                    </span>
                                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                      {row.dateRange}
                                    </span>
                                  </ProtoLink>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </EditorialBlock>
              )}

              {data.hasWorkforceHat && (
                <EditorialBlock
                  title="Workforce"
                  actionHref={
                    data.selectedAccountId
                      ? `/account/accounts/${data.selectedAccountId}`
                      : "/worker"
                  }
                  actionLabel="Directory"
                  onNavigate={onNavigate}
                >
                  <div className="flex items-baseline gap-2.5 pb-3">
                    <span className="text-2xl font-semibold tabular-nums">
                      {data.workforceSnapshot.totalWorkers}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Workers
                      {data.workforceSnapshot.onLeave > 0 &&
                        ` · ${data.workforceSnapshot.onLeave} On leave`}
                      {data.workforceSnapshot.inactive > 0 &&
                        ` · ${data.workforceSnapshot.inactive} Inactive`}
                    </span>
                  </div>
                  {data.workforceSnapshot.starters.length === 0 &&
                  data.workforceSnapshot.leavers.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No starters or leavers in the next 30 days.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3 border-t border-border/70 pt-3">
                      {data.workforceSnapshot.starters.length > 0 && (
                        <div className="flex flex-col gap-1">
                          <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                            Starters (30d)
                          </p>
                          {data.workforceSnapshot.starters.map((s) => (
                            <ProtoLink
                              key={s.id}
                              href={s.href}
                              onNavigate={onNavigate}
                              className="-mx-1.5 flex justify-between gap-2 rounded-md px-1.5 py-0.5 text-sm hover:bg-muted/40"
                            >
                              <span className="truncate">{s.workerName}</span>
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {s.date}
                              </span>
                            </ProtoLink>
                          ))}
                        </div>
                      )}
                      {data.workforceSnapshot.leavers.length > 0 && (
                        <div className="flex flex-col gap-1">
                          <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                            Leavers (30d)
                          </p>
                          {data.workforceSnapshot.leavers.map((l) => (
                            <ProtoLink
                              key={l.id}
                              href={l.href}
                              onNavigate={onNavigate}
                              className="-mx-1.5 flex justify-between gap-2 rounded-md px-1.5 py-0.5 text-sm hover:bg-muted/40"
                            >
                              <span className="truncate">{l.workerName}</span>
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {l.date}
                              </span>
                            </ProtoLink>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </EditorialBlock>
              )}

              {data.hasPayrollHat && (
                <EditorialBlock
                  title="Entities & Pay groups"
                  actionHref={
                    data.selectedAccountId
                      ? `/entities/entities?belongsTo=${data.selectedAccountId}`
                      : "/entities/entities"
                  }
                  actionLabel="Entities"
                  onNavigate={onNavigate}
                >
                  <p className="pb-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground tabular-nums">
                      {data.entitiesSummary.legalEntityCount}
                    </span>{" "}
                    Legal Entities
                    {data.entitiesSummary.eorCount > 0 &&
                      ` (${data.entitiesSummary.eorCount} EOR)`}{" "}
                    ·{" "}
                    <span className="font-semibold text-foreground tabular-nums">
                      {data.entitiesSummary.payGroupCount}
                    </span>{" "}
                    Pay groups
                  </p>
                  <ul className="divide-y divide-border/70">
                    {data.entitiesSummary.entities.map((ent) => (
                      <li key={ent.id}>
                        <ProtoLink
                          href={ent.href}
                          onNavigate={onNavigate}
                          className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-2 text-sm hover:bg-muted/40"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Flag
                              country={ent.country}
                              decorative
                              className="h-3 w-4.5 shrink-0 rounded-[2px]"
                            />
                            <span className="truncate font-medium">
                              {ent.name}
                            </span>
                            {ent.isEor && (
                              <Badge variant="secondary">EOR</Badge>
                            )}
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {ent.payGroupCount} pg
                          </span>
                        </ProtoLink>
                      </li>
                    ))}
                  </ul>
                </EditorialBlock>
              )}
            </aside>
          </div>
        )}
      </section>
    ) : null;

  const myWorkSection = data.worker ? (
    <section className="flex flex-col gap-6">
      {/* Slim Worker hairline header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          {showBothSides && (
            <>
              <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                My work
              </h2>
              <span className="text-border">/</span>
            </>
          )}
          <span className="font-medium">{data.worker.name}</span>
          <Badge variant="secondary">{data.worker.status}</Badge>
          <span className="text-xs text-muted-foreground">
            {data.worker.accountName}
          </span>
          <Flag
            country={data.worker.country}
            decorative
            className="h-3.5 w-5 rounded-[2px]"
          />
        </div>
        <ProtoLink
          href={data.worker.href}
          onNavigate={onNavigate}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          My Worker record <ArrowRightIcon className="size-4" />
        </ProtoLink>
      </div>

      {/* Asymmetric split: Coming up (wide left) + Balances & Timesheet (right rail) */}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1.65fr)_minmax(19rem,1fr)]">
        <EditorialBlock
          title="Coming up"
          subtitle="Next 60 days"
          actionHref="/time/my-time-off"
          actionLabel="View all in Time"
          onNavigate={onNavigate}
        >
          {data.timeMaintenance ? (
            <TimeMaintenanceNotice />
          ) : data.timeLoading ? (
            <TimeColdStartNotice />
          ) : (
            <ul className="divide-y divide-border/80">
              {data.worker.comingUp.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-4 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-20 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                      {item.dateRange}
                    </span>
                    <span className="truncate font-medium">{item.title}</span>
                    {item.duration && (
                      <span className="text-xs text-muted-foreground">
                        {item.duration}
                      </span>
                    )}
                  </div>
                  <ComingUpBadge kind={item.kind} />
                </li>
              ))}
            </ul>
          )}
        </EditorialBlock>

        <aside className="flex flex-col gap-8 xl:border-l xl:border-border xl:pl-8">
          <EditorialBlock
            title="Balances"
            actionHref="/time/my-time-off"
            actionLabel="My time off"
            onNavigate={onNavigate}
          >
            {data.timeMaintenance ? (
              <TimeMaintenanceNotice />
            ) : data.timeLoading ? (
              <TimeColdStartNotice compact />
            ) : (
              <ul className="divide-y divide-border/70">
                {data.worker.balances.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0"
                  >
                    <div>
                      <p className="text-sm font-medium">{b.type}</p>
                      {b.subline && (
                        <p className="text-xs text-muted-foreground">
                          {b.subline}
                        </p>
                      )}
                    </div>
                    <span className="text-base font-semibold tabular-nums">
                      {b.remaining}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </EditorialBlock>

          {data.worker.timesheet && (
            <EditorialBlock
              title="Timesheet"
              subtitle="This week"
              actionHref="/time/timesheet"
              actionLabel="Open timesheet"
              onNavigate={onNavigate}
            >
              {data.timeMaintenance ? (
                <TimeMaintenanceNotice />
              ) : data.timeLoading ? (
                <TimeColdStartNotice compact />
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-semibold tabular-nums">
                      {data.worker.timesheet.recordedDays} of{" "}
                      {data.worker.timesheet.expectedDays} days
                    </span>
                    {data.worker.timesheet.missingDays > 0 && (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        {data.worker.timesheet.missingDays} missing
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Today: {data.worker.timesheet.todayStatus}
                  </p>
                </div>
              )}
            </EditorialBlock>
          )}
        </aside>
      </div>
    </section>
  ) : null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 pb-20">
      <AttentionStripB items={data.attention} onNavigate={onNavigate} />
      {data.invertMyWorkFirst ? (
        <>
          {myWorkSection}
          {accountsSection}
        </>
      ) : (
        <>
          {accountsSection}
          {myWorkSection}
        </>
      )}
    </div>
  );
}

function EditorialBlock({
  title,
  subtitle,
  count,
  badge,
  actionHref,
  actionLabel,
  onNavigate,
  children,
}: {
  title: string;
  subtitle?: string;
  count?: number;
  badge?: React.ReactNode;
  actionHref: string;
  actionLabel: string;
  onNavigate: (href: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {count !== undefined && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
          {subtitle && (
            <span className="text-xs text-muted-foreground">{subtitle}</span>
          )}
          {badge}
        </div>
        <ProtoLink
          href={actionHref}
          onNavigate={onNavigate}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          {actionLabel} <ArrowRightIcon className="size-4" />
        </ProtoLink>
      </div>
      {children}
    </div>
  );
}

function AttentionStripB({
  items,
  onNavigate,
}: {
  items: readonly AttentionItem[];
  onNavigate: (href: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section
      aria-label="Needs attention"
      className="flex flex-col gap-2 border-l-2 border-amber-500 pl-4"
    >
      <h2 className="text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
        Needs attention ({items.length})
      </h2>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const icon =
            item.severity === "critical" ? (
              <ExclamationCircleIcon className="size-4 shrink-0 text-destructive" />
            ) : item.severity === "warning" ? (
              <ExclamationTriangleIcon className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <InformationCircleIcon className="size-4 shrink-0 text-muted-foreground" />
            );

          const inner = (
            <span className="flex items-center gap-2 text-sm">
              {icon}
              <span className="font-medium text-foreground">{item.label}</span>
              {item.detail && (
                <span className="text-xs text-muted-foreground">
                  — {item.detail}
                </span>
              )}
              {item.href && (
                <ArrowRightIcon className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              )}
            </span>
          );

          return (
            <li key={item.id}>
              {item.href ? (
                <ProtoLink
                  href={item.href}
                  onNavigate={onNavigate}
                  className="group inline-flex rounded-md py-0.5 hover:underline"
                >
                  {inner}
                </ProtoLink>
              ) : (
                <div className="py-0.5">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AccountsInlineLinksB({
  data,
  onNavigate,
}: {
  data: ResolvedHomeData;
  onNavigate: (href: string) => void;
}) {
  if (data.activeAccounts.length === 0 && data.archivedAccounts.length > 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {data.archivedAccounts.map((acc) => (
          <ProtoLink
            key={acc.id}
            href={`/account/accounts/${acc.id}`}
            onNavigate={onNavigate}
            className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground hover:underline"
          >
            {acc.name}
            <ArchivedBadge />
          </ProtoLink>
        ))}
      </div>
    );
  }
  const single =
    data.selectedAccount ??
    (data.activeAccounts.length === 1 ? data.activeAccounts[0] : null);
  if (single) {
    return (
      <ProtoLink
        href={`/account/accounts/${single.id}`}
        onNavigate={onNavigate}
        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        Open {single.name} <ArrowRightIcon className="size-4" />
      </ProtoLink>
    );
  }
  return (
    <ProtoLink
      href="/account"
      onNavigate={onNavigate}
      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
    >
      {data.activeAccounts.length > 4
        ? `View all ${data.activeAccounts.length} Accounts`
        : "Manage Accounts"}{" "}
      <ArrowRightIcon className="size-4" />
    </ProtoLink>
  );
}

function EditorialPayRunsB({
  data,
  showAccountTag,
  onNavigate,
}: {
  data: ResolvedHomeData;
  showAccountTag: boolean;
  onNavigate: (href: string) => void;
}) {
  return (
    <EditorialBlock
      title="Active Pay runs"
      badge={
        data.maintenanceApps.includes("track") ? (
          <MaintenanceBadge app="Track" />
        ) : undefined
      }
      actionHref={
        data.selectedAccountId
          ? `/track/pay-runs?account=${data.selectedAccountId}`
          : "/track/pay-runs"
      }
      actionLabel="View all in Track"
      onNavigate={onNavigate}
    >
      {data.activePayRuns.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No active pay runs.{" "}
          <ProtoLink
            href="/entities/schedules"
            onNavigate={onNavigate}
            className="font-medium text-foreground hover:underline"
          >
            View Schedules
          </ProtoLink>
        </p>
      ) : (
        <ul className="divide-y divide-border/80">
          {data.activePayRuns.map((pr) => (
            <li key={pr.id}>
              <ProtoLink
                href={pr.href}
                onNavigate={onNavigate}
                className="group -mx-2 flex flex-col gap-1 rounded-md px-2 py-3 transition-colors hover:bg-muted/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">
                      {pr.payGroup}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {pr.legalEntity}
                    </span>
                    {pr.cycleKind && (
                      <Badge variant="outline">{pr.cycleKind}</Badge>
                    )}
                    {pr.archivedParent && <ArchivedBadge />}
                  </div>
                  <PayRunStatusBadge status={pr.status} overdue={pr.overdue} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    Next milestone:{" "}
                    <span className="text-foreground">{pr.nextMilestone}</span>{" "}
                    · {pr.nextMilestoneDate}
                  </span>
                  <div className="flex items-center gap-2">
                    {(pr.tagKind !== "account" || showAccountTag) && (
                      <Badge
                        variant={
                          pr.tagKind === "eor" || pr.tagKind === "internal"
                            ? "secondary"
                            : "outline"
                        }
                      >
                        {pr.tag}
                      </Badge>
                    )}
                    <span className="font-medium text-foreground tabular-nums">
                      Pay {pr.payDate}
                    </span>
                  </div>
                </div>
              </ProtoLink>
            </li>
          ))}
        </ul>
      )}
    </EditorialBlock>
  );
}

function AdminEditorialView({
  data,
  onNavigate,
}: {
  data: ResolvedHomeData;
  onNavigate: (href: string) => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 pb-20">
      <AttentionStripB items={data.attention} onNavigate={onNavigate} />

      {/* Borderless hairline 4-up metric band */}
      <section
        aria-label="Key figures"
        className="grid grid-cols-2 gap-6 border-y border-border py-5 xl:grid-cols-4"
      >
        {data.adminKpis.map((kpi) => (
          <ProtoLink
            key={kpi.label}
            href={kpi.href}
            onNavigate={onNavigate}
            className="group -m-2 flex flex-col gap-1 rounded-md p-2 hover:bg-muted/40"
          >
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              {kpi.label}
              {kpi.maintenanceApp &&
                data.maintenanceApps.includes(kpi.maintenanceApp) && (
                  <MaintenanceBadge app={kpi.maintenanceApp} />
                )}
            </span>
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {kpi.value}
            </span>
            <span
              className={cn(
                "text-xs",
                kpi.tone === "warning"
                  ? "font-medium text-amber-700 dark:text-amber-400"
                  : "text-muted-foreground",
              )}
            >
              {kpi.detail}
            </span>
          </ProtoLink>
        ))}
      </section>

      {/* Asymmetric split: Active Pay runs (left) + Workforce changes (right rail) */}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1.65fr)_minmax(19rem,1fr)]">
        <EditorialPayRunsB
          data={data}
          showAccountTag={true}
          onNavigate={onNavigate}
        />

        <aside className="xl:border-l xl:border-border xl:pl-8">
          <EditorialBlock
            title="Workforce changes"
            subtitle="Next 30 days"
            actionHref="/worker"
            actionLabel="Workers"
            onNavigate={onNavigate}
          >
            {data.adminWorkforceChanges.starters.length === 0 &&
            data.adminWorkforceChanges.leavers.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No upcoming starters or leavers in the next 30 days.
              </p>
            ) : (
              <div className="flex flex-col gap-5">
                {data.adminWorkforceChanges.starters.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                      Upcoming starters
                    </p>
                    <ul className="divide-y divide-border/70">
                      {data.adminWorkforceChanges.starters.map((row) => (
                        <li key={row.id}>
                          <ProtoLink
                            href={row.href}
                            onNavigate={onNavigate}
                            className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-2 text-sm hover:bg-muted/40"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-medium">
                                {row.workerName}
                              </span>
                              <Badge
                                variant={
                                  row.unallocated ? "secondary" : "outline"
                                }
                              >
                                {row.accountTag}
                              </Badge>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                              {row.date}
                            </span>
                          </ProtoLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {data.adminWorkforceChanges.leavers.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                      Upcoming leavers
                    </p>
                    <ul className="divide-y divide-border/70">
                      {data.adminWorkforceChanges.leavers.map((row) => (
                        <li key={row.id}>
                          <ProtoLink
                            href={row.href}
                            onNavigate={onNavigate}
                            className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-2 text-sm hover:bg-muted/40"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-medium">
                                {row.workerName}
                              </span>
                              <Badge variant="outline">{row.accountTag}</Badge>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                              {row.date}
                            </span>
                          </ProtoLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </EditorialBlock>
        </aside>
      </div>
    </div>
  );
}
