import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { useState } from "react";
import { useFetcher } from "react-router";

import type { Named } from "../data/files.server";
import { type GiveTeamAnswer, giveTeamRefusals } from "../lib/giving-team";

/**
 * Gives the page's Transfer to one of `teams`, or moves it there from the one
 * it has. Its members see it from then on, and nobody else's.
 */
export function GiveTeam({
  teams,
  moves,
}: {
  teams: readonly Named[];
  moves: boolean;
}) {
  const fetcher = useFetcher<GiveTeamAnswer>();
  const [chosen, setChosen] = useState("");
  const giving = fetcher.state !== "idle";
  const failure = giving ? undefined : fetcher.data?.failure;
  return (
    <form
      aria-label="Operations team"
      className="mt-2 flex flex-col items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen || giving) return;
        void fetcher.submit(JSON.stringify({ operationsTeamId: chosen }), {
          method: "post",
          encType: "application/json",
        });
      }}
    >
      <Combobox
        aria-label={moves ? "Move to" : "Give to"}
        className="w-full"
        options={teams.map(({ id, name }) => ({ value: id, label: name }))}
        placeholder="Choose a team"
        searchPlaceholder="Search teams"
        onValueChange={setChosen}
      />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={!chosen || giving}
      >
        {moves ? "Move to this team" : "Give to this team"}
      </Button>
      <p role="status" className="text-destructive">
        {failure && giveTeamRefusals[failure]}
      </p>
    </form>
  );
}
