/** PROTOTYPE, throwaway (#1441): what the three variants share, which is small on purpose. */
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useState } from "react";
import { Link, useSearchParams } from "react-router";

import type { CountryTemplate } from "../../lib/country-templates/template";
import { shortDayText } from "../../lib/days";
import { inText } from "../../lib/place-names";
import { StartStep } from "../policy-setup/start-step";
import {
  type Filters,
  groupsIn,
  type Part,
  policyPath,
  type Read,
  type World,
} from "./model";

/** The world, the filters, and links that keep them with the variant. */
export function usePrototype() {
  const [params, setParams] = useSearchParams();
  const world: World = params.get("world") === "all" ? "all" : "few";
  const filters: Filters = {
    q: params.get("q") ?? "",
    grade: params.get("grade") ?? "",
    policy: params.get("policy") ?? "",
  };
  const set = (patch: Record<string, string>) =>
    setParams(
      (was) => {
        const next = new URLSearchParams(was);
        for (const [key, value] of Object.entries(patch))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  /** `path` with everything the address holds but the view, and `more`. */
  const to = (path: string, more: Record<string, string> = {}) => {
    const next = new URLSearchParams(params);
    next.delete("view");
    for (const [key, value] of Object.entries(more))
      if (value) next.set(key, value);
      else next.delete(key);
    return `${path}?${next}`;
  };
  return { params, world, groups: groupsIn(world), filters, set, to };
}

const any = "any";

/** One filter: a select whose first choice is no filter. */
export function Filter({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select
      value={value || any}
      onValueChange={(chosen) => onChange(chosen === any ? "" : chosen)}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={any}>{label}: any</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const gradeOptions = [
  { value: "fits", label: "Fits" },
  { value: "workaround", label: "Workaround" },
];
export const policyOptions = [
  { value: "yes", label: "Has a Policy" },
  { value: "no", label: "No Policy yet" },
];

export function GradeBadge({
  grade,
  className,
}: {
  grade: CountryTemplate["grade"];
  className?: string;
}) {
  const fits = grade === "fits";
  const Icon = fits ? CheckCircleIcon : ExclamationTriangleIcon;
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium",
        fits
          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
          : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {fits ? "Fits" : "Workaround"}
    </span>
  );
}

/** The one action: Add Policy, or the Policy that's there. */
export function PolicyAction({ template }: { template: Read }) {
  const { to } = usePrototype();
  const [adding, setAdding] = useState(false);
  const { row, above } = template;
  if (row.policy)
    return (
      <Button asChild variant="outline" size="sm">
        <Link to={to(policyPath(row))}>
          Open Policy ({row.policy.workers}{" "}
          {row.policy.workers === 1 ? "Worker" : "Workers"})
        </Link>
      </Button>
    );
  return (
    <>
      <Button size="sm" onClick={() => setAdding(true)}>
        <PlusIcon aria-hidden className="size-4" />
        Add Policy
      </Button>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Set up the Policy for {inText(row.name)}</DialogTitle>
            <DialogDescription className="text-[13px]">
              PROTOTYPE: today’s setup wizard, at its first step with this
              template chosen. It goes no further here, and nothing is saved.
              {above &&
                !above.row.policy &&
                ` It also adds a Policy for ${inText(above.row.name)}, setting nothing.`}
            </DialogDescription>
          </DialogHeader>
          <StartStep
            parentName={above ? above.row.name : "Default"}
            title={row.name}
            template={template.adoptable}
            noTemplate={undefined}
            adopting
            onTemplate={() => {}}
            sources={[]}
            sourceId={undefined}
            source={undefined}
            sourceLayer={undefined}
            setup={template.adoptable.setup}
            onSource={() => {}}
            onNothing={() => {}}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A Type's settings, each part with its lines. */
export function Parts({
  parts,
  className,
}: {
  parts: Part[];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-1 text-[13px]",
        className,
      )}
    >
      {parts.map(({ part, lines }) => (
        <div key={part} className="contents">
          <dt className="text-muted-foreground">{part}</dt>
          <dd>
            {lines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const kinds = {
  statute: "The law itself",
  official: "Official guidance",
  secondary: "Not official",
} as const;

export function Sources({ sources }: { sources: CountryTemplate["sources"] }) {
  return (
    <ul className="flex flex-col gap-2 text-[13px]">
      {sources.map(({ url, what, kind, checked }) => (
        <li key={url}>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {what}
          </a>
          <span className="block text-xs text-muted-foreground">
            {kinds[kind]} · checked {shortDayText(checked)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Bullets({ items }: { items: readonly ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

/** A Policy's page, which is there today and isn't what's being judged. */
export function PolicyStub({ name }: { name: string }) {
  return (
    <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
      PROTOTYPE: {inText(name)}’s Policy, as its page is today.
    </div>
  );
}
