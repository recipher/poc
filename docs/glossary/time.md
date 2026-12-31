# Time

The Leave and Absence of **Workers**, and the time they worked, as the Time **App** keeps them, and the **Policies** that decide which **Types** of each a **Worker** may take and how, and whether they must record their time.

Uses **App** from [Platform](platform.md), **User**, **Administrator**, **Account Owner**, **Workforce manager**, **HR manager** and **HR team member** from [Identity](identity.md), **Worker**, **Account**, **Unallocated**, **Start date**, **Leaving date**, **Service date**, **Archived**, **Author** and **Change** from [Records](records.md), **Country**, **Region**, **Holiday** and **Working week** from [Holidays](holidays.md), and **Legal Entity**, **Working day**, **Closure** and **Worked Holiday** from [Entities](entities.md).

## Language

### Time off

**Time off**:
One run of **Leave** or **Absence** of one **Type**, from a first day to a last, that a **Worker** asked for or that was recorded for them. A request is Time off that is **Requested**, not Time off in general.
_Avoid_: Request (as the general term), booking, leave record, absence record

**Leave**:
The **Family** of time off that is planned and asked for before it's taken, such as annual leave or parental leave. A **Worker**'s status of On leave is not it: that is set by hand in the Worker **App**, and Time neither reads nor sets it.
_Avoid_: Holiday (a public holiday), vacation, PTO

**Absence**:
The **Family** of time off that wasn't planned, reported during or after it, such as sickness.
_Avoid_: Sick leave, unplanned leave

**Family**:
One of the two kinds of time off, **Leave** or **Absence**. Every **Type** belongs to one, for good.
_Avoid_: Category, kind, class

**Type**:
A kind of time off **Workers** may take, such as Annual leave or Sickness, in one **Family** and the same in every **Country**. A **Type** is **Archived** rather than deleted.
_Avoid_: Leave type, absence code, reason, category

**Arrival**:
One child or several coming to one **Worker** at once, by birth or by placement, that their parental leave is taken for: its kind, **Birth** or **Placement**, how many children, an expected date and, once it has happened, its actual date. Twins are one Arrival; a second child is another. It is made with the first **Leave** asked for or recorded for it, and nobody decides it on its own: an **Approver** deciding that **Leave** judges it too. The **Worker** and their **Approvers** may put it right until it has its actual date; from then only an **Approver** may, who may also take that date away. Nobody may while the **Worker** is **Archived**. Only the **Worker** and their **Approvers** see it, and once all its Time off is **Declined** or **Cancelled** it is shown only as a choice when the **Worker** or an **Approver** enters **Leave** for an Arrival.
_Avoid_: Child, birth record, family event, life event, Event (a **Records** term)

**Occasion**:
One thing that happened, or will, to one **Worker** that **Time off** of one **Type** is taken for, such as a death, a wedding or a parent's stay in hospital, and that gives them a fresh amount of that **Type**: its **Case**, where their **Policy** names any, and its date, the day it happens or began, which is not the day the **Time off** starts. A second death is another Occasion. It is made with the first **Time off** asked for or recorded for it, and nobody decides it on its own: an **Approver** deciding that **Time off** judges it too. The **Worker** and their **Approvers** may put it right until any of its **Time off** has passed an **Approval step**; while any **Requested** or **Approved** has, only an **Approver** may. Nobody may while the **Worker** is **Archived**. It keeps the settings its **Effective Policy** gave it when it was made, whatever becomes of the **Policy**, until its **Case** is changed, which takes that day's. It takes new **Time off** only while its **Type** counts per **Occasion**; what it has counts against it alone, for good. It never ends, though it may have a **Deadline** from its date; **Time off** past that is shown to the **Worker** and their **Approvers**, never refused. Only they see it, and once all its **Time off** is **Declined** or **Cancelled** it is shown only as a choice when **Time off** of its **Type** is entered. A child coming by birth or placement is an **Arrival**, however short the **Leave** for it.
_Avoid_: Event (a **Records** term), life event, family event, incident, instance, reason

**Case**:
One of the things a **Policy** says a **Type** counted per **Occasion** is given for, such as the death of a parent, by a name an **Administrator** writes, with its own **Allowance**, or no fixed amount, its own **Deadline**, if any, and the most **Blocks** it's usually taken in, all in the **Type**'s one **Unit**. A **Type** has a list of them or a single amount without any, and the **Policy** that sets the **Type** sets the whole list. Where there is a list, every new **Occasion** has one, picked by whoever enters its first **Time off** and never picked for them. The **Occasion** keeps its Case's name and settings as they were when picked, whatever becomes of the list. Extra days for a circumstance, such as Spain's for travel, make a Case of their own.
_Avoid_: Reason, category, sub-type, option, condition

### Sections

**My time off**:
The section of the Time **App** where a **User** who is a **Worker** sees their own **Time off**, calendar and **Balances**, asks for **Leave** and reports **Absence**. Nobody else acts there for them.
_Avoid_: My leave, self-service, dashboard

**My timesheet**:
The section of the Time **App** where a **User** who is a **Worker** records their own **Timesheet**. It is there for a **Worker** whose **Timesheet** is Required or Optional, and, read-only, for one whose **Timesheet** is Off who has recorded before.
_Avoid_: My time, my hours, time tracking

**Team**:
The section of the Time **App** where a **User** sees the **Workers** they are an **Approver** of, with their **Time off**, **Balances** and **Timesheets**, decides their requests, records Time off for them, and records and corrects their **Timesheets**. Nobody sets a Team: it is whoever the **User** is an **Approver** of at that moment, and is not a group of **Workers**.
_Avoid_: Team (as a group of **Workers**), department, direct reports, my people

