# PROTOTYPE: the list-and-detail page (throwaway, never merge)

Answers "What does the standard list-and-detail page look like, with its filters and empty states?" (#1632).
Three layouts and the chosen mix, each holding Accounts (the simplest), Track's Pay runs (the busiest) and Time's Team, wide and on a phone.

    npx vite packages/ui/prototype/list-and-detail

then open http://localhost:5201/. `?variant=A|B|C|D`, `&page=accounts|runs|team`, `&state=…`, `&width=wide|phone|both`, `&theme=light|dark`.
Data is made up, and filters work in memory. Badge colours are those chosen in #1630.

D is the mix chosen on 31 Dec 2026, and opens first.
