/**
 * PROTOTYPE VARIANT A — "Structured Cards"
 *
 * Classic bounded shadcn Card rhythm on a balanced 2-column grid, full-width
 * top Needs attention banner card, 4-up KPI cards for Admin, and clear section
 * headers with an inline Account switcher and slim quick-link bar.
 */

import * as React from "react";
import {
  ArrowRightIcon,
  BuildingOffice2Icon,
  ChevronRightIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  UserCircleIcon,
} from "@heroicons/react/16/solid";

import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@poc/ui/components/card";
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

export interface VariantProps {
  data: ResolvedHomeData;
  onSelectAccount: (accountId: string | null) => void;
  onNavigate: (href: string) => void;
}

export function VariantA({ data, onSelectAccount, onNavigate }: VariantProps) {
  if (data.ownsNothing) {
    return (
      <section className="flex flex-col gap-1.5 py-4">
        <p className="text-lg font-medium">Hello, {data.userName}.</p>
        <p className="max-w-lg text-sm text-muted-foreground">
          You don’t have access to any Workers or Accounts yet. When an
          Administrator or Account Owner adds you, your overview will appear
          here.
        </p>
      </section>
    );
  }

  if (data.isAdmin) {
    return <AdminCardsView data={data} onNavigate={onNavigate} />;
  }

  const showBothSides =
    (data.activeAccounts.length > 0 || data.archivedAccounts.length > 0) &&
    data.hasWorkerHat;

  const accountsSection =
    data.activeAccounts.length > 0 || data.archivedAccounts.length > 0 ? (
      <section className="flex flex-col gap-4">
        {/* Section header + shared Account switcher + slim quick-link bar */}
        <div className="flex flex-col gap-3">
          {(showBothSides || data.activeAccounts.length >= 2) && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {showBothSides ? (
                <h2 className="text-sm font-semibold tracking-tight text-foreground">
                  {data.selectedAccount
                    ? data.selectedAccount.name
                    : data.activeAccounts.length === 1
                      ? data.activeAccounts[0].name
                      : "Accounts"}
                </h2>
              ) : (
                <span />
              )}
              {data.activeAccounts.length >= 2 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Scope</span>
                  <select
                    aria-label="Filter by Account"
                    value={data.selectedAccountId ?? ""}
                    onChange={(e) => onSelectAccount(e.target.value || null)}
                    className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm font-medium text-foreground shadow-xs outline-none focus:ring-2 focus:ring-ring/50"
                  >
                    <option value="">All Accounts</option>
                    {data.activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {/* Slim Accounts quick-link bar */}
          <AccountsBarA data={data} onNavigate={onNavigate} />
        </div>

        {/* Interleaved Account panels in 2-column Card grid */}
        {data.activeAccounts.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            {data.hasWorkforceHat &&
              (data.timeLoading ||
                data.timeMaintenance ||
                data.leaveToDecide.length > 0) && (
                <Card>
                  <CardHeader>
                    <CardTitle>Leave to decide</CardTitle>
                    <CardAction>
                      <ProtoLink
                        href={
                          data.selectedAccountId
                            ? `/time/team?decide=1&account=${data.selectedAccountId}`
                            : "/time/team?decide=1"
                        }
                        onNavigate={onNavigate}
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        View all <ArrowRightIcon className="size-4" />
                      </ProtoLink>
                    </CardAction>
                  </CardHeader>
                  <CardContent>
                    {data.timeMaintenance ? (
                      <TimeMaintenanceNotice />
                    ) : data.timeLoading ? (
                      <TimeColdStartNotice />
                    ) : (
                      <ul className="divide-y divide-border">
                        {data.leaveToDecide.map((row) => (
                          <li
                            key={row.id}
                            className="py-2.5 first:pt-0 last:pb-0"
                          >
                            <ProtoLink
                              href={row.href}
                              onNavigate={onNavigate}
                              className="group -mx-1.5 flex items-start justify-between gap-3 rounded-md px-1.5 py-1 hover:bg-muted/50"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-foreground">
                                    {row.workerName}
                                  </span>
                                  {!data.selectedAccountId &&
                                    data.activeAccounts.length >= 2 && (
                                      <Badge variant="outline">
                                        {row.accountName}
                                      </Badge>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {row.type} · {row.dateRange} ({row.duration})
                                </p>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                {row.warning && (
                                  <WarningChip text={row.warning} />
                                )}
                              </div>
                            </ProtoLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              )}

            {data.hasPayrollHat && (
              <ActivePayRunsCardA
                data={data}
                showAccountTag={
                  !data.selectedAccountId && data.activeAccounts.length >= 2
                }
                onNavigate={onNavigate}
              />
            )}

            {data.hasWorkforceHat && (
              <Card>
                <CardHeader>
                  <CardTitle>Who’s off</CardTitle>
                  <CardDescription>Today and next 14 days</CardDescription>
                  <CardAction>
                    <ProtoLink
                      href={
                        data.selectedAccountId
                          ? `/time/team?account=${data.selectedAccountId}`
                          : "/time/team"
                      }
                      onNavigate={onNavigate}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      View all in Time <ArrowRightIcon className="size-4" />
                    </ProtoLink>
                  </CardAction>
                </CardHeader>
                <CardContent>
                  {data.timeMaintenance ? (
                    <TimeMaintenanceNotice />
                  ) : data.timeLoading ? (
                    <TimeColdStartNotice />
                  ) : data.whosOff.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No one is off over the next 14 days.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {(["today", "upcoming"] as const).map((bucket) => {
                        const rows = data.whosOff.filter(
                          (r) => r.bucket === bucket,
                        );
                        if (rows.length === 0) return null;
                        return (
                          <div key={bucket} className="flex flex-col gap-1.5">
                            <h3 className="text-xs font-medium text-muted-foreground">
                              {bucket === "today"
                                ? "Off today"
                                : "Next 14 days"}
                            </h3>
                            <ul className="divide-y divide-border">
                              {rows.map((row) => (
                                <li
                                  key={row.id}
                                  className="py-2 first:pt-0 last:pb-0"
                                >
                                  <ProtoLink
                                    href={row.href}
                                    onNavigate={onNavigate}
                                    className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5 hover:bg-muted/50"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-medium">
                                        {row.workerName}
                                      </span>
                                      <span className="ml-2 text-xs text-muted-foreground">
                                        {row.type}
                                      </span>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      {!data.selectedAccountId &&
                                        data.activeAccounts.length >= 2 && (
                                          <Badge variant="outline">
                                            {row.accountName}
                                          </Badge>
                                        )}
                                      <span className="text-xs text-muted-foreground tabular-nums">
                                        {row.dateRange}
                                      </span>
                                    </div>
                                  </ProtoLink>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {data.hasWorkforceHat && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span>Workforce snapshot</span>
                    {data.maintenanceApps.includes("worker") && (
                      <MaintenanceBadge app="Worker" />
                    )}
                  </CardTitle>
                  <CardDescription>
                    {data.workforceSnapshot.totalWorkers} Workers
                    {data.workforceSnapshot.onLeave > 0 &&
                      ` · ${data.workforceSnapshot.onLeave} On leave`}
                    {data.workforceSnapshot.inactive > 0 &&
                      ` · ${data.workforceSnapshot.inactive} Inactive`}
                  </CardDescription>
                  <CardAction>
                    <ProtoLink
                      href={
                        data.selectedAccountId
                          ? `/account/accounts/${data.selectedAccountId}`
                          : "/worker"
                      }
                      onNavigate={onNavigate}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      View Workers <ArrowRightIcon className="size-4" />
                    </ProtoLink>
                  </CardAction>
                </CardHeader>
                <CardContent>
                  {data.workforceSnapshot.starters.length === 0 &&
                  data.workforceSnapshot.leavers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No upcoming starters or leavers in the next 30 days.
                    </p>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {data.workforceSnapshot.starters.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <h3 className="text-xs font-medium text-muted-foreground">
                            Upcoming starters (30d)
                          </h3>
                          <ul className="flex flex-col gap-1">
                            {data.workforceSnapshot.starters.map((s) => (
                              <li key={s.id}>
                                <ProtoLink
                                  href={s.href}
                                  onNavigate={onNavigate}
                                  className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/50"
                                >
                                  <span className="truncate font-medium">
                                    {s.workerName}
                                  </span>
                                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                    {s.date}
                                  </span>
                                </ProtoLink>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {data.workforceSnapshot.leavers.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <h3 className="text-xs font-medium text-muted-foreground">
                            Upcoming leavers (30d)
                          </h3>
                          <ul className="flex flex-col gap-1">
                            {data.workforceSnapshot.leavers.map((l) => (
                              <li key={l.id}>
                                <ProtoLink
                                  href={l.href}
                                  onNavigate={onNavigate}
                                  className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/50"
                                >
                                  <span className="truncate font-medium">
                                    {l.workerName}
                                  </span>
                                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                    {l.date}
                                  </span>
                                </ProtoLink>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {data.hasPayrollHat && (
              <Card>
                <CardHeader>
                  <CardTitle>Entities & Pay groups</CardTitle>
                  <CardDescription>
                    {data.entitiesSummary.legalEntityCount} Legal Entities
                    {data.entitiesSummary.eorCount > 0 &&
                      ` (${data.entitiesSummary.eorCount} Employer of record)`}{" "}
                    · {data.entitiesSummary.payGroupCount} Pay groups
                  </CardDescription>
                  <CardAction>
                    <ProtoLink
                      href={
                        data.selectedAccountId
                          ? `/entities/entities?belongsTo=${data.selectedAccountId}`
                          : "/entities/entities"
                      }
                      onNavigate={onNavigate}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      View all in Entities <ArrowRightIcon className="size-4" />
                    </ProtoLink>
                  </CardAction>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-border">
                    {data.entitiesSummary.entities.map((ent) => (
                      <li key={ent.id} className="py-2 first:pt-0 last:pb-0">
                        <ProtoLink
                          href={ent.href}
                          onNavigate={onNavigate}
                          className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-1 hover:bg-muted/50"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Flag
                              country={ent.country}
                              decorative
                              className="h-3.5 w-5 shrink-0 rounded-[2px]"
                            />
                            <span className="truncate font-medium">
                              {ent.name}
                            </span>
                            {(ent.isEor ||
                              (!data.selectedAccountId &&
                                data.activeAccounts.length >= 2)) && (
                              <Badge
                                variant={ent.isEor ? "secondary" : "outline"}
                              >
                                {ent.tag}
                              </Badge>
                            )}
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {ent.payGroupCount}{" "}
                            {ent.payGroupCount === 1
                              ? "Pay group"
                              : "Pay groups"}
                          </span>
                        </ProtoLink>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </section>
    ) : null;

  const myWorkSection = data.worker ? (
    <section className="flex flex-col gap-4">
      {showBothSides && (
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          My work
        </h2>
      )}

      {/* Slim Worker record bar */}
      <ProtoLink
        href={data.worker.href}
        onNavigate={onNavigate}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm shadow-xs transition-colors hover:bg-muted/40"
      >
        <div className="flex items-center gap-2.5">
          <UserCircleIcon className="size-4 text-muted-foreground" />
          <span className="font-medium">{data.worker.name}</span>
          <Badge variant="secondary">{data.worker.status}</Badge>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">
            {data.worker.accountName}
          </span>
          <Flag
            country={data.worker.country}
            decorative
            className="h-3.5 w-5 rounded-[2px]"
          />
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          My Worker record <ChevronRightIcon className="size-4" />
        </span>
      </ProtoLink>

      {/* Worker panels: 3-column grid on xl, 2-column on lg */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Balances</CardTitle>
            <CardAction>
              <ProtoLink
                href="/time/my-time-off"
                onNavigate={onNavigate}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                My time off <ArrowRightIcon className="size-4" />
              </ProtoLink>
            </CardAction>
          </CardHeader>
          <CardContent>
            {data.timeMaintenance ? (
              <TimeMaintenanceNotice />
            ) : data.timeLoading ? (
              <TimeColdStartNotice />
            ) : (
              <ul className="divide-y divide-border">
                {data.worker.balances.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">{b.type}</p>
                      {b.subline && (
                        <p className="text-xs text-muted-foreground">
                          {b.subline}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-base font-semibold tabular-nums">
                      {b.remaining}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Coming up</CardTitle>
            <CardDescription>Next 60 days</CardDescription>
            <CardAction>
              <ProtoLink
                href="/time/my-time-off"
                onNavigate={onNavigate}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                View all in Time <ArrowRightIcon className="size-4" />
              </ProtoLink>
            </CardAction>
          </CardHeader>
          <CardContent>
            {data.timeMaintenance ? (
              <TimeMaintenanceNotice />
            ) : data.timeLoading ? (
              <TimeColdStartNotice />
            ) : (
              <ul className="divide-y divide-border">
                {data.worker.comingUp.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {item.dateRange}
                        {item.duration && ` · ${item.duration}`}
                      </p>
                    </div>
                    <ComingUpBadge kind={item.kind} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {data.worker.timesheet && (
          <Card>
            <CardHeader>
              <CardTitle>Timesheet</CardTitle>
              <CardDescription>This week</CardDescription>
              <CardAction>
                <ProtoLink
                  href="/time/timesheet"
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  My timesheet <ArrowRightIcon className="size-4" />
                </ProtoLink>
              </CardAction>
            </CardHeader>
            <CardContent>
              {data.timeMaintenance ? (
                <TimeMaintenanceNotice />
              ) : data.timeLoading ? (
                <TimeColdStartNotice />
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-semibold tabular-nums">
                      {data.worker.timesheet.recordedDays} /{" "}
                      {data.worker.timesheet.expectedDays}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      days recorded
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                      <span>Missing</span>
                      <span
                        className={cn(
                          "font-medium tabular-nums",
                          data.worker.timesheet.missingDays > 0
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-foreground",
                        )}
                      >
                        {data.worker.timesheet.missingDays} days
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Today</span>
                      <span className="font-medium text-foreground">
                        {data.worker.timesheet.todayStatus}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </section>
  ) : null;

  return (
    <div className="flex flex-col gap-8 pb-20">
      <AttentionBannerA items={data.attention} onNavigate={onNavigate} />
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

function AttentionBannerA({
  items,
  onNavigate,
}: {
  items: readonly AttentionItem[];
  onNavigate: (href: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <Card
      size="sm"
      className="border-amber-500/30 bg-amber-500/[0.04] ring-amber-500/25"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ExclamationTriangleIcon className="size-4 text-amber-600 dark:text-amber-400" />
          <span>Needs attention</span>
          <Badge variant="secondary">{items.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border/70">
          {items.map((item) => {
            const icon =
              item.severity === "critical" ? (
                <ExclamationCircleIcon className="size-4 shrink-0 text-destructive" />
              ) : item.severity === "warning" ? (
                <ExclamationTriangleIcon className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <InformationCircleIcon className="size-4 shrink-0 text-muted-foreground" />
              );

            const content = (
              <div className="flex items-center justify-between gap-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  {icon}
                  <span className="truncate text-sm font-medium text-foreground">
                    {item.label}
                  </span>
                  {item.detail && (
                    <span className="text-xs text-muted-foreground">
                      ({item.detail})
                    </span>
                  )}
                </div>
                {item.href && (
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                )}
              </div>
            );

            return (
              <li key={item.id} className="first:[&>*]:pt-0 last:[&>*]:pb-0">
                {item.href ? (
                  <ProtoLink
                    href={item.href}
                    onNavigate={onNavigate}
                    className="-mx-2 block rounded-md px-2 hover:bg-muted/60"
                  >
                    {content}
                  </ProtoLink>
                ) : (
                  content
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function AccountsBarA({
  data,
  onNavigate,
}: {
  data: ResolvedHomeData;
  onNavigate: (href: string) => void;
}) {
  // All archived fallback
  if (data.activeAccounts.length === 0 && data.archivedAccounts.length > 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-sm">
        <BuildingOffice2Icon className="size-4 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">
          Archived Accounts:
        </span>
        {data.archivedAccounts.map((acc) => (
          <ProtoLink
            key={acc.id}
            href={`/account/accounts/${acc.id}`}
            onNavigate={onNavigate}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium hover:bg-muted"
          >
            {acc.name}
            <ArchivedBadge />
          </ProtoLink>
        ))}
      </div>
    );
  }

  // Scoped to 1 Account (or managing 1)
  const single =
    data.selectedAccount ??
    (data.activeAccounts.length === 1 ? data.activeAccounts[0] : null);
  if (single) {
    return (
      <ProtoLink
        href={`/account/accounts/${single.id}`}
        onNavigate={onNavigate}
        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm shadow-xs transition-colors hover:bg-muted/40"
      >
        <div className="flex items-center gap-2">
          <BuildingOffice2Icon className="size-4 text-muted-foreground" />
          <span className="font-medium">{single.name}</span>
          {data.maintenanceApps.includes("account") && (
            <MaintenanceBadge app="Account" />
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          Open Account <ChevronRightIcon className="size-4" />
        </span>
      </ProtoLink>
    );
  }

  // All Accounts: <= 4 chips, > 4 single "View all N Accounts" link
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <BuildingOffice2Icon className="size-4 text-muted-foreground" />
        {data.activeAccounts.length <= 4 ? (
          data.activeAccounts.map((acc) => (
            <ProtoLink
              key={acc.id}
              href={`/account/accounts/${acc.id}`}
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2.5 py-0.5 text-xs font-medium hover:bg-muted"
            >
              {acc.name}
            </ProtoLink>
          ))
        ) : (
          <ProtoLink
            href="/account"
            onNavigate={onNavigate}
            className="inline-flex items-center gap-1 font-medium hover:underline"
          >
            View all {data.activeAccounts.length} Accounts
            <ArrowRightIcon className="size-4 text-muted-foreground" />
          </ProtoLink>
        )}
      </div>
      {data.activeAccounts.length <= 4 && (
        <ProtoLink
          href="/account"
          onNavigate={onNavigate}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          All Accounts <ChevronRightIcon className="size-4" />
        </ProtoLink>
      )}
    </div>
  );
}

function ActivePayRunsCardA({
  data,
  showAccountTag,
  onNavigate,
}: {
  data: ResolvedHomeData;
  showAccountTag: boolean;
  onNavigate: (href: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span>Active Pay runs</span>
          {data.maintenanceApps.includes("track") && (
            <MaintenanceBadge app="Track" />
          )}
        </CardTitle>
        <CardAction>
          <ProtoLink
            href={
              data.selectedAccountId
                ? `/track/pay-runs?account=${data.selectedAccountId}`
                : "/track/pay-runs"
            }
            onNavigate={onNavigate}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            View all in Track <ArrowRightIcon className="size-4" />
          </ProtoLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        {data.activePayRuns.length === 0 ? (
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>No active pay runs.</span>
            <ProtoLink
              href="/entities/schedules"
              onNavigate={onNavigate}
              className="text-xs font-medium text-foreground hover:underline"
            >
              View Schedules
            </ProtoLink>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {data.activePayRuns.map((pr) => (
              <li key={pr.id} className="py-2.5 first:pt-0 last:pb-0">
                <ProtoLink
                  href={pr.href}
                  onNavigate={onNavigate}
                  className="-mx-1.5 flex flex-col gap-1.5 rounded-md px-1.5 py-1 hover:bg-muted/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="font-medium">{pr.payGroup}</span>
                      <span className="text-xs text-muted-foreground">
                        {pr.legalEntity}
                      </span>
                      {pr.cycleKind && (
                        <Badge variant="outline">{pr.cycleKind}</Badge>
                      )}
                      {pr.archivedParent && <ArchivedBadge />}
                    </div>
                    <PayRunStatusBadge
                      status={pr.status}
                      overdue={pr.overdue}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Next:{" "}
                      <span className="text-foreground">
                        {pr.nextMilestone}
                      </span>{" "}
                      ({pr.nextMilestoneDate})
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
                      <span className="tabular-nums">Pay {pr.payDate}</span>
                    </div>
                  </div>
                </ProtoLink>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AdminCardsView({
  data,
  onNavigate,
}: {
  data: ResolvedHomeData;
  onNavigate: (href: string) => void;
}) {
  return (
    <div className="flex flex-col gap-6 pb-20">
      <AttentionBannerA items={data.attention} onNavigate={onNavigate} />

      {/* 4 KPI cards */}
      <section
        aria-label="Key figures"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {data.adminKpis.map((kpi) => (
          <ProtoLink
            key={kpi.label}
            href={kpi.href}
            onNavigate={onNavigate}
            className="group/link rounded-xl"
          >
            <Card
              size="sm"
              className="h-full transition-colors group-hover/link:bg-muted/50"
            >
              <CardHeader>
                <CardDescription className="flex items-center justify-between gap-2">
                  <span>{kpi.label}</span>
                  {kpi.maintenanceApp &&
                    data.maintenanceApps.includes(kpi.maintenanceApp) && (
                      <MaintenanceBadge app={kpi.maintenanceApp} />
                    )}
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {kpi.value}
                </CardTitle>
              </CardHeader>
              <CardContent
                className={cn(
                  "text-xs",
                  kpi.tone === "warning"
                    ? "font-medium text-amber-700 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              >
                {kpi.detail}
              </CardContent>
            </Card>
          </ProtoLink>
        ))}
      </section>

      {/* 2 Operational panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ActivePayRunsCardA
          data={data}
          showAccountTag={true}
          onNavigate={onNavigate}
        />

        <Card>
          <CardHeader>
            <CardTitle>Workforce changes</CardTitle>
            <CardDescription>Next 30 days</CardDescription>
            <CardAction>
              <ProtoLink
                href="/worker"
                onNavigate={onNavigate}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                View Workers <ArrowRightIcon className="size-4" />
              </ProtoLink>
            </CardAction>
          </CardHeader>
          <CardContent>
            {data.adminWorkforceChanges.starters.length === 0 &&
            data.adminWorkforceChanges.leavers.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No upcoming starters or leavers in the next 30 days.
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {data.adminWorkforceChanges.starters.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-xs font-medium text-muted-foreground">
                      Upcoming starters
                    </h3>
                    <ul className="divide-y divide-border">
                      {data.adminWorkforceChanges.starters.map((row) => (
                        <li key={row.id} className="py-2 first:pt-0 last:pb-0">
                          <ProtoLink
                            href={row.href}
                            onNavigate={onNavigate}
                            className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5 hover:bg-muted/50"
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
                    <h3 className="text-xs font-medium text-muted-foreground">
                      Upcoming leavers
                    </h3>
                    <ul className="divide-y divide-border">
                      {data.adminWorkforceChanges.leavers.map((row) => (
                        <li key={row.id} className="py-2 first:pt-0 last:pb-0">
                          <ProtoLink
                            href={row.href}
                            onNavigate={onNavigate}
                            className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5 hover:bg-muted/50"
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
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
