import { SearchInput } from "@poc/ui/components/search-input";

function nothing() {}

export function States() {
  return (
    <div className="flex w-72 flex-col gap-3">
      <SearchInput
        label="Search Workers"
        placeholder="Search Workers"
        value=""
        onSearch={nothing}
      />
      <SearchInput label="Search for Kenji" value="Kenji" onSearch={nothing} />
      <SearchInput
        label="Search Accounts"
        placeholder="Search Accounts"
        value=""
        disabled
        onSearch={nothing}
      />
    </div>
  );
}

export function Focused() {
  return (
    <SearchInput
      autoFocus
      label="Search Workers"
      value="Kenji"
      onSearch={nothing}
      className="w-72"
    />
  );
}
