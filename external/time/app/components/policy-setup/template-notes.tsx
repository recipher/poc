import { regionNoun } from "@poc/ui/lib/regions";
import {
  type AdoptableTemplate,
  gradeTexts,
  notesTitles,
} from "../../lib/country-templates/template";
import { listed } from "../../lib/listed";
import { WarningNote } from "../policy-dialogs/dialog-parts";
import { Listed, NotReviewed, TemplateSources } from "../template-parts";

export function TemplateNotes({
  template,
  comparing = false,
}: {
  template: AdoptableTemplate;
  comparing?: boolean;
}) {
  const { archived, notGiven, about, sources, cannotHold, forEachWorker } =
    template;
  const [is, it] = archived.length === 1 ? ["is", "it"] : ["are", "them"];
  return (
    <div className="flex flex-col gap-3 rounded-md border p-3 text-[13px]">
      <NotReviewed>
        {comparing
          ? "This changes nothing in the Policy, which is yours to keep up with the law."
          : "Once added, the Policy is yours to change and to keep up with the law."}
      </NotReviewed>
      {archived.length > 0 && (
        <WarningNote>
          {listed(archived)} {is} Archived, so{" "}
          {comparing
            ? `${it === "it" ? "it isn’t" : "they aren’t"} compared. To compare ${it}, restore ${it} first.`
            : `this leaves ${it} out. To have ${it}, restore ${it} first, then set the Policy up again.`}
        </WarningNote>
      )}
      <p>
        {gradeTexts[template.grade]}
        {notGiven.length > 0 &&
          (template.region
            ? ` It leaves ${listed(notGiven)} as the layers above have ${notGiven.length === 1 ? "it" : "them"}, as the ${regionNoun(template.country).toLowerCase()}’s law adds nothing.`
            : ` It sets nothing for ${listed(notGiven)}, as the law gives none.`)}
        {template.region &&
          " What it says of a Type replaces all the layers above say of it."}
      </p>
      <Listed title={notesTitles.cannotHold} items={cannotHold} />
      <Listed title={notesTitles.forEachWorker} items={forEachWorker} />
      <Listed
        title={notesTitles.about}
        items={about.map(({ type, text }) => (
          <>
            <span className="font-medium">{type}</span>: {text}
          </>
        ))}
      />
      <TemplateSources sources={sources} />
    </div>
  );
}
