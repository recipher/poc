import type { AppFormProps } from "@poc/ui/lib/app-form";
import type { PagerLinkProps } from "@poc/ui/components/pager";
import { type Note, Notes } from "@poc/ui/patterns/notes";

const notes: Note[] = [
  {
    id: "4",
    by: { name: "Aisha Khan" },
    at: "2027-03-15T07:00:00Z",
    text: "Moving to the York site next month.\n\nAsk about parking before then.",
  },
  {
    id: "3",
    by: { name: "Tom Reed" },
    at: "2027-03-14T09:30:00Z",
    text: "Has her own van and tools. Prefers early starts, and is usually on site by 7. Her brother Kenji works at the same place, so check which Tanaka a delivery is for before you sign for it.",
  },
  {
    id: "2",
    by: { name: "Priya Shah" },
    at: "2027-02-22T11:45:00Z",
    text: "https://example.com/certificates/working-at-height/2027/refresher/kenji-tanaka/0123456789abcdef0123456789abcdef0123456789abcdef",
  },
  {
    id: "1",
    by: { name: "Priya Shah" },
    at: "2025-11-03T08:00:00Z",
    text: "Started with us today.",
  },
];

const shared = {
  notes,
  page: 1,
  pages: 3,
  size: 4,
  total: 11,
  href: (page: number) => `#${page}`,
  renderLink: (props: PagerLinkProps) => <a {...props} />,
};

function renderForm({ onSubmit, ...props }: AppFormProps) {
  return (
    <form
      {...props}
      onSubmit={(event) => {
        onSubmit?.(event);
        event.preventDefault();
      }}
    />
  );
}

const form = { adding: false, added: 0, renderForm };

export function CanAdd() {
  return <Notes {...shared} form={form} />;
}

export function CanAddOnAPhone() {
  return <Notes {...shared} form={form} />;
}

export function CannotAdd() {
  return <Notes {...shared} page={2} />;
}

export function NoneYet() {
  return <Notes {...shared} notes={[]} pages={1} total={0} form={form} />;
}

export function NoneYetAndCannotAdd() {
  return <Notes {...shared} notes={[]} pages={1} total={0} />;
}

export function Refused() {
  return (
    <Notes
      {...shared}
      form={{
        ...form,
        invalid: { errors: { text: "Enter a Note" }, values: { text: "" } },
      }}
    />
  );
}

export function Adding() {
  return <Notes {...shared} form={{ ...form, adding: true }} />;
}
