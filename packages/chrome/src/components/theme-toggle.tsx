import { MoonIcon, SunIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";

import { chooseTheme, type Theme, useTheme } from "../theme";

/**
 * Switches between light and dark, showing the theme it switches to: a moon
 * while light, a sun while dark.
 * A click stores the opposite of what's shown as this package's choice.
 * `theme` is the chosen theme the server read, for the server-rendered icon.
 * It takes `ml-auto`, pushing itself and the user menu to the right.
 */
export function ThemeToggle({ theme }: { theme?: Theme }) {
  const { shown } = useTheme(theme);
  const next = shown === "dark" ? "light" : "dark";
  const label = `Switch to ${next} theme`;
  const Icon = next === "dark" ? MoonIcon : SunIcon;

  return (
    // Its own provider, so the Shell needs none.
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto cursor-pointer"
            aria-label={label}
            onClick={() => chooseTheme(next)}
          >
            <Icon className="size-5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
