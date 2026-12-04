import { themeScript } from "../theme-script";

/**
 * The theme's inline script, for every package's `<head>` before `<Meta />`
 * and `<Links />`: it shows the chosen or the system's theme on `<html>`
 * before anything paints. `<html>` needs `suppressHydrationWarning`, since the
 * script changes it before hydration.
 */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: themeScript }} />;
}
