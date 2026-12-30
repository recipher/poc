# An Occasion fixes its setting when it's made, and a Rolling period stores nothing

[0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) works every **Entitlement** out when read, from today's **Policy**, and is safe only because nothing crosses a **Leave year**'s end. [0083](./0083-an-arrival-fixes-each-types-per-arrival-setting-on-its-first-time-off.md) has an **Arrival** store its setting because parental leave does cross it. An **Occasion** and a **Rolling period** cross it too, and take opposite sides. **An Occasion stores its whole setting from the Worker's Effective Policy when it's made, which is always with its first Time off. A Rolling period, forward or backward, stores nothing: today's Policy judges every one, past ones included.** An Occasion can outlast its **Case**, which an **Administrator** may remove, or a move of **Country** or **Account** leave behind, with leave still to take and nothing in today's Policy to say how much. A Rolling period always has today's Policy to read, and no steady moment to fix anything at.

## How it works

**An Occasion**

- **What it stores**: its Case's name, where it has one, its **Allowance** or that there's no fixed amount, the **Unit**, the **Deadline**, the most **Blocks**, whether the Allowance is pro-rated, and the **Full-time week** it's pro-rated against, as days and hours even where the Policy sets none and it comes from the **Working week** and **Standard day**. A **Type** with a single amount and no Cases is stored the same way.
- **What never reaches it**: a Policy edit, a move of Country or Account, or all its Time off being **Declined** or **Cancelled**. Used again a year later, it still has the setting it was made with.
- **A changed date** reworks its Deadline and amount by the stored setting.
- **A changed Case** fixes the setting afresh from today's Policy, the only place a Case can be picked from. While the Type's Unit differs from the stored one, the Case can't be changed, and the form says why: leave counted in **Working days** can't be added to leave counted in calendar days. To correct it, its Time off is Cancelled and entered again for a new Occasion.
- **The Worker's own facts are followed, not stored.** Where the Allowance is pro-rated, the amount is worked out when read from the stored setting, the **Working pattern** in force on the Occasion's date and the **Start date**. Correcting either changes it; a pattern that starts after that day doesn't.

**A Rolling period**

- Its Allowance, length, direction, pro-rating and Full-time week are today's Policy's, and the Working pattern is read as it's recorded now. An edit or a move applies at once, and Time off of the Type taken before a move still counts.

**A Type that changes how it counts**, or is no longer offered, by a Policy edit or a move of Country or Account

- **Nothing is rewritten.** Time off with an Occasion counts against that Occasion alone, for good. Time off with neither an Occasion nor an **Arrival** counts however today's Policy counts its Type, whenever it was taken, and against nothing while that is per Occasion. Changing the Policy back restores every figure.
- **To per Occasion**: Time off already there is never given an Occasion. To count it, it's Cancelled and entered again. The form and the request point out any from the last 12 months.
- **From per Occasion**: the stored setting outlives its Case, but an Occasion takes new Time off only while its Type counts per Occasion, as an Arrival does. What's **Requested** may still be Approved. Its date may be changed and an Adjustment made to it; its Case may not be changed, as today's Policy has none to pick.
- **Adjustments** made for a Leave year count only while the Type counts per Leave year, and ones made for a Rolling period only while it counts per Rolling period.
- **A changed Unit**: each Occasion keeps its own, so one Type's Occasions may differ, and more Time off for an older one counts in that one's Unit.

**What is said of an Occasion**

- **It is never in an Event**, not even by its id on a Time off's, as an Arrival isn't. Nothing outside Time needs it, and it would show which leave is for the same death. A Time off's Event names only the Type and the unit its days are in, calendar days included, so the Inbox can't word a **Notification** with a Case or date.
- **Its History is its own**, and its Time off's never mentions its Case or date. It holds the Case and date it was made with and each change to them. As a changed Case fixes the setting afresh, that Change also holds the setting before and after, and is worded with both amounts. The **Worker** and whoever are their **Approvers** today read all of it.
- **Approving is stopped once** if the Case or date has changed since the Approver opened the request, and they're asked to look again. Declining isn't.
- **Going over and being late are never announced**, for an Occasion or a Rolling period, and there's no reminder that a Deadline is near. They're worked out when read, on the form, the cards and the request.
- **A Tool gives an Occasion's date to its own Worker alone, and its Case to nobody.** What a **Tool** answers leaves Time: the **Shell** keeps it with the **Conversation**, and an **External agent** gets it too. The Worker's own Tool gives each Occasion's date and figures, and links to the page that says what it was for. It also gives what their Policy offers for each Case, which says nothing of what has happened to them. An Approver's Tools list **Leave** for an Occasion by its Type, as Who's off does, with nothing of the Occasion, its figures included. `request_leave` refuses a Type counted per Occasion and links to **My time off**, where the form says who will see what the leave is for.

