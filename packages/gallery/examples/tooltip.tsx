import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";

const tooltips = [
  [undefined, "Open the menu"],
  ["neutral", "Not started"],
  ["progress", "Draft, March"],
  ["success", "Live, March"],
  ["warning", "Two dates clash"],
  ["critical", "Out of date"],
] as const;

export function Tones() {
  return (
    <TooltipProvider>
      <div className="grid w-fit grid-cols-3 gap-x-32 gap-y-16 p-12">
        {tooltips.map(([tone, text]) => (
          <Tooltip key={text} open>
            <TooltipTrigger className="text-sm">15 March</TooltipTrigger>
            <TooltipContent tone={tone}>{text}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  );
}
