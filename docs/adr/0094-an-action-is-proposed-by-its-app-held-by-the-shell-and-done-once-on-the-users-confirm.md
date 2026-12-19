# An action is proposed by its App, held by the Shell and done once on the User's Confirm

The **Assistant** can ask for things to be done as the **User**, starting with a request for Leave in Time. A model that can write to an **App**'s records raises three risks a lookup doesn't: it may act on something the User never asked for, the User may agree to one thing and get another, and a retry may do it twice. This is how an action travels so that none of the three can happen, whatever the model does.

**A Tool that acts has two halves, and can't be defined without both** ([0092](./0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)). `propose` runs every check and writes nothing: it answers a summary of everything that would be done, in the App's words, and a fingerprint of what the summary was worked out from, in a form the App chooses. `do` does it. A call names which half it wants, and one that names neither is refused.

**From a model's turn the Shell only ever asks an App to propose.** No code path in a reply sends `do`. What the App proposes becomes a **Proposal**, shown on a card under the reply with the App's summary, and the model is told only that a card waits and nothing has been done: never the summary, which it could then reword.

**The Shell holds the Proposal**, in the Assistant's table with the Conversation ([0040](./0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)): the Tool, the exact input the model gave, the summary, the fingerprint, the Session it was made in and the Impersonator, if any. It waits for 30 minutes, in that Session only, while its reply is the Conversation's last message, and one waits at a time.

**Only the User's Confirm does it.** Confirm is a route of the Shell's own, with the origin check its other routes make. The browser sends the Proposal's id and nothing else, and the Shell's server sends the App the input it kept. It calls no model, so it is outside the Daily limit, and no reply follows: the card shows the outcome, and the model is told it at the User's next message.

**What runs is what was shown.** On `do` the App asks FGA afresh, runs `propose` again and compares fingerprints. If they differ it does nothing and answers what it would do now, and the card reads Out of date. An App whose records can change between that comparison and its write compares once more inside the write's own transaction, from what it is about to write, and rolls back where it differs.

**It's done once, by two guards.** The Shell moves the Proposal from "to confirm" to "asking" by a conditional write, so a double click or a second tab loses. And the Proposal's id travels as the call's key, which the App stores in a small table of its own in the same transaction as what it writes: a call whose key is already there does nothing and answers what the first did. The table (the key, the User, the Tool, the record made, when) is a migration `@poc/tools` gives each App, and its rows are kept for good: the App's database role can't change or delete one. Try again sends the same key.

**When nobody can tell, the card says so.** An App that refuses, or answers in the envelope's own words that it's unavailable, did nothing: `@poc/tools` never answers that once `do` has begun. Any other answer, a 503 from whatever sits in front of the App included, may come after the App has done it: the card reads "Couldn’t tell whether it was requested", with a link to look and Try again, which the key makes safe. So does a Proposal left at "asking" for over 30 seconds, as when the Shell's server died while asking.

## Considered Options

- **The model calls the acting Tool, after asking "shall I?" in text**: nothing to build. But the confirmation is then the model's own reading of the User's reply, and text inside a record could talk it into acting.
- **The Shell words the summary from the input**: no `propose` step. But the Shell would have to know what each Tool does, and it can't know what the App's rules will make of the input: which days count, what's left after.
- **The App holds what waits to be confirmed** and Confirm names it by id: the App needs no fingerprint. But every App with an acting Tool then keeps a table of things not yet done, with its own expiry, Session and Impersonation rules, in place of one in the Shell.
- **The browser sends the input back on Confirm**: nothing stored in the Shell. But a script in the page could then confirm something the card never showed.
- **A key of the Shell's alone, with no table in the App**: one guard fewer. But a Confirm whose answer is lost can't be retried safely, since only the App knows whether it wrote.
- **A signed token from `propose` that `do` checks**, in place of running `propose` again: no second run of the checks. But it proves only what was true when it was signed, and the records may have changed in the 30 minutes since.

## Consequences

- An App with an acting Tool keeps one more table, and writes its `do` as one transaction that includes the key.
- `propose` runs twice for every action done, once to show and once on Confirm, so its checks must be cheap and have no side effects.
- The fingerprint decides how much may change under a waiting Proposal: too little in it and a changed outcome goes unnoticed, too much and a card goes out of date for nothing. Each Tool chooses.
- A repeat that arrives while the first call is still running asks what its key did once more before it answers that nothing was done, so a first call that finished meanwhile is answered as done, not as a refusal of what now overlaps itself.
- Of two calls racing with one key the loser fails at the insert, and the card reads "Couldn’t tell" until it's tried again.
- The model can still say something was done when it wasn't. It's told the outcome at the next message, and the card, not the reply, is what the User is asked to trust.
- A later acting Tool whose summary doesn't state everything Confirm will do, or which takes free text, breaks what this rests on: each is a new decision.