**A closed Leave year** has no bearing on either. The System makes no **Carry-over** for a Type counted either way, so [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) stands as written: Time off dated in a closed Leave year may be added, changed or Cancelled as usual, and reworks only the Occasion or the Rolling periods. Where its Type gives another **Protected days** ([0085](./0085-a-carry-over-keeps-protected-days-beyond-its-cap-each-with-the-use-by-date-it-began-with.md)) or pauses its **Accrual** ([0098](./0098-accrual-is-worked-out-when-read-and-a-carry-over-also-stores-the-waiting-period.md)), that other Type's Carry-over is fixed again too.

## Considered Options

- **Working an Occasion out from today's Policy**, as 0069 does: one whose Case had been removed or renamed would have no amount, Deadline or most Blocks, and an edit would reach back into leave already part taken.
- **Storing an Occasion's finished amount**, such as 3 days: it would stay wrong when an **Approver** corrected a Working pattern entered late.
- **Fixing a forward Rolling period on the day it opens**: that day moves whenever earlier Time off is Cancelled or recorded late, so a stored setting would have to be moved, dropped or remade each time, and backward periods would still need the other rule.
- **A way to refresh an Occasion from today's Policy**: an **Adjustment** already puts a wrong amount right, and a wrong Deadline or most Blocks refuses nothing.
- **Letting an Occasion take more once its Type counts another way**, by its stored setting: one Type would count two ways in one form. An employer who wants old Occasions to run out leaves the Type as it is and adds another.
- **Giving Time off already there an Occasion** when its Type changes to per Occasion: an action needed only around a change, and days counted as Working days would have to be counted again in weeks or calendar days.
- **Naming the Case in an Approver's Notification**: they could tell a death from a wedding without opening it, but it would put "Death of a child" in emails and on lock screens, and in Events that other Apps can hear.
- **Reminding a Worker before a Deadline**, as [0074](./0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md) does for a Carry-over: Time can't tell a death from a wedding, as an Administrator writes the Case names, and a prompt to use up bereavement leave would land badly.
- **Giving the Worker the Case through a Tool**: "2 days left for your father's funeral" is a more natural answer, but the date is enough to tell two Occasions apart, and "Death of a child" would be kept in Conversations and sent to External agents.
- **Giving an Approver's Tools each Occasion's date and figures**: it would send the date of a colleague's bereavement outside Time.
- **Leaving Leave for an Occasion out of an Approver's Tools**, as Leave for an Arrival is: who's off would miss people, and requests waiting would go unmentioned, to hide a Type that Who's off and the Notification already name.

## Consequences

- A Worker part way through an Occasion loses the use of what's left if the Type stops counting per Occasion, and one part way through leave entered before it started gets a fresh amount. The Policy's dialog says so before it's saved, and refuses nothing.
- A higher Allowance reaches Rolling periods at once, but only Occasions made after it. For one already made, an Administrator adds an Adjustment.
- A lower Allowance can show leave taken in a past Rolling period as over. The Policy's **History** says what changed and when.
- An Occasion made while its Case was wrongly set to no fixed amount takes no Adjustment: changing its Case, or entering its Time off again, is the only remedy.
- Changing an Occasion's Case to another and back picks up today's setting. Nothing prevents it: once any of its Time off has passed an **Approval step** ([0126](./0126-fga-says-what-kind-of-approver-a-user-is-and-time-says-which-step-a-request-is-at.md)), or is **Approved**, only an Approver may, so nobody's approval stands for something else. A request that starts its steps again gives the Worker that back. Where its Type needs no approval, the Worker always may.
- An Occasion's Adjustments are always in its stored Unit, so they never convert. A Rolling period's convert as [0086](./0086-a-policy-counts-each-type-in-days-or-hours-and-every-counted-day-stores-both.md) has it.
- A change to an Occasion notifies nobody, as one to an Arrival doesn't. An Approver who changes the Case of Approved Time off can leave the Worker with less, or over, and the Worker learns of it only from the card and the History.
- A Case picked by mistake stays in the Occasion's History for good, as History is insert-only.
- A Worker who tells the **Assistant** why they're asking has put that in the Conversation themselves. The Tools never ask, and never say which Case an Occasion has.
- An Approver who asks what a Worker has left for an Occasion is given the link to the Worker's page.
