/**
 * PROTOTYPE VARIANT C — "Compact Command Rail"
 *
 * High-density operational console designed to keep everything above or near
 * the fold: horizontal attention pill ribbon, unified segmented KPI bar for
 * Admin, 12-column tight bento grid with compact tabular rows, and micro-bars
 * for Balances and this week's Mon–Fri Timesheet strip.
 */

import * as React from "react";
import {
  ArrowRightIcon,
  BuildingOffice2Icon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  UserCircleIcon,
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

export function VariantC({ data, onSelectAccount, onNavigate }: VariantProps) {
  if (data.ownsNothing) {
    return (
      <section className="rounded-lg border border-dashed border-border p-6">
        <p className="font-medium">Hello, {data.userName}.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          You don’t have access to any Workers or Accounts yet. When an
          Administrator or Account Owner adds you, your overview will appear
          here.
        </p>
      </section>
    );
  }

  if (data.isAdmin) {
    return <AdminCompactView data={data} onNavigate={onNavigate} />;
  }

  const showBothSides =
    (data.activeAccounts.length > 0 || data.archivedAccounts.length > 0) &&
    data.hasWorkerHat;

  const accountsSection =
    data.activeAccounts.length > 0 || data.archivedAccounts.length > 0 ? (
      <section className="flex flex-col gap-3">
        {/* Tight single-row control strip: label + segmented switcher + quick links */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <BuildingOffice2Icon className="size-4 text-muted-foreground" />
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
                className="inline-flex flex-wrap items-center rounded-md border border-border bg-background p-0.5 text-xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={data.selectedAccountId === null}
                  onClick={() => onSelectAccount(null)}
                  className={cn(
                    "rounded px-2 py-0.5 font-medium transition-colors",
                    data.selectedAccountId === null
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  All ({data.activeAccounts.length})
                </button>
                {data.activeAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    role="tab"
                    aria-selected={data.selectedAccountId === acc.id}
                    onClick={() => onSelectAccount(acc.id)}
                    className={cn(
                      "rounded px-2 py-0.5 font-medium transition-colors",
                      data.selectedAccountId === acc.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {acc.name}
                  </button>
                ))}
              </div>
            )}

            {data.activeAccounts.length === 0 &&
              data.archivedAccounts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {data.archivedAccounts.map((acc) => (
                    <ProtoLink
                      key={acc.id}
                      href={`/account/accounts/${acc.id}`}
                      onNavigate={onNavigate}
                      className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-xs font-medium hover:bg-muted"
                    >
                      {acc.name}
                      <ArchivedBadge />
                    </ProtoLink>
                  ))}
                </div>
              )}
          </div>

          {data.activeAccounts.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              {data.selectedAccount || data.activeAccounts.length === 1 ? (
                <ProtoLink
                  href={`/account/accounts/${(data.selectedAccount ?? data.activeAccounts[0]).id}`}
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                >
                  Open {(data.selectedAccount ?? data.activeAccounts[0]).name}
                  <ArrowRightIcon className="size-4 text-muted-foreground" />
                </ProtoLink>
              ) : (
                <ProtoLink
                  href="/account"
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
                >
                  {data.activeAccounts.length > 4
                    ? `View all ${data.activeAccounts.length} Accounts`
                    : "All Accounts"}
                  <ArrowRightIcon className="size-4" />
                </ProtoLink>
              )}
            </div>
          )}
        </div>

        {/* 12-column dense bento grid */}
        {data.activeAccounts.length > 0 && (
          <div className="grid gap-3 lg:grid-cols-12">
            {/* Leave to decide: 6 cols */}
            {data.hasWorkforceHat &&
              (data.timeLoading ||
                data.timeMaintenance ||
                data.leaveToDecide.length > 0) && (
                <CompactPanel
                  className={
                    data.hasPayrollHat ? "lg:col-span-6" : "lg:col-span-7"
                  }
                  title="Leave to decide"
                  meta={
                    data.timeLoading || data.timeMaintenance
                      ? undefined
                      : `${data.leaveToDecide.length}`
                  }
                  actionHref={
                    data.selectedAccountId
                      ? `/time/team?decide=1&account=${data.selectedAccountId}`
                      : "/time/team?decide=1"
                  }
                  actionLabel="Decide"
                  onNavigate={onNavigate}
                >
                  {data.timeMaintenance ? (
                    <TimeMaintenanceNotice />
                  ) : data.timeLoading ? (
                    <TimeColdStartNotice compact />
                  ) : (
                    <ul className="divide-y divide-border/70 text-xs">
                      {data.leaveToDecide.map((row) => (
                        <li key={row.id}>
                          <ProtoLink
                            href={row.href}
                            onNavigate={onNavigate}
                            className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-medium text-foreground">
                                {row.workerName}
                              </span>
                              <span className="truncate text-muted-foreground">
                                {row.type}
                              </span>
                              {!data.selectedAccountId &&
                                data.activeAccounts.length >= 2 && (
                                  <span className="hidden rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline">
                                    {row.accountName}
                                  </span>
                                )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {row.warning && (
                                <WarningChip text={row.warning} />
                              )}
                              <span className="text-muted-foreground tabular-nums">
                                {row.dateRange} · {row.duration}
                              </span>
                            </div>
                          </ProtoLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </CompactPanel>
              )}

            {/* Active Pay runs: 6 cols (or 7 if payroll-only) */}
            {data.hasPayrollHat && (
              <CompactPayRunsPanelC
                className={
                  data.hasWorkforceHat &&
                  (data.timeLoading ||
                    data.timeMaintenance ||
                    data.leaveToDecide.length > 0)
                    ? "lg:col-span-6"
                    : "lg:col-span-7"
                }
                data={data}
                showAccountTag={
                  !data.selectedAccountId && data.activeAccounts.length >= 2
                }
                onNavigate={onNavigate}
              />
            )}

            {/* Bottom row of 3 compact 4-col panels */}
            {data.hasWorkforceHat && (
              <CompactPanel
                className={
                  data.hasPayrollHat ? "lg:col-span-4" : "lg:col-span-5"
                }
                title="Who’s off"
                meta="Today + 14d"
                actionHref={
                  data.selectedAccountId
                    ? `/time/team?account=${data.selectedAccountId}`
                    : "/time/team"
                }
                actionLabel="Time"
                onNavigate={onNavigate}
              >
                {data.timeMaintenance ? (
                  <TimeMaintenanceNotice />
                ) : data.timeLoading ? (
                  <TimeColdStartNotice compact />
                ) : data.whosOff.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No one is off over the next 14 days.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/70 text-xs">
                    {data.whosOff.map((row) => (
                      <li key={row.id}>
                        <ProtoLink
                          href={row.href}
                          onNavigate={onNavigate}
                          className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                row.bucket === "today"
                                  ? "bg-amber-500"
                                  : "bg-muted-foreground/40",
                              )}
                            />
                            <span className="truncate font-medium">
                              {row.workerName}
                            </span>
                            <span className="truncate text-muted-foreground">
                              {row.type}
                            </span>
                          </div>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {row.dateRange}
                          </span>
                        </ProtoLink>
                      </li>
                    ))}
                  </ul>
                )}
              </CompactPanel>
            )}

            {data.hasWorkforceHat && (
              <CompactPanel
                className={
                  data.hasPayrollHat ? "lg:col-span-4" : "lg:col-span-12"
                }
                title="Workforce"
                meta={`${data.workforceSnapshot.totalWorkers} active`}
                actionHref={
                  data.selectedAccountId
                    ? `/account/accounts/${data.selectedAccountId}`
                    : "/worker"
                }
                actionLabel="Workers"
                onNavigate={onNavigate}
              >
                <div className="flex flex-wrap items-center gap-2 pb-2 text-xs text-muted-foreground">
                  <span className="text-lg font-semibold text-foreground tabular-nums">
                    {data.workforceSnapshot.totalWorkers}
                  </span>
                  {data.workforceSnapshot.onLeave > 0 && (
                    <Badge variant="secondary">
                      {data.workforceSnapshot.onLeave} On leave
                    </Badge>
                  )}
                  {data.workforceSnapshot.inactive > 0 && (
                    <Badge variant="outline">
                      {data.workforceSnapshot.inactive} Inactive
                    </Badge>
                  )}
                </div>
                {data.workforceSnapshot.starters.length === 0 &&
                data.workforceSnapshot.leavers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No starters or leavers in 30d.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/70 text-xs">
                    {data.workforceSnapshot.starters.map((s) => (
                      <li key={s.id}>
                        <ProtoLink
                          href={s.href}
                          onNavigate={onNavigate}
                          className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-muted/50"
                        >
                          <span className="truncate">
                            <span className="mr-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                              +
                            </span>
                            {s.workerName}
                          </span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {s.date}
                          </span>
                        </ProtoLink>
                      </li>
                    ))}
                    {data.workforceSnapshot.leavers.map((l) => (
                      <li key={l.id}>
                        <ProtoLink
                          href={l.href}
                          onNavigate={onNavigate}
                          className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-muted/50"
                        >
                          <span className="truncate">
                            <span className="mr-1.5 font-medium text-destructive">
                              −
                            </span>
                            {l.workerName}
                          </span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {l.date}
                          </span>
                        </ProtoLink>
                      </li>
                    ))}
                  </ul>
                )}
              </CompactPanel>
            )}

            {data.hasPayrollHat && (
              <CompactPanel
                className={
                  data.hasWorkforceHat ? "lg:col-span-4" : "lg:col-span-5"
                }
                title="Entities & Pay groups"
                meta={`${data.entitiesSummary.legalEntityCount} LE · ${data.entitiesSummary.payGroupCount} PG`}
                actionHref={
                  data.selectedAccountId
                    ? `/entities/entities?belongsTo=${data.selectedAccountId}`
                    : "/entities/entities"
                }
                actionLabel="Entities"
                onNavigate={onNavigate}
              >
                <ul className="divide-y divide-border/70 text-xs">
                  {data.entitiesSummary.entities.map((ent) => (
                    <li key={ent.id}>
                      <ProtoLink
                        href={ent.href}
                        onNavigate={onNavigate}
                        className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Flag
                            country={ent.country}
                            decorative
                            className="h-3 w-4 shrink-0 rounded-[2px]"
                          />
                          <span className="truncate font-medium">
                            {ent.name}
                          </span>
                          {ent.isEor && <Badge variant="secondary">EOR</Badge>}
                        </div>
                        <span className="shrink-0 text-muted-foreground tabular-nums">
                          {ent.payGroupCount} PG
                        </span>
                      </ProtoLink>
                    </li>
                  ))}
                </ul>
              </CompactPanel>
            )}
          </div>
        )}
      </section>
    ) : null;

  const myWorkSection = data.worker ? (
    <section className="flex flex-col gap-3">
      {/* Compact Worker strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <UserCircleIcon className="size-4 text-muted-foreground" />
          {showBothSides && (
            <h2 className="font-semibold tracking-wider text-muted-foreground uppercase">
              My work
            </h2>
          )}
          <span className="font-medium text-foreground">
            {data.worker.name}
          </span>
          <Badge variant="secondary">{data.worker.status}</Badge>
          <span className="text-muted-foreground">
            {data.worker.accountName}
          </span>
          <Flag
            country={data.worker.country}
            decorative
            className="h-3 w-4 rounded-[2px]"
          />
        </div>
        <ProtoLink
          href={data.worker.href}
          onNavigate={onNavigate}
          className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
        >
          Worker record{" "}
          <ArrowRightIcon className="size-4 text-muted-foreground" />
        </ProtoLink>
      </div>

      {/* 12-col dense Worker row */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Balances with visual remaining micro-bars */}
        <CompactPanel
          className="lg:col-span-4"
          title="Balances"
          actionHref="/time/my-time-off"
          actionLabel="Time off"
          onNavigate={onNavigate}
        >
          {data.timeMaintenance ? (
            <TimeMaintenanceNotice />
          ) : data.timeLoading ? (
            <TimeColdStartNotice compact />
          ) : (
            <ul className="flex flex-col gap-3 text-xs">
              {data.worker.balances.map((b) => {
                const pct = Math.min(
                  100,
                  Math.max(6, Math.round((b.remainingNum / b.total) * 100)),
                );
                return (
                  <li key={b.id} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {b.type}
                      </span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {b.remaining}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/70"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {b.subline && (
                      <span className="text-[11px] text-muted-foreground">
                        {b.subline}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CompactPanel>

        {/* Coming up */}
        <CompactPanel
          className={data.worker.timesheet ? "lg:col-span-4" : "lg:col-span-8"}
          title="Coming up"
          meta="60d"
          actionHref="/time/my-time-off"
          actionLabel="View all"
          onNavigate={onNavigate}
        >
          {data.timeMaintenance ? (
            <TimeMaintenanceNotice />
          ) : data.timeLoading ? (
            <TimeColdStartNotice compact />
          ) : (
            <ul className="divide-y divide-border/70 text-xs">
              {data.worker.comingUp.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <span className="font-medium">{item.title}</span>
                    <span className="ml-1.5 text-muted-foreground tabular-nums">
                      {item.dateRange}
                    </span>
                  </div>
                  <ComingUpBadge kind={item.kind} />
                </li>
              ))}
            </ul>
          )}
        </CompactPanel>

        {/* Timesheet with Mon–Fri day pills */}
        {data.worker.timesheet && (
          <CompactPanel
            className="lg:col-span-4"
            title="Timesheet"
            meta={`${data.worker.timesheet.recordedDays}/${data.worker.timesheet.expectedDays} days`}
            actionHref="/time/timesheet"
            actionLabel="Open"
            onNavigate={onNavigate}
          >
            {data.timeMaintenance ? (
              <TimeMaintenanceNotice />
            ) : data.timeLoading ? (
              <TimeColdStartNotice compact />
            ) : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-5 gap-1.5">
                  {data.worker.timesheet.days.map((d) => (
                    <div
                      key={d.day}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-md border px-1 py-2 text-[11px]",
                        d.status === "recorded" &&
                          "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                        d.status === "missing" &&
                          "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                        d.status === "today" &&
                          "border-primary/40 bg-muted/60 text-foreground",
                      )}
                    >
                      <span className="font-medium">{d.day}</span>
                      {d.status === "recorded" ? (
                        <CheckCircleIcon className="size-4" />
                      ) : d.status === "missing" ? (
                        <ExclamationTriangleIcon className="size-4" />
                      ) : (
                        <ClockIcon className="size-4 text-muted-foreground" />
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Today:{" "}
                  <span className="text-foreground">
                    {data.worker.timesheet.todayStatus}
                  </span>
                </p>
              </div>
            )}
          </CompactPanel>
        )}
      </div>
    </section>
  ) : null;

  return (
    <div className="flex flex-col gap-5 pb-20">
      <AttentionRibbonC items={data.attention} onNavigate={onNavigate} />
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

function AttentionRibbonC({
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
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        Attention:
      </span>
      {items.map((item) => {
        const pillClasses = cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
          item.severity === "critical" &&
            "border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15",
          item.severity === "warning" &&
            "border-amber-500/35 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:text-amber-300",
          item.severity === "info" &&
            "border-border bg-muted/60 text-foreground hover:bg-muted",
        );

        const content = (
          <>
            {item.severity === "critical" ? (
              <ExclamationCircleIcon className="size-4 shrink-0" />
            ) : item.severity === "warning" ? (
              <ExclamationTriangleIcon className="size-4 shrink-0" />
            ) : null}
            <span>{item.label}</span>
            {item.detail && <span className="opacity-75">({item.detail})</span>}
          </>
        );

        return item.href ? (
          <ProtoLink
            key={item.id}
            href={item.href}
            onNavigate={onNavigate}
            className={pillClasses}
          >
            {content}
          </ProtoLink>
        ) : (
          <span key={item.id} className={pillClasses}>
            {content}
          </span>
        );
      })}
    </section>
  );
}

function CompactPanel({
  title,
  meta,
  badge,
  actionHref,
  actionLabel,
  className,
  onNavigate,
  children,
}: {
  title: string;
  meta?: string;
  badge?: React.ReactNode;
  actionHref: string;
  actionLabel: string;
  className?: string;
  onNavigate: (href: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-lg border border-border bg-card",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-xs font-semibold text-foreground">
            {title}
          </h3>
          {meta && (
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {meta}
            </span>
          )}
          {badge}
        </div>
        <ProtoLink
          href={actionHref}
          onNavigate={onNavigate}
          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          {actionLabel} <ArrowRightIcon className="size-4" />
        </ProtoLink>
      </div>
      <div className="flex-1 px-3.5 py-2.5">{children}</div>
    </div>
  );
}

function CompactPayRunsPanelC({
  data,
  showAccountTag,
  className,
  onNavigate,
}: {
  data: ResolvedHomeData;
  showAccountTag: boolean;
  className?: string;
  onNavigate: (href: string) => void;
}) {
  return (
    <CompactPanel
      className={className}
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
      actionLabel="Track"
      onNavigate={onNavigate}
    >
      {data.activePayRuns.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No active pay runs.{" "}
          <ProtoLink
            href="/entities/schedules"
            onNavigate={onNavigate}
            className="font-medium text-foreground hover:underline"
          >
            Schedules
          </ProtoLink>
        </p>
      ) : (
        <ul className="divide-y divide-border/70 text-xs">
          {data.activePayRuns.map((pr) => (
            <li key={pr.id}>
              <ProtoLink
                href={pr.href}
                onNavigate={onNavigate}
                className="-mx-2 flex flex-col gap-1 rounded px-2 py-1.5 hover:bg-muted/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium text-foreground">
                      {pr.payGroup}
                    </span>
                    <span className="hidden truncate text-muted-foreground sm:inline">
                      · {pr.legalEntity}
                    </span>
                    {pr.cycleKind && (
                      <Badge variant="outline">{pr.cycleKind}</Badge>
                    )}
                    {pr.archivedParent && <ArchivedBadge />}
                  </div>
                  <PayRunStatusBadge status={pr.status} overdue={pr.overdue} />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate">
                    {pr.nextMilestone} ({pr.nextMilestoneDate})
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {(pr.tagKind !== "account" || showAccountTag) && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                        {pr.tag}
                      </span>
                    )}
                    <span className="font-medium text-foreground tabular-nums">
                      {pr.payDate}
                    </span>
                  </div>
                </div>
              </ProtoLink>
            </li>
          ))}
        </ul>
      )}
    </CompactPanel>
  );
}

function AdminCompactView({
  data,
  onNavigate,
}: {
  data: ResolvedHomeData;
  onNavigate: (href: string) => void;
}) {
  return (
    <div className="flex flex-col gap-4 pb-20">
      <AttentionRibbonC items={data.attention} onNavigate={onNavigate} />

      {/* Unified segmented 4-cell KPI bar */}
      <section
        aria-label="Key figures"
        className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:divide-x sm:divide-y-0 xl:grid-cols-4"
      >
        {data.adminKpis.map((kpi) => (
          <ProtoLink
            key={kpi.label}
            href={kpi.href}
            onNavigate={onNavigate}
            className="flex flex-col gap-0.5 px-4 py-3 transition-colors hover:bg-muted/40"
          >
            <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
              <span>{kpi.label}</span>
              {kpi.maintenanceApp &&
                data.maintenanceApps.includes(kpi.maintenanceApp) && (
                  <MaintenanceBadge app={kpi.maintenanceApp} />
                )}
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-semibold tabular-nums">
                {kpi.value}
              </span>
              <span
                className={cn(
                  "truncate text-xs",
                  kpi.tone === "warning"
                    ? "font-medium text-amber-700 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              >
                {kpi.detail}
              </span>
            </div>
          </ProtoLink>
        ))}
      </section>

      {/* Dense 12-col operational split */}
      <div className="grid gap-3 lg:grid-cols-12">
        <CompactPayRunsPanelC
          className="lg:col-span-7"
          data={data}
          showAccountTag={true}
          onNavigate={onNavigate}
        />

        <CompactPanel
          className="lg:col-span-5"
          title="Workforce changes"
          meta="Next 30d"
          actionHref="/worker"
          actionLabel="Workers"
          onNavigate={onNavigate}
        >
          {data.adminWorkforceChanges.starters.length === 0 &&
          data.adminWorkforceChanges.leavers.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No upcoming starters or leavers in the next 30 days.
            </p>
          ) : (
            <ul className="divide-y divide-border/70 text-xs">
              {data.adminWorkforceChanges.starters.map((row) => (
                <li key={row.id}>
                  <ProtoLink
                    href={row.href}
                    onNavigate={onNavigate}
                    className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        +
                      </span>
                      <span className="truncate font-medium">
                        {row.workerName}
                      </span>
                      <Badge
                        variant={row.unallocated ? "secondary" : "outline"}
                      >
                        {row.accountTag}
                      </Badge>
                    </div>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {row.date}
                    </span>
                  </ProtoLink>
                </li>
              ))}
              {data.adminWorkforceChanges.leavers.map((row) => (
                <li key={row.id}>
                  <ProtoLink
                    href={row.href}
                    onNavigate={onNavigate}
                    className="-mx-2 flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-semibold text-destructive">−</span>
                      <span className="truncate font-medium">
                        {row.workerName}
                      </span>
                      <Badge variant="outline">{row.accountTag}</Badge>
                    </div>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {row.date}
                    </span>
                  </ProtoLink>
                </li>
              ))}
            </ul>
          )}
        </CompactPanel>
      </div>
    </div>
  );
}
