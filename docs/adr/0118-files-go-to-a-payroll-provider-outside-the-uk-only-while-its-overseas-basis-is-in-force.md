# Files go to a Payroll provider outside the UK only while its Overseas basis is in force

Status: Proposed

Letting a **Payroll provider** outside the UK open a file is a transfer abroad under UK GDPR, though the file never leaves `eu-west-2`. It needs a legal ground: adequacy regulations for its **Country**, or a signed agreement with a risk assessment. No law makes software check for one. But whoever sends the payroll that day can't be expected to know, and a rule kept on paper leaves no evidence. So **an Administrator records each such provider's Overseas basis in Entities, and without one in force Files refuses to send to it and stops its members downloading what they were sent.**

**Every provider whose Country isn't the UK needs one**, those in the EEA and **Internal payroll providers** included. Another company of ours abroad is a separate recipient in law.

**It holds** its kind (adequacy, the UK's international data transfer agreement, the EU's standard clauses with the UK Addendum, or other), a reference to where the agreement and risk assessment are kept, a note and a review date. The reference may be left out only for adequacy, and the note only when the kind isn't other. The documents themselves aren't uploaded. An Administrator records what whoever handles data protection decided: Entities doesn't judge it.

**It lasts to the end of its review date**, in UK time, at most 12 months ahead. Entities reminds **Administrators** 30 and 7 days before ([0074](./0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)), with an `Overseas basis review due` Event that carries its Country and review date alone. An Administrator may remove it sooner. Changing the provider's Country removes it too, as it was judged for the old one, and the form says so first. Each is a **Change** in the provider's **History**. An **Archived** provider's can't change until it is restored.

**Files checks it on Send and at every download**, from its **Copy** of the provider, which holds the Country and the review date but not the reference or note. While none is in force:

| What                                                                 | Allowed |
| -------------------------------------------------------------------- | ------- |
| Our staff send the provider a **Transfer**                           | No      |
| Its members download a Transfer we sent                              | No      |
| Its members send us a Transfer, and download what they sent          | Yes     |
| Our staff make a **File request**, and its members see and answer it | Yes     |

Nothing is **Recalled** or deleted, and expiry dates don't move. Recording a basis opens the downloads again. Each refusal says why: our staff are told an Administrator can record one, and members to ask our team.

**Accounts and Workers abroad aren't checked.** A **Worker** opening their own file is probably not a transfer in law, and an **Account**'s own employees' data is probably going back to whoever it belongs to. The lawyer confirms both before the first real file ([#1328](https://github.com/recipher/poc/issues/1328)).

## Considered Options

- **A warning staff can pass**: nobody is held up, but it leaves a legal decision to whoever is sending.
- **A list of adequate countries in the code**, asking only of the rest: less to record, but it goes out of date, and the UK's list and the EU's differ.
- **Refusing only new Transfers when it ends**: gentler, but each opening abroad is a transfer of its own, so files could stay open up to 90 days without a ground.
- **No review date**: nothing would stop a payroll by surprise, but a ground recorded once would be trusted for good.
- **Keeping it in Files**: the check is there, but it's a fact about the provider, whose members and domains Administrators already set in Entities.

## Consequences

- A forgotten review stops a provider's payroll files until an Administrator records it again.
- A provider in the UK whose people work abroad isn't caught, as only its Country is looked at. Its contract has to cover that.
- One basis stands for both UK and EU law, which can need different grounds. A runbook tells whoever records it to check both.
- A File request reaches a provider with no basis, so the form tells staff to keep personal data out of its title.
- What a provider's members see in Entities ([0110](./0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)) isn't checked: it names **Legal Entities** and **Pay groups**, never **Workers**.
- A change in Entities takes effect when its Event reaches Files, normally in seconds. The review date needs no Event.
