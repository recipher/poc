import { Pager } from "@poc/ui/components/pager";
import type { PagerLinkProps } from "@poc/ui/components/pager";

function link(props: PagerLinkProps) {
  return <a {...props} />;
}

function PagerAt({ page, pages }: { page: number; pages: number }) {
  return (
    <Pager
      label={`Page ${page} of ${pages}`}
      page={page}
      pages={pages}
      href={(to) => `#${to}`}
      renderLink={link}
    />
  );
}

export function FirstMiddleLastAndOnly() {
  return (
    <div className="flex w-72 flex-col gap-4">
      <PagerAt page={1} pages={12} />
      <PagerAt page={6} pages={12} />
      <PagerAt page={12} pages={12} />
      <PagerAt page={1} pages={1} />
    </div>
  );
}
