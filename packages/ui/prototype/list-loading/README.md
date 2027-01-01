# PROTOTYPE: a list while it loads (throwaway, never merge)

Answers "What does a list look like while it loads?" (#1657), on the list-and-detail layout chosen in #1632.

    npx vite packages/ui/prototype/list-loading

then open http://localhost:5202/. `?variant=A|B|C|D|T`, `&speed=100|450|2000|15000`, `&wait=0|200|500|1000`, `&page=accounts|runs|team`, `&width=wide|phone|both`, `&theme=light|dark`, `&motion=full|still`.

- **T**: today, where the old rows stay as they are, or nothing shows
- **A**: old rows dim; the first opening has a spinner
- **B**: grey rows every time
- **C**: a thin moving bar above the rows
- **D**: grey rows on the first opening, dimming after that

The pink buttons play an action in both frames, or use the list itself. Data is made up and the waits are pretended. After 5s every variant but T adds a line saying that it's taking longer than usual.

D was chosen on 1 Jan 2027, with a wait of 0.2s. The answer is on #1657.