### Policies

**Policy**:
The **Types** a group of **Workers** may take, and each one's settings: its **Unit**, whether it counts against an **Entitlement**, per **Leave year**, per **Rolling period**, per **Arrival** or per **Occasion**, with what **Allowance**, whether that **Allowance** is pro-rated by a **Working pattern**, which one per **Arrival** never is, and per **Leave year** whether one above the **Full-time week** scales it up, whether it is given from the start of the **Leave year** or earned by **Accrual**, and if so which **Types** pause it and whether it can be taken as it's earned or only from the next **Leave year**, any **Waiting period**, whether joiners get a share of the first **Leave year**, the whole of it, or an amount for each full month up to a most, which only a **Type** given from the start may, whether leavers get the whole last one, and from their first, second or third, and, unless it counts per **Arrival**, whether it needs approval in advance and how far it may be backdated. One that counts per **Leave year** also has any **Steps** its **Allowance** grows by, the **Tiers** a **Carry-over** may hold, whether a deficit carries over too, which **Types** give it **Protected days**, each with its own expiry, and any **Scheduling rules**; one that counts per **Arrival** has its unit, its **Window** and the most **Blocks** it may be taken in; it always needs approval, and may be backdated as far as its **Window** goes. It also sets when its **Workers**' **Leave year** starts, whether their **Holidays** are **Fixed** or **Floating**, their **Standard day**, their **Full-time week**, and their **Timesheet**. It lists only the **Types** it adds to or sets differently from the **Policy** above it. One that lists none and sets no **Leave year**, **Holidays**, **Standard day**, **Full-time week** or **Timesheet** changes nothing for its **Workers**, and an **Administrator** may remove it; the **Default Policy** is never removed.
_Avoid_: Plan, scheme, rule set, leave policy

**Default Policy**:
The one **Policy** at the top, which applies wherever no **Country Policy** or **Account Policy** says otherwise.
_Avoid_: Global policy, base policy, fallback

**Country Policy**:
A **Policy** for the **Workers** of one **Country**, below the **Default Policy**. It may withdraw a **Type** the **Default Policy** offers.
_Avoid_: Statutory policy, local policy

**Region Policy**:
A **Policy** for the **Workers** of one **Region**, below its **Country**'s **Country Policy** and above any **Account Policy**. It may withdraw a **Type** the **Country Policy** offers. An **Account Policy** that sets the same **Type** hides what it says, which is shown, never refused.
_Avoid_: State policy, provincial policy, local policy

**Account Policy**:
A **Policy** for one **Account**'s **Workers** in one **Country**, below that **Country**'s **Country Policy** and **Region Policies**, or in one of its **Regions**, below the one for the whole **Country**. It can't withdraw a **Type** the layers above it offer.
_Avoid_: Client policy, company policy, custom policy

**Country template**:
The **Country Policy** we suggest for a **Country**, from its statutory minimum on a date, with its sources and what it can't hold. It is in force for nobody: an **Administrator** adopts it, which makes an ordinary **Country Policy** of their own that no later version changes. A newer version is shown beside that Policy, with what changed in it, until an **Administrator** marks it as dealt with. No template has been legally reviewed unless it says so.
_Avoid_: Statutory policy, default policy, starter policy, preset, catalogue

**Region template**:
The **Region Policy** we suggest for a **Region**, as a **Country template** is for a **Country**, setting only what the **Region**'s law adds to its **Country**'s.
_Avoid_: State policy, state template

**Effective Policy**:
What a **Worker** may take: their **Account Policies**, **Region Policy**, **Country Policy** and the **Default Policy** taken together, for the **Worker**'s own **Country** and **Region**. An **Unallocated** **Worker**'s has no **Account Policy**, and one with no **Region** has no **Region Policy**.
_Avoid_: Assigned policy, resolved policy, applicable policy

### Working patterns

**Working pattern**:
A **Worker**'s cycle of one to four weeks, Monday to Sunday, each day with a length in hours and minutes, net of breaks, zero for a day not worked, in force from a date until the next one's. It decides their **Working days** and how long each is, in place of their **Country**'s **Working week**, and stays theirs if they move **Country**. Their **Approvers** set it, never the **Worker**, and nobody while they are **Archived**. Before their first, a **Worker** has the **Working week**, every day of it a **Standard day** long.
_Avoid_: Schedule (an **Entities** term), rota, roster, shift, work pattern, contracted hours, FTE

**Standard day**:
How long a **Working day** is for a **Worker** with no **Working pattern** on that date: a length their **Effective Policy** sets, 8h unless a **Policy** says otherwise. It has no dates.
_Avoid_: Default day, normal hours, day length

**Full-time week**:
What a **Policy** takes as full-time, in days a week and hours a week, that a **Working pattern** is measured against to pro-rate an **Allowance**. Unless a **Policy** sets one, it is the **Working week** with each day a **Standard day** long.
_Avoid_: FTE, contracted week, standard week

**Average working day**:
A **Worker**'s **Working pattern**'s total length divided by the number of its days with a length, or their **Standard day** without one: what converts an amount between days and hours.
_Avoid_: Day rate, mean day

### Timesheets

**Timesheet**:
One **Worker**'s record of when they worked, day by day, each day as one or more **Stretches**. It is kept day by day as it's entered: nobody submits a week or a month of it. Their **Effective Policy** makes it Required, from a date, so their days from then until their **Leaving date** need a record; Optional, so they may record but needn't; or Off, so they can't. An **Account Policy** may raise its **Country Policy**'s setting but never lower it. It is the **Worker**'s own record and nobody approves it, though their **Approvers** may make a **Correction** to it. It is kept for good, and nobody may change it while the **Worker** is **Archived**.
_Avoid_: Time record, attendance, hours, registro, clocking, Schedule (an **Entities** term)

