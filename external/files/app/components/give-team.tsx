import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { FormField } from "@poc/ui/components/form-field";

import type { Named } from "../data/files.server";
import { giveTeamRefusals } from "../lib/giving-team";
import { useSave } from "../lib/use-save";
import { SaveForm } from "./save-form";

export function GiveTeam({
  teams,
  moves,
}: {
  teams: readonly Named[];
  moves: boolean;
}) {
  const save = useSave(giveTeamRefusals);
  return (
    <SaveForm
      save={save}
      label="Operations team"
      className="mt-2 flex flex-col gap-1"
      fields={["team"]}
      check={({ team }) => (team ? {} : { team: "Choose an Operations team" })}
      beside={() => "team"}
      onSave={({ team }) => save.post({ operationsTeamId: team })}
    >
      {({ field }) => (
        <>
          <FormField {...field("team")} label={moves ? "Move to" : "Give to"}>
            {(control) => (
              <Combobox
                {...control}
                name="team"
                aria-required
                className="w-full"
                options={teams.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                placeholder="Choose a team"
                searchPlaceholder="Search teams"
              />
            )}
          </FormField>
          <Button
            type="submit"
            size="sm"
            variant="outline"
            className="self-start"
            disabled={save.running}
          >
            {moves ? "Move to this team" : "Give to this team"}
          </Button>
        </>
      )}
    </SaveForm>
  );
}
