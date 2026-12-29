import { ChevronLeftIcon } from "@heroicons/react/16/solid";
import { cn } from "@poc/ui/lib/utils";
import { useCallback, useRef, useState } from "react";

import type { NewPolicyData } from "../../data/new-policy.server";
import {
  isAtLayer,
  isUnderCountrys,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
} from "../../lib/effective-policy";
import { notReachedBy, replacedBy } from "../../lib/hidden-types";
import { typedLeaveYearOf } from "../../lib/leave-year-setting";
import { atStart, inText, possessive } from "../../lib/place-names";
import { useLeaveYearsMoving } from "../../lib/use-leave-years-moving";
import { useMatches } from "../../lib/use-matches";
import { useSetupSwitching } from "../../lib/use-setup-switching";
import { waitingPeriodNotesIn } from "../../lib/waiting-period-note";
import { CountryTemplateNote } from "../country-template-note";
import { NotReachedNote } from "../not-reached";
import { PageFormContext, type ShownForm } from "../policy-dialogs/page-form";
import type { GridLayer } from "../policy-grid";
import { copiedUnitNote, listedName } from "./copied-policy";
import { Review } from "./review";
import { SettingForm } from "./setting-form";
import { SettingList } from "./setting-list";
import { SettingPane } from "./setting-pane";
import { settingsOf } from "./settings-of";
import { SetupBar } from "./setup-bar";
import { StartFrom } from "./start-from";
import { useLeaveWarning } from "./use-leave-warning";
import { changeCount, stepsPart, usePolicySetup } from "./use-policy-setup";

/** From `md` up, where the list has room beside the setting chosen. */
const beside = "(min-width: 48rem)";

/** Where the list is gone to, below `md`, from a setting. */
const theList = "list";

/**
 * Sets a new Policy, or one that sets nothing, up in one go: every setting is
 * listed on the left with what it comes to, and the one chosen is on the
 * right, as the Policy above has it, set here or withdrawn. Leaving a
 * setting, however it's left, keeps what's typed once the action has checked
 * it, or says what's wrong and stays. The review then adds the Policy with
 * all its changes, or none. Below `md` the list and a setting show one at a
 * time.
 */
