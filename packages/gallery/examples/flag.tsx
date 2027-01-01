import { Flag } from "@poc/ui/components/flag";

export function Sizes() {
  return (
    <div className="flex items-center gap-4">
      <Flag country="GB" className="h-4 w-auto" />
      <Flag country="GB" className="h-8 w-auto" />
      <Flag country="GB" className="h-16 w-auto" />
    </div>
  );
}

/** Two that are mostly white, and one that isn’t a rectangle. */
export function Shapes() {
  return (
    <div className="flex items-center gap-4">
      <Flag country="JP" className="h-8 w-auto" />
      <Flag country="CY" className="h-8 w-auto" />
      <Flag country="NP" className="h-8 w-auto" />
    </div>
  );
}
