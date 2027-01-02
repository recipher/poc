import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Textarea } from "@poc/ui/components/textarea";
import { formatDate } from "@poc/ui/lib/date";
import { useId, useState } from "react";

import {
  amountsTextOf,
  type CarryOver,
  isTierPart,
  ordinarySourceText,
  ordinaryUseByOf,
  partSourceText,
} from "../lib/carry-overs";
import { addDays } from "../lib/days";
import { useDialogForm } from "../lib/dialog-form";
import { toastFields } from "../lib/time-off-toasts";
import { weeksAndDaysOf } from "../lib/units";
import { WeeksAndDays } from "./number-parts";
import {
  Buttons,
  FormError,
  HiddenFields,
} from "./policy-dialogs/dialog-parts";

interface Line {
  value: string;
  label: string;
  useBy: string;
}

function extendableLinesOf(carryOver: CarryOver): Line[] {
  const daysText = amountsTextOf(carryOver);
  const twoTiers = carryOver.rule.tiers.length > 1;
  const useBy = ordinaryUseByOf(carryOver);
  const parts = carryOver.parts ?? [];
  return [
    ...(carryOver.days > 0 && useBy !== null
      ? [
          {
            value: "tier:1",
            label: `${daysText(carryOver.days)} ${ordinarySourceText(carryOver)}${twoTiers ? ", first Tier" : ""}, use by ${formatDate(useBy)}`,
            useBy,
          },
        ]
      : []),
    ...parts.filter(isTierPart).flatMap((part) =>
      part.days > 0 && part.useBy !== null
        ? [
            {
              value: "tier:2",
              label: `${daysText(part.days)} ${ordinarySourceText(carryOver)}, second Tier, use by ${formatDate(part.useBy)}`,
              useBy: part.useBy,
            },
          ]
        : [],
    ),
    ...parts.flatMap((part) =>
      !isTierPart(part) &&
      part.partId !== undefined &&
      part.days > 0 &&
      part.useBy !== null
        ? [
            {
              value: `part:${part.partId}`,
              label: `${daysText(part.days)} ${partSourceText(part, carryOver)}, use by ${formatDate(part.useBy)}`,
              useBy: part.useBy,
            },
          ]
        : [],
    ),
  ];
}

/**
 * Extends the use-by date of one part of `carryOver`, a Worker's
 * Carry-over into the Leave year they're in (ADR 0088), by weeks and
 * days, with a reason, saying the date it comes to: as Austria's Karenz
 * needs. Opened by its button; nothing where it has no part with a date.
 */
export function ExtensionForm({
  worker,
  typeName,
  carryOver,
  close,
}: {
  worker: { id: string; name: string };
  typeName: string;
  carryOver: CarryOver;
  close: () => void;
}) {
  const id = useId();
  const lines = extendableLinesOf(carryOver);
  const { fetcher, form, saving, errors, values } = useDialogForm(close);
  const [line, setLine] = useState(values?.line ?? lines[0]?.value ?? "");
  const weeks = useState(values?.extensionWeeks ?? "");
  const days = useState(values?.extensionDays ?? "");
  const [reason, setReason] = useState(values?.reason ?? "");
  const [opened, setOpened] = useState(false);
  if (lines.length === 0) return null;
  if (!opened) {
    return (
      <div className="border-t pt-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpened(true)}
        >
          Extend a use-by date
        </Button>
      </div>
    );
  }
  const chosen = lines.find(({ value }) => value === line) ?? lines[0]!;
  const extension = weeksAndDaysOf(weeks[0], days[0], true);
  return (
    <fetcher.Form
      ref={form}
      method="post"
      noValidate
      aria-label="Extension"
      className="flex min-w-0 flex-col gap-4 border-t pt-4"
    >
      <h3 className="text-sm font-medium">Extend a use-by date</h3>
      <input type="hidden" name="intent" value="extend-carry-over" />
      <HiddenFields
        fields={toastFields("extend", `${worker.name}’s ${typeName}`)}
      />
      <input type="hidden" name="workerId" value={worker.id} />
      <input type="hidden" name="typeId" value={carryOver.typeId} />
      <input type="hidden" name="carryOverId" value={carryOver.id} />
      <FormField name="line" id={`${id}-line`} label="Days carried">
        {(control) => (
          <>
            <input type="hidden" name="line" value={chosen.value} />
            <Select value={chosen.value} onValueChange={setLine}>
              {/* A long one wraps, as its end tells one from another. */}
              <SelectTrigger
                {...control}
                className="min-h-9 w-full text-left whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {lines.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </FormField>
      <WeeksAndDays
        legend="Extend by"
        name="extension"
        weeks={weeks}
        days={days}
        hint="Added to its date"
        error={errors.extension}
      />
      <p className="text-sm text-muted-foreground">
        Use by {formatDate(chosen.useBy)}
        {extension !== undefined && extension !== 0 && (
          <>
            {" "}
            →{" "}
            <strong className="text-foreground">
              {formatDate(addDays(chosen.useBy, extension))}
            </strong>
          </>
        )}
      </p>
      <FormField
        name="reason"
        id={`${id}-reason`}
        label="Reason"
        hint={`${worker.name} reads it`}
        error={errors.reason}
      >
        {(control) => (
          <Textarea
            {...control}
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </FormField>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Extend" onCancel={close} />
    </fetcher.Form>
  );
}