export function PolicySetup({
  title,
  fresh,
  fromTemplate,
}: {
  /** The new Policy's name: "Portugal", "California", "Acme in Portugal". */
  title: string;
  /** What it starts from. */
  fresh: NewPolicyData;
  /** Whether it opens with the Country's or Region's template chosen, where it has one. */
  fromTemplate: boolean;
}) {
  const { layer, listed, above, today } = fresh;
  const state = usePolicySetup({ fresh, fromTemplate });
  const { setup, template, action, sent } = state;
  /** The part chosen, a setting's, its Steps', "start" or "review"; nothing until one is. */
  const [chosen, setChosen] = useState<string>();
  const showing = chosen ?? "start";
  const [onList, setOnList] = useState(true);
  const alone = !useMatches(beside);
  /** Whether the list shows with no setting beside it. */
  const listAlone = alone && onList;
  const reviewing = showing === "review" && !listAlone;

  // An Account's Policy for a Region sits under two, neither's page showing
  // what they come to together: its Region's and its own for the Country.
  const between = above.filter(isUnderCountrys);
  const parentName =
    between.map(({ name }) => name).join(" and ") || above.at(-1)!.name;
  /** Whose a setting `from` a Policy above is said to be: under two, the one that set it. */
  const nameAbove = (from: GridLayer | undefined) =>
    between.length > 1 && from ? from.name : parentName;
  // With those a template adds, in their places by name.
  const everyType = [
    ...fresh.types,
    ...(template?.setup.newTypes ?? []).map((type) => ({
      ...type,
      archived: false,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const types = everyType.filter((type) => !type.archived);
  const typeName = (typeId: string) =>
    everyType.find((type) => type.id === typeId)?.name;
  const unitNote = (typeId: string) =>
    copiedUnitNote(state.copiedUnits, typeId, above, parentName);
  const policy: GridLayer = {
    id: "new",
    version: 0,
    ...layer,
    name: title,
    standardDay: null,
    fullTimeWeek: null,
    template: null,
    templateDealtWith: null,
    ...setup,
  };
  const there = listed.some(isAtLayer(layer));
  // One that sets nothing is there to set up as if it weren't.
  const others = listed.filter((other) => !isAtLayer(layer)(other));
  const settings = settingsOf({
    policy,
    above,
    types,
    listed,
    typeName,
    nameAbove,
    unitNote,
  });
  const changes = changeCount(setup);

  const inherited = {
    leaveYear: resolveLeaveYear(above).leaveYear,
    holidays: resolveHolidays(above).holidays,
    timesheet: resolveTimesheet(above).timesheet,
  };
  // Told before it's added, however its Leave year was chosen.
  const moving = useLeaveYearsMoving({
    now: inherited.leaveYear,
    typed:
      reviewing && setup.leaveYear
        ? typedLeaveYearOf(setup.leaveYear)
        : undefined,
    action,
  });
  const switching = useSetupSwitching({
    setup: sent,
    parentStack: above,
    types,
    replaces: replacedBy(others, policy),
    reviewing,
    action,
  });

  const [form, setForm] = useState<ShownForm>();
  const warning = useLeaveWarning(
    useCallback(() => changes > 0 || form?.isTyped() === true, [changes, form]),
  );

  // The Steps of a Type that has none once it's taken are its settings.
  const setting = settings.find(
    ({ part }) => part === showing || stepsPart(part) === showing,
  );
  const inSteps = setting !== undefined && setting.steps === showing;
  /** The part that's the Type's Steps, as its settings are now, taken or not. */
  const steps =
    setting && !inSteps && form?.hasSteps !== undefined
      ? form.hasSteps
        ? stepsPart(setting.part)
        : undefined
      : setting?.steps;
  // Next and Back pass over a Type's Steps, rarely changed, in a tab of its own.
  const places = [
    { part: "start", name: "Start from" },
    ...settings.map(({ part, name }) => ({ part, name })),
    { part: "review", name: "Review" },
  ];
  const at = places.findIndex(
    ({ part }) => part === (setting?.part ?? showing),
  );
  // The list alone goes on from the last setting seen, or the first of them.
  const next =
    listAlone && !chosen ? places[0]! : (places[at + 1] ?? places[at]!);

  const top = useRef<HTMLDivElement>(null);
  /** Where a setting being checked, or its Cases listed, is being left for. */
  const target = useRef<string>(undefined);
  const go = (part: string) => {
    target.current = undefined;
    warning.stay();
    if (part === theList) setOnList(true);
    else {
      setChosen(part);
      setOnList(false);
    }
    top.current?.scrollIntoView();
  };
  /**
   * Leaves for `part`, taking what's typed first. One set here already and
   * left as it is has nothing to take, but `onwards` its Cases still show.
   */
  const leaveFor = (part: string, onwards = false) => {
    if (form?.busy) {
      // Being taken already: it's now left for here instead.
      target.current = part;
      return;
    }
    const setAlready =
      inSteps || (setting?.here && setting.here.is !== "withdrawn");
    if (
      !form ||
      (setAlready && !form.isTyped() && !(onwards && form.listsNext))
    ) {
      return go(part);
    }
    target.current = part;
    form.send();
  };
  /** Goes on to where it was being left for, or else to what's next. */
  const goOn = () => go(target.current ?? next.part);

  const before = inSteps ? setting.part : places[at - 1]?.part;
  const back = () => {
    // From a Type's Cases, to its settings, unless Back is what listed them:
    // then on to where it was going, so it doesn't go round the two.
    if (form?.back && target.current !== before) {
      target.current = undefined;
      form.back();
    } else if (before) leaveFor(before);
  };
  const heading = setting
    ? inSteps
      ? `${setting.name}’s Steps`
      : setting.name
    : places[at]!.name;

  return (
    <>
      <div ref={top} className="flex scroll-mt-24 flex-col gap-1 pt-1 pb-4">
        <h2 className="text-lg font-semibold">Set up the {title} Policy</h2>
        <p className="max-w-3xl text-[13px] text-muted-foreground">
          Everything starts as {possessive(parentName)}. Change only what
          differs: the rest follows {inText(parentName)} when it changes.
        </p>
      </div>
      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] border-t md:grid-cols-[19rem_minmax(0,1fr)]">
        <SettingList
          settings={settings}
          startsFrom={
            template
              ? `${atStart(possessive(title))} template`
              : state.source
                ? listedName(state.source)
                : "Nothing"
          }
          current={setting?.part ?? showing}
          disabled={state.copying}
          onChoose={(part) =>
            part === showing && !listAlone ? undefined : leaveFor(part)
          }
          className={cn(
            "py-3 md:flex md:border-r md:pr-4",
            onList ? "flex" : "hidden",
          )}
        />
        <section
          aria-labelledby="chosen-setting"
          className={cn(
            "min-w-0 flex-col gap-4 pt-4 pb-8 md:flex md:pl-8",
            onList ? "hidden" : "flex",
          )}
        >
          <button
            type="button"
            className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:hidden"
            disabled={state.copying}
            onClick={() => leaveFor(theList)}
          >
            <ChevronLeftIcon aria-hidden className="size-4" />
            All settings
          </button>
          <h3
            id="chosen-setting"
            aria-live="polite"
            className="text-base font-semibold"
          >
            {heading}
          </h3>
          {/* Gone while the list is alone, so it opens again as it's now set. */}
          {!listAlone && (
            <div className="flex w-full max-w-3xl flex-col gap-4">
              {showing === "start" && (
                <StartFrom
                  parentName={parentName}
                  title={title}
                  template={fresh.template}
                  noTemplate={fresh.noTemplate}
                  adopting={template !== undefined}
                  onTemplate={state.startFromTemplate}
                  sources={others.filter(({ country }) => country !== null)}
                  sourceId={state.sourceId}
                  source={state.source}
                  copying={state.copying}
                  setup={setup}
                  onSource={state.copyFrom}
                  onNothing={state.startFromNothing}
                />
              )}
              {setting && (
                <PageFormContext key={showing} value={setForm}>
                  <SettingPane
                    setting={{ ...setting, steps }}
                    inSteps={inSteps}
                    waitingPeriodNotes={waitingPeriodNotesIn(
                      [...above, policy],
                      setting.part === "leaveYear"
                        ? types
                        : types.filter(({ id }) => id === setting.part),
                    )}
                    form={
                      <SettingForm
                        part={inSteps ? showing : setting.part}
                        policy={policy}
                        above={above}
                        types={types}
                        others={others}
                        typeName={typeName}
                        today={today}
                        action={action}
                        onSet={(patch) => {
                          state.set(patch);
                          goOn();
                        }}
                        onSetType={(typeId, entry) => {
                          state.setEntry(typeId, entry);
                          goOn();
                        }}
                      />
                    }
                    onKeep={() => state.keep(setting.part)}
                    onWithdraw={() => state.setEntry(setting.part, "withdrawn")}
                    onChoose={(part) => part !== showing && leaveFor(part)}
                  />
                </PageFormContext>
              )}
              {showing === "review" && (
                <Review
                  title={title}
                  setup={setup}
                  reaches={fresh.reaches}
                  inherited={inherited}
                  moving={moving}
                  switching={switching}
                  types={types}
                  parentStack={above}
                  typeName={typeName}
                  parentName={parentName}
                  unitNote={unitNote}
                  refusal={state.refusal}
                  there={there}
                  notReached={notReachedBy(
                    listed,
                    policy,
                    Object.keys(setup.entries),
                  )}
                >
                  <CountryTemplateNote
                    layer={policy}
                    listed={listed}
                    hasTemplate={fresh.countryHasTemplate}
                  />
                  <NotReachedNote
                    listed={listed}
                    region={policy}
                    only={Object.keys(setup.entries)}
                    showsAll
                  />
                </Review>
              )}
            </div>
          )}
        </section>
      </div>
      <SetupBar
        changes={changes}
        busy={state.copying || form?.busy === true}
        refused={form?.refused === true}
        onLeaveAsItWas={goOn}
        warning={warning}
        onReview={() => leaveFor("review")}
        next={
          reviewing
            ? undefined
            : form?.listsNext
              ? `${setting!.name}’s Cases`
              : next.name
        }
        onNext={() => leaveFor(next.part, true)}
        onBack={listAlone || !before ? undefined : back}
        add={
          reviewing
            ? {
                label: there ? "Save Policy" : "Add Policy",
                disabled: state.adding || moving.counting || switching.working,
                onAdd: state.submit,
              }
            : undefined
        }
      />
    </>
  );
}