**Stretch**:
One unbroken spell of work starting on one day of a **Timesheet**, from a start time to an end time on the **Worker**'s own clock; it may end on the next day, as a night shift does, and is that starting day's. A day holds as many as the **Worker** worked, and its time worked is theirs added up.
_Avoid_: Shift (a planned pattern), entry, punch, clock-in, session

**Break**:
The gap between one **Stretch**'s end and the next's start on the same day. It is worked out from the **Stretches**, never recorded on its own, and is never time worked: a break that counts as working time is part of a **Stretch**.
_Avoid_: Rest, pause, lunch

**Not worked**:
What a **Worker** marks a day of their **Timesheet** with no **Stretches** that they didn't work, though it needed a record. It is the day's record, kept as **Stretches** are.
_Avoid_: Day off, absent, zero hours, Time off

**Expected**:
How long a day of a **Worker**'s **Timesheet** is expected to be: its length on that date, from their **Working pattern** or **Standard day**, less what **Holidays**, **Closures** and **Standing** Time off take of it, a **Half day** off taking half. A day with nothing left expects nothing. It is shown beside what was worked, never compared with it.
_Avoid_: Target, scheduled hours, contracted hours, owed

**Missing**:
A day gone of a **Worker**'s **Timesheet** that needs a record and has none: a **Working day**, as their **Working pattern** or **Working week** makes it, from the date their **Timesheet** became Required, and not before their **Start date**, up to their **Leaving date**, without **Standing** Time off on both of its **Half days**, and with no **Stretch** and not marked **Not worked**. A day covered by Time off that is later **Declined** or **Cancelled** may turn Missing. Days outside a **Worker**'s employment can't be recorded, and days that aren't **Working days** never need a record, though a **Worker** may record them, as they may a day of Time off.
_Avoid_: Gap, outstanding, overdue, unrecorded

**Correction**:
A change to a day of a **Timesheet** that already had a record, **Stretches** or **Not worked**, made once that day could be **Missing**: from midday UTC the day after. It needs a reason, keeps what it replaced in the day's **History**, and marks the day as changed. The **Worker** may make one to any day of their employment, and so may their **Approvers**, who tell them so. Recording a day for the first time, however late, is not one, and nor is changing a day before that midday.
_Avoid_: Edit, amendment, adjustment (an **Adjustment** is to an **Entitlement**)

**Timesheet export**:
A copy of one **Worker**'s **Timesheet**, or of every **Timesheet** of one **Account**'s **Workers**, over the dates its maker picks, as it stands when made: each **Stretch**, and each day **Not worked** or **Missing**. Anyone who may see a **Timesheet** may export it, for an inspector, a workers' representative or the **Worker** themselves; it is only a copy, and the **Timesheet** stays the record.
_Avoid_: Report, register, download, extract

### Deciding

**Approver**:
A **User** who manages a **Worker**'s time, and may record **Leave** or **Absence** for them: the **Account Owner** of the **Worker**'s **Account**, a **Workforce manager** or **HR manager** of it, an **HR team member** of an **HR team** that covers the **Worker**, or an **Administrator**. They see every request of the **Worker**'s, but decide one only when its current **Approval step** names them, or as an **Administrator**, by an **Approval override**. Those who may pass a step are that step's Approvers. An **Unallocated** **Worker**'s only Approvers are those **HR team members** and **Administrators**. Nobody is their own Approver: a **Worker** who is also any of these has their **Leave** decided by another. A **User** is an Approver of a **Worker**, never an Approver in general.
_Avoid_: Manager, line manager, team manager, authoriser, reviewer

**Approval workflow**:
The one to five **Approval steps** a **Worker**'s request passes, in order, before it is **Approved**: for **Leave**, or for **Absence** whose **Type** needs approval, as whether it does is all a **Policy** says of approval. At least one has no conditions, so every request has a step to pass. A decline at any step makes the request **Declined**, whatever was approved before it. Each **Account** has one, for all its **Workers** in every **Country**: the default, or its own once its **Account Owner**, one of its **HR managers** or an **Administrator** sets one, until any of them puts it back to the default. Nobody can change the default, and it also applies to **Unallocated** **Workers** and while the **Account** is **Archived**. It has one step, with no conditions, naming **Workforce managers**, **HR managers**, the **Account Owner** and the **HR team** that covers the **Worker**. **Leave** an **Approver** records passes the same steps as **Leave** the **Worker** asks for, days gone included, and recording it passes the first step if that step names them. Approval covers the days it was given for: cutting or cancelling **Leave** needs no step, while adding or moving days does. A request that gains days starts again at its first step, and **Approved** **Leave** may gain them only from an **Approver** who alone could pass every step it would then need. A request keeps the steps it started with, whatever becomes of the workflow, and takes them afresh only when it starts again: when it gains or moves days, or when its **Worker** moves to another **Account** or becomes **Unallocated**. Whether a **Type** needs approval at all is its **Policy**'s to say, never the workflow's, and is settled when the request is made.
_Avoid_: Workflow (alone), approval chain, approval policy (a **Policy** is something else), process, route

