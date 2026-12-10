import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Bars3Icon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useId, useRef, useState } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import {
  checkMilestoneSet,
  milestoneField,
  milestoneParts,
} from "../lib/milestone-set-checks";
import {
  addMilestone,
  changeMilestone,
  dropMilestone,
  moveDown,
  moveUp,
  removeMilestone,
  rowsOfMilestones,
  rowsOfValues,
  setSide,
  type MilestoneRow,
} from "../lib/milestone-set-form";
import {
  isMilestoneSetKind,
  milestoneRoleNames,
  milestoneRoles,
  milestoneSetKindNames,
  milestoneSetKinds,
  partyNames,
  payDateMilestone,
  type MilestoneSetKind,
  type MilestoneSetWithVersion,
} from "../lib/milestone-sets";
import { oneOf } from "../lib/pay-group-checks";
import {
  payFrequencies,
  payFrequencyNames,
  payPeriodDays,
  type PayFrequency,
} from "../lib/pay-groups";
import { noSuggestions } from "./no-suggestions";

/** What the action returns for a form that didn't validate. */
export type MilestoneSetFormErrors = {
  errors: Partial<Record<string, string>>;
  values: Record<string, string>;
};

type MilestoneSetFormProps = {
  title: string;
  /** The set to edit, filled in, its frequency and kind fixed; none to add one. */
  milestoneSet?: MilestoneSetWithVersion;
  /** The Pay frequency and kind to start with, for a new one, if any. */
  initial?: { frequency?: PayFrequency; kind?: MilestoneSetKind };
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: MilestoneSetFormErrors;
  cancelTo: To;
};

/** The role select's value for none, as an option can't be blank. */
const none = "none";

/** What `useInlineChecks` gives each field. */
type FieldOf = (name: string) => { name: string; id: string; error?: string };

/**
 * A Milestone set and its Milestones, to add one or edit one, on one form:
 * its Name; its Pay frequency and Kind, chosen to add one, then fixed; and
 * its Milestones in order, the Pay date among them, fixed. Each other
 * Milestone has its Side, Name, Days, Role and Parties, Account only on an
 * External set, a drag handle, and Move up, Move down and Remove. Add
 * milestone adds one next to the Pay date before it, or last after it.
 * Dragging one, by pointer or keyboard, makes the same reorder as Move up
 * and Move down (`dropMilestone`, `moveMilestone`): the Pay date can't be
 * dragged, but a Milestone dropped on it goes to its other side, so one
 * moved across it changes side, keeping its gap.
 *
 * The browser checks each field as the Administrator leaves it, counting
 * what's left to fix on Save (`checkMilestoneSet`); the server's
 * `milestoneSetInput` is the authority, and its errors show the same way.
 * Each Milestone's fields are named for its row's key, so they, and their
 * errors, move with it. Adding one submits `intent` `add`, and its name as
 * `milestoneSetName`, for its toast.
 */
