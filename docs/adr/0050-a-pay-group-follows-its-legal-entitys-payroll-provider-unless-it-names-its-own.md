# A Pay group follows its Legal Entity's Payroll provider unless it names its own

Every **Legal Entity** has a **Payroll provider**, which runs payroll for most of its **Pay groups**. Occasionally one Pay group is run by a different provider. **A Pay group either follows its Legal Entity's Payroll provider, storing none of its own, or names its own.** When it follows, its provider is whatever the Legal Entity's is at that moment: change the Legal Entity's, and every Pay group that follows it moves too. That change writes one Change, on the Legal Entity, and none on the Pay groups that follow it. A Pay group's own Changes record "Same as legal entity" or the provider it names.

## Considered Options

- **Copying the Legal Entity's provider onto each Pay group when it's added**: simpler to read, since every Pay group has a provider. But switching a Legal Entity to a new provider would mean editing every Pay group, and the record couldn't show which Pay groups deliberately differ and which just haven't been updated.
- **A provider on Pay groups only**: most Legal Entities use one provider for all their Pay groups, so it would be set again for every Pay group, with nothing saying they're meant to match.

## Consequences

- Anything reading a Pay group's provider, such as Schedules and a Payroll provider's Used by tab, must work out its effective provider: the Pay group's own, else its Legal Entity's. It shouldn't read the Pay group's column alone.
- The provider a Pay group had at some past moment is found from two Histories, the Pay group's and its Legal Entity's.