**Approval step**:
One approval in an **Approval workflow**. It names one or more of **Workforce managers**, **HR managers**, the **Account Owner** and the **HR team** that covers the **Worker**, and one approval from anyone it names passes it. The **Account Owner** may also pass one that names either **Account role**, as they implicitly hold both. It may have two conditions: that the **Type** is one of a list, and that the request is at least so many days long. It is skipped unless the request meets all it has. The length is the days counted in that one request, a **Half day** as half, whatever the **Type**'s **Unit**. It is judged as it now stands, so a cut or a **Recount** may make a step fall away or apply: a request is always at the first step it needs and hasn't passed, and is **Approved** once there is none. A step stays passed though whoever passed it loses the role. Nobody passes two steps of one request, but by an **Approval override**, or any step of their own. A step nobody can decide is never skipped: it waits for an **Administrator**.
_Avoid_: Step (alone: an **Allowance**'s rise with **Length of service**), stage, level, approval round

**Approval override**:
An **Administrator**'s decision on a request whose current **Approval step** they couldn't otherwise pass, always with a reason. It may be made at any time, whether or not anyone the step names could decide. Approving passes that one step, and the request goes on to its next; declining ends the request. Recording **Leave**, or adding days to **Approved** **Leave**, is one too where the step doesn't name them. One **Administrator** may override several steps of a request, but never one of their own. Its **History** shows who overrode the step and why, to the **Worker** too.
_Avoid_: Override (alone), bypass, force approval, escalation, **Adjustment** (a change to what a **Worker** may take)

### States

**Requested**:
The state of **Leave**, or of **Absence** whose **Type** needs approval, a **Worker** has asked for, or an **Approver** has recorded for them, that has **Approval steps** still to pass, however many it has passed already. It holds its days: nothing else of the **Worker**'s may overlap it.
_Avoid_: Pending, submitted, awaiting approval, partly approved

**Approved**:
The state of **Leave**, or of **Absence** whose **Type** needs approval, that has passed every **Approval step** it needs, whether the **Worker** asked for it or an **Approver** recorded it. A **Recount** never takes it back to **Requested**, nor does its **Worker** moving to another **Account**.
_Avoid_: Accepted, authorised, confirmed

**Declined**:
The state of a request an **Approver** refused. It is final: the **Worker** asks again with a new one.
_Avoid_: Rejected, refused, denied

**Cancelled**:
The state of time off that was **Requested**, **Approved** or **Recorded** and then called off, by the **Worker**, an **Approver** or the System. It is final.
_Avoid_: Withdrawn, revoked, deleted, retracted

**Recorded**:
The state of time off whose **Type** needs no approval, such as sickness, from the moment it's entered, by the **Worker** or for them. Nobody decides it.
_Avoid_: Reported (what a **Worker** does, not the state), logged, auto-approved

**Standing**:
**Time off** that is **Requested**, **Approved** or **Recorded**: it holds its days, so nothing else of the **Worker**'s may overlap it, and it is what a **Balance** and a **Recount** count. **Declined** and **Cancelled** Time off is not.
_Avoid_: Live (a **Schedule**'s state), active, current, open

**Open**:
**Absence** with no end date yet, which grows by a day at a time until someone gives it one. Being Open is not a state: Open **Absence** is **Recorded**. A **Worker** has at most one, and never of a **Type** counted per **Arrival**.
_Avoid_: Ongoing, indefinite, unending

### Counting

**Half day**:
The morning or the afternoon of a **Working day**, as **Leave** or **Absence** may start or end on one. It counts as half a **Working day**, or in hours half that day's length, the morning taking any odd minute, and belongs to the time off, never to the day: a **Working day** itself has no halves. Time off counted in weeks or calendar days has none: it's whole days.
_Avoid_: Part day, AM/PM, half holiday

**Unit**:
What a **Policy** counts a **Type** in: days, where every **Working day** counts one however long it is; hours, where each counts its length; or, for a **Type** counted per **Arrival** or per **Occasion**, weeks; or calendar days, counted by the **Type**'s **Day count**. Every counted day holds both its days and its hours, so a **Balance** reads in its **Type**'s Unit.
_Avoid_: Measure, basis, counting method

**Day count**:
Which days a **Type** counted in calendar days counts: every day; every day except **Holidays**; or every day except **Holidays** and the weekly rest day, which is Sunday unless the **Policy** names another. It counts only days from the first to the last of the **Time off** as entered, **Working days** or not, and never one outside them.
_Avoid_: Calendar (a **Working week** and its **Holidays**), counting calendar, Werktage, jours ouvrables, six-day week

**Recount**:
Counting again the **Working days** still to come in a **Worker**'s **Leave** or **Absence**, when a **Holiday**, a **Closure**, a **Worked Holiday**, the **Working week**, their **Standard day**, or the **Worker**'s own **Country**, **Region** or **Legal Entity** changes, or whether their **Holidays** are **Floating**; and every counted day from the earliest date it affects, days gone included, when one of their **Working patterns** is added, changed or removed. Otherwise days already past keep the count they had, and Time off counted in weeks is never recounted, as every day of it counts, nor in calendar days, but for a **Holiday** its **Day count** leaves out. Changing a **Type** into or out of calendar days, or its **Day count**, counts again all its **Time off** in **Leave years** still open, or in every one where it counts per **Rolling period**, days gone included.
_Avoid_: Recalculation, adjustment, rebalance

### Entitlements

**Leave year**:
The twelve months a **Worker**'s **Entitlements** run for, the same for every **Type** they may take, **Absence** included. Their **Effective Policy** starts it on a day and month, or on the **Worker**'s **Start date** or a number of months after it, and then the one holding their **Start date** may begin before it. When that start moves, by a change to the **Policy** or of the **Worker**'s **Country**, **Region** or **Account**, Leave years that have ended stay as they are, and the one after them counts only from the day after the last. Each day of time off counts in the Leave year it falls in.
_Avoid_: Holiday year, plan year, cycle, balance period

**Length of service**:
How long a **Worker** has been employed, or is credited as having been, counted from their **Service date**, or from their **Start date** if they have none. A **Service date** changes nothing else: their **Leave years** and any **Waiting period** still go by their **Start date**.
_Avoid_: Seniority, tenure, years of service

**Rolling period**:
The months or weeks, twelve months at most, that a **Policy** may count a **Type**'s **Allowance** over in place of the **Leave year**, running forward or backward as the **Policy** chooses. Forward, one opens on the first counted day of a **Worker**'s **Standing** Time off of that **Type**, and the next on the first such day after it ends, so there may be days in none. Backward, every counted day has its own, ending on that day. Each day of Time off counts in the period it falls in, and a change to any of it may move the periods after it. Days beyond the **Entitlement** are shown to the **Worker** and their **Approvers**, never refused, and what's left unused is neither a **Lapse** nor a **Carry-over**.
_Avoid_: Rolling year, rolling limit (a **Limit** is a **Scheduling rule**), reference period, relevant period, cycle, Window

**Allowance**:
What a **Policy** gives of a **Type** for a full **Leave year** or one **Rolling period**, in its **Unit**: whole and half **Working days**, or hours and minutes; or in calendar days; or for one **Arrival** or one **Occasion**, in any of those or in weeks, where every day counts, **Working day** or not, and seven make a week. Only a **Type** that counts against an **Entitlement** has one, and it may be none at all, leaving the **Entitlement** to **Yearly additions** and **Adjustments**. For a **Leave year** it may grow with a **Worker**'s **Length of service**, by **Steps**. It is the same for every **Worker** the **Policy** reaches: what one of them has beyond it every year is a **Yearly addition**, which joins it before anything cuts it. For an **Arrival** it may be more when two or more children come, or have no limit but the **Window**. It never includes the **Worker**'s **Holidays**: they aren't **Working days**, so a **Policy** giving 28 days a year with the UK's 8 bank holidays among them sets an Allowance of 20. Where they are **Floating**, they are added to an **Entitlement** beside it, not to it.
_Avoid_: Quota, allocation, parental allowance (in some **Countries** a payment)

**Step**:
A **Length of service**, in years and months, and the **Allowance** a **Policy** gives of a **Type** counted per **Leave year** from then on, in place of the one before it. It gives the whole **Allowance**, not an addition, and always more than the one before; until the first, a **Worker** has the **Type**'s own **Allowance**. It is reached on the same date that many years and months on, or the last day of the month that has no such date. A **Leave year** has one **Allowance** throughout: a Step reached partway through one counts for the whole of it, or from the next, as the **Policy** says. A **Type** may have several, one or none, and the **Policy** that sets the **Type** sets them all.
_Avoid_: Service table, service band, **Tier** (a **Carry-over**'s), seniority step, increment, **Approval step** (a request's)

**Window**:
When **Leave** for an **Arrival** may be taken, for one **Type**: from some weeks before the **Arrival**'s date, or that date itself, to the last day of some weeks, months or years after it. It closes from the actual date, or the expected one until there is one, and opens from the earlier of the two, so a child who comes late moves only its close. One that opens on the date itself opens on the actual date, however late. An **Adjustment** may make it close later for one **Arrival**, even once it has ended. Days outside it are refused, though Time off already **Standing** there when it moves stays.
_Avoid_: Period, **Deadline** (an **Occasion**'s), expiry (a **Carry-over**'s)

**Deadline**:
The last day a **Policy** expects **Time off** for an **Occasion** to start by, or to finish by, some weeks, months or years from the **Occasion**'s date, that date being the first day of them. Each **Case** may have one, of either kind, or none. To start by, each piece of Time off is judged by its first day, so one that starts in time may run past it; to finish by, every day after it is late. Unlike a **Window** it refuses nothing: what's late is shown to the **Worker** and their **Approvers**, and Time off before the **Occasion**'s date is never late or early. What's left once it has passed is a **Lapse**.
_Avoid_: Window (a **Window** is for an **Arrival**, and refuses), expiry, cut-off, time limit

**Block**:
One unbroken run of **Standing** Time off of one **Type**, for one **Arrival** or one **Occasion** or, for a **Type** counted per **Leave year**, of the **Worker**'s, with no **Working day**, or half of one, left working between its parts, however many pieces of Time off it is made of. Days inside it that aren't **Working days**, **Holidays** and **Closures** among them, keep it unbroken; Time off of another **Type** on a **Working day** breaks it, and so does a **Half day** left working, so Time off ending on a Friday morning and more from Monday make two. It runs on across the end of a **Leave year**. For a **Type** counted in calendar days it is as long as the days charged in it. A **Policy** may set the most an **Arrival**'s **Leave**, or an **Occasion**'s Time off, is taken in; going over is shown to the **Worker** and their **Approvers**, never refused. For a **Type** counted per **Leave year**, its **Limits** and **Requirements** judge its Blocks.
_Avoid_: Period, instalment, split, spell

**Fixed Holidays**:
A **Worker**'s **Holidays** when their **Effective Policy** makes them days off on their dates: they aren't **Working days**, nothing counts them, and they are no part of any **Entitlement**. Holidays are Fixed unless a **Policy** makes them **Floating**.
_Avoid_: Mandatory holidays, statutory days off

**Floating Holidays**:
A **Worker**'s **Holidays** when their **Effective Policy** makes them days to take whenever they like: each is a **Working day**, and as many days as they have Holidays in a **Leave year** are added to the **Entitlement** of one **Type** the **Policy** names. They count every one of their **Country**'s and **Region**'s Holidays observed on a day their **Working pattern**, or **Working week** without one, works, between their **Start date** and **Leaving date**, each adding a day, or in hours that day's length, whether their **Legal Entity** works it or not, cut down by nothing else. Their **Legal Entity**'s **Closures** stay days off either way. Holidays are Floating for all of their dates or none.
_Avoid_: Lieu days, bank holiday allowance, PH entitlement, floating days

**Entitlement**:
What one **Worker** may take of a **Type** in one **Leave year** or one **Rolling period**, or for one **Arrival** or one **Occasion**. In a **Leave year** it is the **Allowance** of their **Effective Policy** and any **Yearly additions** of theirs, cut down together to the part of the **Leave year** between their **Start date** and their **Leaving date**, and after the last one to end where its start has moved, or, where its **Policy** gives joiners the whole first year, to their **Leaving date** alone, or, where it gives them an amount for each full month, that amount in place of the **Allowance** for every full month from their **Start date** to the end of that year, or to their **Leaving date** in it, up to its most, with only the **Yearly additions** cut down, or, where it gives leavers the whole last year, not at their **Leaving date**, from the **Leave year** it says (the first is the one that holds their **Start date**), and, unless its **Policy** says not, pro-rated by their **Working patterns** against its **Full-time week**, above the **Allowance** only where its **Policy** says so, with their **Floating Holidays** where this is the **Type** they're added to, their **Carry-over** from the year before, or the one expected from it, less its **Lapse** once it has expired, and their **Adjustments**. It is theirs from the start of the **Leave year**, unless its **Type** is earned by **Accrual** or has a **Waiting period**; where **Accrual** can be taken only from the next **Leave year**, the **Allowance** and **Yearly additions** are no part of it until the **Leaving date**. What's left at the end is a **Lapse**, apart from what its **Policy** lets carry over. For an **Arrival** it is the **Allowance** the **Arrival** fixed for that **Type**, whole whatever the **Worker**'s **Start date** or **Leaving date**, with its **Adjustments**; it runs across **Leave years**, and what's left when its **Window** ends is a **Lapse**, never a **Carry-over**. For an **Occasion** it is the **Allowance** the **Occasion** keeps, and in a **Rolling period** that of today's **Effective Policy**, whole whatever the **Worker**'s **Start date** or **Leaving date**, with its **Adjustments**, and there is none where a **Case** has no fixed amount. Where its **Policy** pro-rates it, one **Working pattern** measured against the **Full-time week** scales the **Allowance**, up as well as down: the one in force on the **Occasion**'s date, or on the **Start date** if that is later; on the day a forward **Rolling period** opens; or on the day a backward one ends. Weeks and calendar days are never pro-rated.
_Avoid_: Allowance (the **Policy**'s figure), quota

**Accrual**:
Earning the **Allowance** part of an **Entitlement**, any **Yearly additions** included, through the **Leave year** rather than holding it from the start: at the end of each month of the **Leave year**, a twelfth of it, pro-rated by the **Working patterns** in force that month, each weighted by its calendar days, and cut down by the calendar days of that month the **Worker** was employed, less any whole days within Time off of a **Type** its **Policy** names as pausing it, from that Time off's first day to its last; those days cut the **Entitlement** down too. The month holding the **Leaving date** earns its share on that day, and the last share of a **Leave year** is what's left of the **Entitlement**, so Accrual changes when it is earned, not how much. What it earns keeps its fractions. Their **Carry-over**, **Floating Holidays** and **Adjustments** are not earned this way: each is theirs whole when it comes. A **Policy** sets Accrual for a **Type** counted per **Leave year**; without it, the **Allowance** is theirs from the start. The **Policy** also says when it can be taken: as it's earned, or only from the next **Leave year**, whose **Carry-over** then holds what's left of it, or on the **Leaving date** if that comes first. The second needs a **Tier** with no cap that lasts at least 12 months, or for good. Leave may be taken before it's earned: Time off that goes beyond what will have been earned, or can be taken, by a day of it is shown to the **Worker** and their **Approvers**, never refused.
_Avoid_: Earning, accrued leave, monthly allowance, pro-rata grant

**Waiting period**:
Months, weeks or days from a **Worker**'s **Start date**, once, before their **Entitlement** of a **Type** counted per **Leave year** begins, as its **Policy** sets. It ends the day before the same date that many months, weeks or days on, or the last day of the month that has no such date, so six months from 1 February ends on 31 July and from 31 August on 27 or 28 February. Either nothing is earned until it ends, so the **Entitlement** is cut down from the day after, or it is earned from the **Start date** and only becomes theirs the day after it ends, what was earned in a **Leave year** already over going into that year's **Carry-over**. One cut short by a **Leaving date** never ends, so nothing earned within it becomes theirs. It applies with or without **Accrual**, and Time off within it, before anything is theirs, is shown to the **Worker** and their **Approvers**, never refused.
_Avoid_: Probation, qualifying period, cliff, vesting

**Yearly addition**:
Days or hours an **Administrator** adds to one **Worker**’s **Allowance** of one **Type** every **Leave year**, for what the law gives them that no **Policy** can say, such as for their age or their children: from a first **Leave year** to a last one, or with no end. It is an amount somebody worked out, above zero, in the **Unit** it was made in, with a reason the **Worker** can read; Time never holds the facts behind it. It joins the **Allowance** after any **Step** and before anything cuts it, so the **Start date**, **Leaving date**, **Working patterns**, **Accrual** and **Waiting period** count for both alike, and it is shown apart from it. Several for one **Type** add up, and one counts on its own where the **Policy** gives no **Allowance**. It counts only while its **Type** counts per **Leave year** and the **Worker** is in the **Country** it was made for, whatever their **Account**, and counts again if they move back. It follows a **Leave year** whose start moves. An **Administrator** may change its amount, its **Leave years** or its reason, end it, or stop one made by mistake, each a **Change** in its **History**: that reaches every **Leave year** that hasn’t ended, and none that has.
_Avoid_: Extra leave, standing Adjustment, recurring Adjustment

**Adjustment**:
Days or hours an **Administrator** adds to or takes from one **Worker**'s **Entitlement** for one **Type** in one **Leave year**, or, for a **Type** counted per **Arrival**, for one **Arrival** that has had Time off of that **Type**, or, for one counted per **Occasion**, for one **Occasion** with a fixed amount, or, for one counted per **Rolling period**, on a date while they're employed, in the **Unit** it's counted in, which it keeps if that **Unit** later changes, with a reason the **Worker** can read. For an **Arrival** it may instead, or as well, make that **Type**'s **Window** close some weeks and days later; a later one may take that back, but never so that the **Window** closes before its **Policy** had it. One on a date counts in every backward **Rolling period** that holds the date, or in the forward one that does, or, where none does, the next to open; it never opens one itself. One made for a **Leave year** or on a date counts only while its **Type** counts that way. One made for a **Leave year** moves with it when a corrected **Start date** moves the year. A **Leave year** that has ended and has a **Carry-over** takes no new ones: what the **Worker** has is put right in the year they are in. One that would be made again every **Leave year** is a **Yearly addition** instead. It is countered by another Adjustment, on the same date where it has one, never changed or removed, and making one is not a **Change**: it names its own **Author**.
_Avoid_: Override, correction, carry-over, manual entry

**Carry-over**:
What's left of one **Worker**'s **Balance** for one **Type** when a **Leave year** ends, taken into the next, as far as their **Effective Policy** allows on the day it's fixed: into its **Tiers**, each up to its cap and usable until its own expiry, with any **Protected days** beyond them, and a deficit only where the **Policy** carries one. From a **Leave year** cut down because its start moved, all that's left carries, or any deficit, usable until the next one ends. Each part of it expires on a date, the last day its days may be used, and a part that outlasts the next **Leave year** passes into the next Carry-over with that date, never carried again, unless it's kept there as **Protected days**. The System fixes it when the **Leave year** ends, for a **Worker** still employed the day after, and fixes it again by the same rule, **Allowance**, **Steps**, **Yearly additions**, **Waiting period**, Paused by list, what joiners got in the first **Leave year** (a share, the whole or an amount for each full month), from which one leavers got the whole last and whether the **Allowance** scaled up above the **Full-time week** and when what it earned could be taken if that year's **Standing** Time off or the **Worker**'s **Start date**, **Service date** or **Leaving date** changes, so a later change to the **Policy** or to a **Yearly addition** never reaches it or the year it closed. Where that year ran from the **Worker**'s **Start date** and the date is corrected, it moves with the year, and is removed if the year hasn't ended after all. It keeps the **Unit** it was fixed in. Its days are used soonest to lapse first: carried days that expire within the new year, then the new year's own, then carried days that outlast it. Where a year's **Accrual** can be taken only from the next, every carried day is used before what that year earns, and until the year ends, what it would carry as things stand is expected in the next: worked out when read, never kept, and gone once the **Carry-over** is fixed. It is not an **Adjustment**: nobody makes it, and an **Administrator** changes what a **Worker** has only with an **Adjustment**.
_Avoid_: Rollover, carry-forward, banked leave, Adjustment

**Tier**:
One cap and one expiry in the carry-over rule a **Policy** gives a **Type**: how much of what's left at a **Leave year**'s end it may hold, or no limit, and how long those days last, or for good. A rule has one Tier or two, and what's left fills the one that lasts longest first. Its cap is cut down as the year's **Allowance** was, to the part of the year employed and the **Worker**'s **Working pattern**. The Netherlands' statutory days, kept six months, and its extra days, kept five years, are two Tiers of one **Type**.
_Avoid_: Band, layer (a **Policy**'s place in the stack), level, bucket

**Protected days**:
Days of a **Carry-over** kept beyond its **Tiers**' caps, because Time off of a **Type** the **Policy** names, such as maternity leave or sickness, stopped the **Worker** taking them: as many of the days left as the **Working days** that **Standing** Time off covered in the **Leave year** that ended, or in hours as many as it counted. Where a **Type**'s leave can be taken only from the next **Leave year**, they are instead days carried into the **Leave year** that ended, never what it earned: first those that would lapse with it, then those that would lapse partway through the next, the earliest first. Time off after that **Leave year** counts for none of them, and days that lapsed before it ended are gone. They have their own expiry, set for that **Type**, and keep that date as they pass from one **Carry-over** to the next. They are never protected twice.
_Avoid_: Protected leave (the leave that protects them), statutory carry-over, frozen days, exempt days

**Lapse**:
Days a **Worker** loses unused: what's left of an **Entitlement** when its **Leave year** ends and doesn't carry over, or what's left of a part of a **Carry-over**, a **Tier**'s or its **Protected days**', when it expires, or what's left of an **Arrival**'s **Entitlement** when its **Window** ends, or of an **Occasion**'s when its **Deadline** passes, counting every day of **Standing** Time off up to and including the day it expires as use of it. Each part of a **Carry-over** expires on a date; its unused days are the Lapse, from the day after. Days whose date is the **Worker**’s **Leaving date** or later never lapse: they stay in that **Worker**’s last **Balance**.
_Avoid_: Forfeit, lost days, expired days, write-off (what happens to a deficit that doesn't carry)

**Balance**:
What's left of an **Entitlement**, in its **Type**'s **Unit**: the **Entitlement** less the days or hours of **Standing** Time off: those taken, which are days gone of **Approved** or **Recorded** Time off, those booked, which are its days still to come, and those awaiting a decision, which are **Requested**. It may fall below nothing, and nothing is refused for want of it. One below nothing is a deficit. Where **Accrual** can be taken only from the next **Leave year**, it is what can be used now, and what has been earned for the next is shown apart, never added to it; leave taken early puts it below nothing, and comes off what passes on. There, the next **Leave year**'s counts the **Carry-over** expected from this one, always said to be expected, and that of a **Leave year** after it can't be known yet.
_Avoid_: Remaining, days left (as a term), accrued balance, overdrawn, negative balance

### Scheduling

**Scheduling rule**:
A rule a **Policy** may give a **Type** counted per **Leave year** about when and in what shape its **Leave** is taken, rather than how much: a **Limit** or a **Requirement**. A **Type** has none unless its **Policy** gives it some, and the **Policy** that sets the **Type** sets all of them. None is ever refused: whatever one says is shown to the **Worker** and their **Approvers**, at booking, deciding and recording alike. Its lengths are in days or weeks, whatever the **Type**'s **Unit**: a day is a **Working day** of a **Block**, a **Half day** counting half, and **Holidays** and **Closures** inside it counting nothing; a week is as many days as the **Worker**'s **Working pattern** in force on the **Block**'s first day works a week, on average across its cycle, or their **Working week** without one. So 3 weeks is 15 days for a **Worker** working five days a week and 9 for one working three. For a **Type** counted in calendar days, a day is instead one it counts, and a week is seven of them, or six where its **Day count** leaves out the rest day. In a **Requirement** of a total, which has no one first day, each day is instead its share of a week by the **Working pattern** in force on that day: a fifth for a **Worker** working five days a week then, a third for one working three. Notice alone is calendar time instead, in whole days, weeks or months, months counted as a **Carry-over**'s expiry is.
_Avoid_: Booking rule, scheduling policy, holiday rule

**Limit**:
A **Scheduling rule** that **Standing** Time off breaks as soon as it's there: how much notice each piece of Time off is asked for with, the most in one **Block**, the fewest, or the day a **Block** starts on, or the most **Blocks** in a **Leave year**. A notice Limit may name a **Requirement** of a **Block**, and then holds only for the Time off in the **Block** that meets it, as Denmark's 3 months' notice holds for its 3 weeks in summer. Notice runs from the day the Time off was given, asked for or recorded, to its first day, a **Working day** or not; days a change adds run from the day of the change, and Time off given on or after its first day is never judged for notice. A Limit broken by **Approved** Time off reads as agreed, since the **Worker** asked for it and an **Approver** approved it with the Limit shown; broken by Time off that is **Requested** or **Recorded**, it reads as broken. Nothing records an agreement: an agreement for a whole group of **Workers** is a **Policy** that sets the **Type**'s **Scheduling rules** differently.
_Avoid_: Constraint, restriction, check

**Requirement**:
A **Scheduling rule** saying a **Leave year**'s **Standing** Time off must include a **Block** of its **Type** with at least so many days or weeks inside its **Season**, as France's 2 weeks between 1 May and 31 October; without a **Season**, inside the **Leave year** itself, counting only that year's days of a **Block**. Or it asks for a total: at least so many days or weeks of its **Type** in the **Leave year**, in however many pieces, as Denmark's 4 weeks. Every day of **Standing** Time off of the **Type** in that **Leave year** counts towards a total, whether it uses that year's **Allowance** or a **Carry-over**, and the same days may meet a **Requirement** of a **Block** too. A total has no **Season**, and a **Type** has one at most. A **Requirement**'s length is cut down to the part of that **Leave year** the **Worker** is employed, to the half day below, or the whole day for a **Type** counted in calendar days, as a **Tier**'s cap is, and so is one in a **Leave year** that counts only from the day after the last one ended; a **Waiting period** in which nothing is earned counts as time before they were employed. **Accrual**, **Adjustments** and **Carry-over** don't change it. It holds in a year only if the part of its **Season** between the **Worker**'s **Start date** and **Leaving date** has **Working days** enough for that **Block**, or for a **Type** counted in calendar days enough of the days it counts, or that part of the **Leave year** enough for that total; otherwise it doesn't apply that year. It is not yet met until its **Season** closes, or the **Leave year** ends without one, then met or unmet; while it is not yet met, it reads as booked once **Standing** Time off would meet it, and nothing booked breaks it; a total partly booked says how much is still to book. One still not booked as the last day its **Block** could start inside the **Season** nears, or the last day what a total still lacks would fit in the **Leave year** around their other Time off, is told to the **Worker** and their **Approvers**, once. A **Type** may have more than one of a **Block**.
_Avoid_: Main stretch (a **Stretch** is worked time), main holiday, hovedferie, obligation, target

**Season**:
The part of each year a **Requirement**'s **Block** must fall in, as its **Policy** sets it: from a day and month to a day and month, shorter than a year, the same for every **Worker** on that **Policy**, and never starting or ending on 29 February. It may run across 31 December or the end of a **Leave year**. A **Leave year**'s Season is the one that opens in it, so Denmark's 1 May to 30 September belongs to the **Leave year** from the September before, and a **Block** meets it with days that count in the next **Leave year**. It is never split between two, so **Workers** whose **Leave years** start on their own **Start dates** may meet the same summer's for different ones, and a **Leave year** cut down to days in which none opens has none. Unlike an **Arrival**'s **Window**, it refuses nothing.
_Avoid_: Window (a **Window** is for an **Arrival**), seasonal window, holiday period, lomakausi, summer period
