import { Pager } from "@poc/ui/components/pager";
import type { PagerLinkProps } from "@poc/ui/components/pager";

function link(props: PagerLinkProps) {
  return <a {...props} />;
}

function PagerAt({ page, total }: { page: number; total: number }) {
  return (
    <Pager
      label={`Page ${page} of ${total} rows`}
      page={page}
      pages={Math.ceil(total / 10)}
      size={10}
      total={total}
      href={(to) => `#${to}`}
      renderLink={link}
    />
  );
}

export function FirstMiddleLastAndOnly() {
  return (
    <div className="flex w-72 flex-col gap-4">
      <PagerAt page={1} total={117} />
      <PagerAt page={6} total={117} />
      <PagerAt page={12} total={117} />
      <PagerAt page={1} total={4} />
    </div>
  );
}