export function MilestoneSetForm({
  title,
  milestoneSet,
  initial,
  invalid,
  cancelTo,
}: MilestoneSetFormProps) {
  const saving = useNavigation().state === "submitting";
  const values = invalid?.values;
  const [rows, setRows] = useState(() =>
    values
      ? rowsOfValues(values)
      : rowsOfMilestones(
          milestoneSet?.version.milestones ?? [payDateMilestone],
        ),
  );
  const [frequency, setFrequency] = useState(
    milestoneSet?.frequency ??
      (values ? oneOf(payFrequencies, values.frequency) : initial?.frequency),
  );
  const [kind, setKind] = useState(
    milestoneSet?.kind ??
      (values
        ? isMilestoneSetKind(values.kind)
          ? values.kind
          : undefined
        : initial?.kind),
  );
  /** The button to focus once a move has drawn the rows again. */
  const focusAfterMove = useRef<string>(undefined);
  useEffect(() => {
    if (!focusAfterMove.current) return;
    document.getElementById(focusAfterMove.current)?.focus();
    focusAfterMove.current = undefined;
  }, [rows]);

  const checks = useInlineChecks<string>({
    fields: [
      "milestoneSetName",
      "frequency",
      "kind",
      ...rows
        .filter(({ side }) => side !== "pay-date")
        .flatMap(({ key }) =>
          milestoneParts.map((part) => milestoneField(key, part)),
        ),
    ],
    check: checkMilestoneSet,
    idPrefix: "milestone-set",
    server: invalid,
  });
  const name = values ? values.milestoneSetName : milestoneSet?.name;

  /** Moves the row at `index` with `move`, keeping focus on its button. */
  const moved = (
    index: number,
    move: typeof moveUp,
    button: "move-up" | "move-down",
  ) => {
    setRows(move(rows, index));
    focusAfterMove.current = `${milestoneButtonId(rows[index]!.key)}-${button}`;
  };

  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  /** Drops the dragged row where it was let go. */
  const dropped = ({ active, over }: DragEndEvent) =>
    setRows(
      dropMilestone(
        rows,
        String(active.id),
        over ? String(over.id) : undefined,
      ),
    );

  /** Chooses the kind: an Internal set's Milestones lose Account. */
  const chooseKind = (chosen: MilestoneSetKind) => {
    setKind(chosen);
    if (chosen === "internal") {
      setRows(rows.map((row) => ({ ...row, account: false })));
    }
  };

  return (
    <Form
      method="post"
      className="flex max-w-3xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!milestoneSet && <input type="hidden" name="intent" value="add" />}
      <div
        role="group"
        aria-label="Milestone set"
        className="flex flex-col gap-4"
      >
        <FormField
          {...checks.field("milestoneSetName")}
          label="Name"
          hint="Unique within its pay frequency and kind"
        >
          {(control) => (
            <Input
              {...control}
              name="milestoneSetName"
              defaultValue={name ?? ""}
              required
              {...noSuggestions}
            />
          )}
        </FormField>
        {milestoneSet ? (
          <FixedFrequencyAndKind
            frequency={milestoneSet.frequency}
            kind={milestoneSet.kind}
          />
        ) : (
          <>
            <FormField {...checks.field("frequency")} label="Pay frequency">
              {(control) => (
                <Select
                  name="frequency"
                  value={frequency ?? ""}
                  onValueChange={(chosen) =>
                    setFrequency(oneOf(payFrequencies, chosen))
                  }
                >
                  <SelectTrigger {...control} className="w-full">
                    <SelectValue placeholder="Choose a pay frequency" />
                  </SelectTrigger>
                  <SelectContent>
                    {payFrequencies.map((each) => (
                      <SelectItem key={each} value={each}>
                        {payFrequencyNames[each]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <KindChoice
              field={checks.field}
              kind={kind}
              onChoose={chooseKind}
            />
          </>
        )}
      </div>
      <section
        aria-labelledby="milestones-heading"
        className="flex flex-col gap-2"
      >
        <h3 id="milestones-heading" className="font-medium">
          Milestones
        </h3>
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{ announcements: announcementsFor(rows) }}
          onDragEnd={dropped}
        >
          <SortableContext
            items={rows.map(({ key }) => key)}
            strategy={verticalListSortingStrategy}
          >
            <ol
              aria-label="Milestones"
              className="flex flex-col divide-y rounded-md border"
            >
              {rows.map((row, index) =>
                row.side === "pay-date" ? (
                  <PayDateRow
                    key={row.key}
                    row={row}
                    onAddBefore={() => setRows(addMilestone(rows, "before"))}
                  />
                ) : (
                  <MilestoneRowFields
                    key={row.key}
                    row={row}
                    field={checks.field}
                    frequency={frequency}
                    external={kind === "external"}
                    first={index === 0}
                    last={index === rows.length - 1}
                    onChange={(changes) =>
                      setRows(changeMilestone(rows, index, changes))
                    }
                    onSide={(side) => setRows(setSide(rows, index, side))}
                    onMoveUp={() => moved(index, moveUp, "move-up")}
                    onMoveDown={() => moved(index, moveDown, "move-down")}
                    onRemove={() => setRows(removeMilestone(rows, index))}
                  />
                ),
              )}
            </ol>
          </SortableContext>
        </DndContext>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          aria-label="Add milestone after the pay date"
          onClick={() => setRows(addMilestone(rows, "after"))}
        >
          <PlusIcon aria-hidden className="size-4" />
          Add milestone
        </Button>
      </section>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
        </Button>
        <Button variant="outline" asChild>
          <Link to={cancelTo}>Cancel</Link>
        </Button>
      </div>
    </Form>
  );
}

/**
 * What a screen reader hears as a Milestone is dragged, naming the
 * Milestones by their names, or their place for one not yet named.
 */
function announcementsFor(rows: readonly MilestoneRow[]): Announcements {
  const nameOf = (id: UniqueIdentifier | undefined) => {
    const index = rows.findIndex(({ key }) => key === id);
    const row = rows[index];
    if (!row) return "nothing";
    return row.name.trim() || `milestone ${index + 1}`;
  };
  return {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} is over ${nameOf(over.id)}.`
        : `${nameOf(active.id)} is no longer over a milestone.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} was dropped on ${nameOf(over.id)}.`
        : `${nameOf(active.id)} was dropped.`,
    onDragCancel: ({ active }) =>
      `Dragging was cancelled. ${nameOf(active.id)} was dropped.`,
  };
}

/**
 * A row of the Milestones' list, sortable by its key: its `li`'s ref and
 * style, and its drag handle's. The Pay date's can't be dragged, but
 * others can be dropped on it.
 */
function useSortableRow(row: MilestoneRow) {
  const sortable = useSortable({
    id: row.key,
    disabled: { draggable: row.side === "pay-date", droppable: false },
  });
  return {
    item: {
      ref: sortable.setNodeRef,
      style: {
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      },
    },
    handle: {
      ref: sortable.setActivatorNodeRef,
      ...sortable.attributes,
      ...sortable.listeners,
    },
    dragging: sortable.isDragging,
  };
}

/** The prefix of a Milestone's row's buttons' ids. */
const milestoneButtonId = (key: string) => `milestone-${key}`;

/**
 * An added set's Pay frequency and kind, read-only, as they never change,
 * submitted for the browser's check, which needs them.
 */
function FixedFrequencyAndKind({
  frequency,
  kind,
}: {
  frequency: PayFrequency;
  kind: MilestoneSetKind;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="font-medium">Pay frequency</dt>
        <dd>{payFrequencyNames[frequency]}</dd>
        <dt className="font-medium">Kind</dt>
        <dd>{milestoneSetKindNames[kind]}</dd>
      </dl>
      <p className="text-xs text-muted-foreground">
        A milestone set&apos;s pay frequency and kind never change
      </p>
      <input type="hidden" name="frequency" value={frequency} />
      <input type="hidden" name="kind" value={kind} />
    </div>
  );
}

/** The kind, an Internal or External radio pair. */
function KindChoice({
  field,
  kind,
  onChoose,
}: {
  field: FieldOf;
  kind: MilestoneSetKind | undefined;
  onChoose: (kind: MilestoneSetKind) => void;
}) {
  const kindField = field("kind");
  const help = `${kindField.id}-help`;
  return (
    // A radio pair, so it's a group labelled Kind, not one control.
    <div data-field="kind" className="flex flex-col gap-1.5">
      <span
        id={`${kindField.id}-label`}
        className={cn(
          "text-sm leading-none font-medium",
          kindField.error && "text-destructive",
        )}
      >
        Kind
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${kindField.id}-label`}
        aria-describedby={help}
        aria-invalid={kindField.error ? true : undefined}
        className="flex gap-6 py-1"
      >
        {milestoneSetKinds.map((each, index) => (
          <label key={each} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="kind"
              value={each}
              // The first takes the field's id, so Save can go to it.
              id={index === 0 ? kindField.id : undefined}
              checked={kind === each}
              onChange={() => onChoose(each)}
              className="size-4 accent-primary"
            />
            {milestoneSetKindNames[each]}
          </label>
        ))}
      </div>
      <p
        id={help}
        aria-live="polite"
        className={cn(
          "min-h-4 text-xs",
          kindField.error
            ? "font-medium text-destructive"
            : "text-muted-foreground",
        )}
      >
        {kindField.error}
      </p>
    </div>
  );
}

/**
 * The Pay date's row, fixed: its name, its Legal Entity as its only Party,
 * no role and nothing to change, with Add milestone above it, for one
 * before it.
 */
function PayDateRow({
  row,
  onAddBefore,
}: {
  row: MilestoneRow;
  onAddBefore: () => void;
}) {
  const { item } = useSortableRow(row);
  return (
    <li {...item} className="flex flex-col gap-3 bg-muted px-4 py-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        aria-label="Add milestone before the pay date"
        onClick={onAddBefore}
      >
        <PlusIcon aria-hidden className="size-4" />
        Add milestone
      </Button>
      <span className="flex items-baseline gap-2">
        <span data-name className="font-medium">
          {payDateMilestone.name}
        </span>
        <span className="text-sm text-muted-foreground">
          {partyNames.legalEntity}
        </span>
      </span>
      <input
        type="hidden"
        name={milestoneField(row.key, "side")}
        value="pay-date"
      />
    </li>
  );
}

/** A Milestone's row: its fields, then Move up, Move down and Remove. */
function MilestoneRowFields({
  row,
  field,
  frequency,
  external,
  first,
  last,
  onChange,
  onSide,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  row: MilestoneRow;
  field: FieldOf;
  frequency: PayFrequency | undefined;
  external: boolean;
  first: boolean;
  last: boolean;
  onChange: (changes: Partial<Omit<MilestoneRow, "key" | "side">>) => void;
  onSide: (side: "before" | "after") => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  const { item, handle, dragging } = useSortableRow(row);
  const fieldOf = (part: string) => field(milestoneField(row.key, part));
  const parties = fieldOf("parties");
  const partiesHelp = `${parties.id}-help`;
  const buttonId = milestoneButtonId(row.key);
  const shownParties = (["legalEntity", "account", "payrollProvider"] as const)
    // Account only on an External set.
    .filter((party) => external || party !== "account");

  return (
    <li
      {...item}
      className={cn(
        "grid grid-cols-1 gap-x-4 gap-y-2 bg-background px-4 py-3 sm:grid-cols-[8rem_1fr_6rem]",
        dragging && "relative z-10 shadow-md",
      )}
    >
      <FormField {...fieldOf("side")} label="Side">
        {(control) => (
          <Select
            name={milestoneField(row.key, "side")}
            value={row.side}
            onValueChange={(side) =>
              onSide(side === "after" ? "after" : "before")
            }
          >
            <SelectTrigger {...control} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="before">Before</SelectItem>
              <SelectItem value="after">After</SelectItem>
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField {...fieldOf("name")} label="Name">
        {(control) => (
          <Input
            {...control}
            name={milestoneField(row.key, "name")}
            value={row.name}
            onChange={(event) => onChange({ name: event.target.value })}
            {...noSuggestions}
          />
        )}
      </FormField>
      <FormField
        {...fieldOf("days")}
        label="Days"
        hint={frequency && `0 to ${payPeriodDays[frequency]}`}
      >
        {(control) => (
          <Input
            {...control}
            name={milestoneField(row.key, "days")}
            inputMode="numeric"
            value={row.days}
            onChange={(event) => onChange({ days: event.target.value })}
            {...noSuggestions}
          />
        )}
      </FormField>
      <FormField {...fieldOf("role")} label="Role">
        {(control) => (
          <Select
            name={milestoneField(row.key, "role")}
            value={row.role || none}
            onValueChange={(role) =>
              onChange({
                role: milestoneRoles.find((each) => each === role) ?? "",
              })
            }
          >
            <SelectTrigger {...control} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={none}>None</SelectItem>
              {milestoneRoles.map((role) => (
                <SelectItem key={role} value={role}>
                  {milestoneRoleNames[role]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <fieldset
        data-field={parties.name}
        aria-describedby={partiesHelp}
        aria-invalid={parties.error ? true : undefined}
        className="flex flex-col gap-1.5 sm:col-span-2"
      >
        <legend
          className={cn(
            "mb-1.5 text-sm leading-none font-medium",
            parties.error && "text-destructive",
          )}
        >
          Parties
        </legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1 py-1">
          {shownParties.map((party, index) => (
            <label key={party} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={milestoneField(row.key, party)}
                // The first takes the field's id, so Save can go to it.
                id={index === 0 ? parties.id : undefined}
                checked={row[party]}
                onChange={(event) =>
                  onChange({ [party]: event.target.checked })
                }
                className="size-4 accent-primary"
              />
              {partyNames[party]}
            </label>
          ))}
        </div>
        <p
          id={partiesHelp}
          aria-live="polite"
          className={cn(
            "min-h-4 text-xs",
            parties.error
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {parties.error}
        </p>
      </fieldset>
      <div className="flex items-start gap-1 sm:justify-end">
        <Button
          {...handle}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Drag to reorder"
          className="cursor-grab touch-none active:cursor-grabbing"
        >
          <Bars3Icon aria-hidden className="size-4" />
        </Button>
        <Button
          id={`${buttonId}-move-up`}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Move up"
          disabled={first}
          onClick={onMoveUp}
        >
          <ArrowUpIcon aria-hidden className="size-4" />
        </Button>
        <Button
          id={`${buttonId}-move-down`}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Move down"
          disabled={last}
          onClick={onMoveDown}
        >
          <ArrowDownIcon aria-hidden className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Remove"
          onClick={onRemove}
        >
          <TrashIcon aria-hidden className="size-4" />
        </Button>
      </div>
    </li>
  );
}
