export function meta() {
  return [{ title: "Holidays" }];
}

/** Beside the Countries, on wide screens, until one is picked. */
export default function CountriesIndex() {
  return <p className="text-sm text-muted-foreground">Pick a Country</p>;
}
