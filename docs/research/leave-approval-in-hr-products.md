# How HR products configure leave approval

Research for [#1544](https://github.com/recipher/poc/issues/1544), part of the map [Configurable Leave approval in Time, and an HR manager Account role](https://github.com/recipher/poc/issues/1543).

**Question.** How do established HR products let a customer configure leave approval, and what is the smallest set of step targets and conditions that covers the common cases, given Account roles but no line managers or groups of Workers?

**Date.** 2026-12-30.

## Conclusion

**Step targets: a step names one or more of four, and any one holder decides it.**

| Target                | Stands in for                                                            |
| --------------------- | ------------------------------------------------------------------------ |
| **Workforce manager** | The line manager, the usual first approver                               |
| **HR manager**        | "HR", as a role: the usual second approver                               |
| **Account Owner**     | A senior approver, in place of the "manager's manager"                   |
| **HR team**           | Us. Needed for the default and for Unallocated Workers, not for variety. |

Naming several in one step isn't a luxury: today's behaviour is one step that any Approver may decide, so the default workflow can't be written without it. Three products document several approvers in one step: Deel [D1], Factorial [F1] and OmniHR [O1]. In OmniHR one approval is enough, and in Workday one member of the group is, unless set otherwise [W3].

Leave out a **named person**, which most products offer: HiBob itself warns that a request has no approver once that person leaves [H1]. Leave out **Administrator** as an ordinary target too: products treat it as the fallback and the override. The default must still let Administrators decide, as they do today.

**Conditions: two on a step, both optional.**

1. **Type** is one of a list. This is the common one: Personio [P1], HiBob [H2], Deel [D1] and Factorial [F4] all vary approval by leave type or policy.
2. **Length** is at least a number of days. **None of the six products' documentation shows this for leave.** Three others do: OmniHR [O1], NetSuite [N1] and Zoho People [Z1]. It is cheap and familiar, but less universal than the map assumes.

A step whose condition isn't met is skipped, as in Workday [W2]. "This Type needs no approval" stays the Policy's setting, not a condition.

The other common condition is **who is asking** (department, location, team). We have no such groups, and a workflow per Account already covers the coarse case. The one Worker fact we do hold is **Country**; it is the first condition to add if one is asked for.

**Four rules the workflow needs besides targets and conditions**, because the products differ or fail badly on them:

- **A step nobody can decide must not pass silently.** Four of the six pass it to someone with admin powers: BambooHR [B3], Personio [P1], HiBob [H1] and Workday [W5]. But Workday _skips_ a step when its exclusions leave nobody [W1], which would approve the Leave unseen.
- **The requester never decides, and that is checked per step.** A lone HR manager's own request has nobody at the HR step.
- **An open request keeps the steps it started with.** Workday [W2] and Deel [D1] document this; no product documents moving open leave requests onto new steps.
- **Recorded Leave skips the workflow.** Every product with an answer allows it.

## Method and source limits

The six products the ticket names, plus OmniHR, NetSuite and Zoho People, looked up only for conditions. Every source is the vendor's own site. How each claim was read:

- **No mark:** read on the vendor's page through a fetch tool that returns extracts. The main Workday and Factorial statements were also checked against the page's text.
- **(search text):** the vendor's page as a search engine reported it, not read directly, so lower confidence. This is **all of Personio, HiBob and Deel**, whose help centres refuse automated fetches, and **BambooHR's help centre**, whose pages load empty. Quotes and details here should be checked by hand before anything rests on them.
- **Not documented:** not found in what could be reached. It doesn't mean the product can't do it.

HiBob's articles mix older and newer versions of its help centre. Workday's Request Time Off guidelines page wasn't found, so its leave-specific conditions come from general business process documentation.

## Comparison

| Product   | A step can name                                                                                                    | In order?                                        | Conditions                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------ |
| BambooHR  | The manager and "other supervisors" [B1]; the full list isn't documented                                           | Yes; a denial ends it [B1]                       | Division, department or location, one path each [B2]                           |
| Personio  | Supervisor, supervisor's supervisor, a person, an employee role [P1]                                               | Yes, up to six steps [P2]; a denial ends it [P1] | Leave type; employee attributes such as department, by priority [P1]           |
| HiBob     | Manager, second-level manager, a custom role such as HRBP, a person [H1]                                           | Yes, two levels at most [H1][H2]                 | Leave policy only [H2]                                                         |
| Workday   | A security group, usually role-based [W3]; typically "the worker's manager, HR Partner, or Absence Partner" [W4]   | Yes; steps sharing a letter run in parallel [W2] | A rule on any step; if unmet, "the step will not occur" [W2]                   |
| Deel      | Any member of the organisation; a manager only if added [D1]                                                       | Levels; within one, any order [D1]               | "Conditions" for when a level applies, not explained [D1]; per leave policy    |
| Factorial | "Different people or roles" [F3]. Manager and team lead appear in search text, but may come from its expenses flow | Yes; the previous level must approve first [F1]  | Approval group the employee is in [F1]; leave type needs approval, yes/no [F4] |

All BambooHR, Personio, HiBob and Deel cells are (search text), except BambooHR's conditions.

| Product   | Nobody can approve                                                                  | The approver is the requester                                                                                          | Who may override                                                                                         |
| --------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| BambooHR  | No manager, or the next approver is inactive: to the Account Owner [B3]             | Not documented as a rule. A full admin can record their own time off, approved at once [B3]                            | Admins, after a warning that they bypass others [B4]; in the API, `bypass` needs authority [B5]          |
| Personio  | To the last editor of the approval process [P1]                                     | Anyone with Edit rights on their own time off skips approval [P1][P3]                                                  | Anyone with Edit rights may decide without being an approver [P4]                                        |
| HiBob     | To Admin [H1]                                                                       | Not documented                                                                                                         | Admins, who can also change the approver in bulk [H3][H4]                                                |
| Workday   | An empty group leaves the task unassigned for an administrator to reassign [W2][W5] | Not automatic: exclude the event's subject, with an alternate group. **If all are excluded, the step is skipped** [W1] | Administrators in a permitted group advance it to the next step or the end [W5]                          |
| Deel      | A substitute approver is optional [D1]; without one, not documented                 | Not documented                                                                                                         | Not documented for time off                                                                              |
| Factorial | A substitute is optional [F2]; without one, not documented                          | Not documented                                                                                                         | A "Global Approver": **anyone at any level** with the approve permission, before earlier levels act [F3] |

| Product   | Recorded by a manager or admin                                                                    | Open requests when the workflow changes                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| BambooHR  | Admins' Record Time Off is approved at once [B3]; the API can create and approve in one step [B6] | For a changed workflow, not documented. Changing the employee's manager "will not reroute existing requests" [B3]                |
| Personio  | Skips approval for those with Edit rights [P1]                                                    | A rule applies to new requests [P1]; what happens to open ones isn't stated                                                      |
| HiBob     | The person entering it chooses: "Auto approve this request" [H3]                                  | Not documented                                                                                                                   |
| Workday   | Configurable: bypass approval, or send it to the worker to acknowledge [W4]                       | They keep the old definition; only requests started after the edit use the new one [W2]. One exception found, in recruiting [W6] |
| Deel      | Clients can add time off for a worker [D2]; whether it skips approval isn't documented            | They keep the approvers they had. A new approver sees an older request only if it is cancelled and resubmitted [D1]              |
| Factorial | "Automatically approved", and everyone is notified [F2]                                           | Not documented for leave. For expenses, only new ones change, with a manual **Reset approval flow** [F5]                         |

## What stands out

### Conditions sit in one of two places

- **On the step** (Workday, and apparently Deel): one workflow, and a step is skipped when its rule isn't met [W2].
- **On the whole workflow** (Personio, OmniHR, and BambooHR by path): several workflows, and the highest-priority match is used, with a default for everyone else [P1][O1].

The first fits the map's "ordered steps with conditions", with no priority order to explain. Its own gap is a request for which **every** step is skipped. Personio approves a request outright when its workflow has no steps [P2] (search text). Requiring at least one step without a condition removes the case.

### Length, where it is offered

- **OmniHR**: a rule can apply only to requests less than, more than, at least, or between lengths; its example is 5 days or more [O1].
- **NetSuite**: the reverse, an auto-approval threshold per leave type. "Requests of up to 5 consecutive days will be automatically approved" [N1]. A request mixing types is checked against the highest threshold in it [N1].
- **Zoho People**: criteria include the "no. of days/hours, type of leave" [Z1]. An administrator can use "Approve All Levels" [Z2].

### One person at two steps

Workday can exclude anyone who approved an earlier step [W1]. Where one person approves every approval step, it marks the rest "Automatic Approval" [W3]. The others don't document it. It matters to us because one User may be both Workforce manager and HR manager.

### Editing a request restarts approval

An edited request goes through approval again in BambooHR [B1] and Deel [D3] (search text both). In Factorial, when an employee edits an absence that someone with approval permissions created for them, it becomes pending and a new flow starts [F1]. So recorded Leave can still meet the workflow later.

## Against the map's decisions

- **Ordered steps, no parallel paths or timers:** matches five of six. Workday also has parallel steps.
- **Only the current step's holders decide:** the usual rule, but overrides are looser elsewhere. Factorial lets any later approver finish the request, and Personio anyone with Edit rights. Administrators only is stricter.
- **An Administrator override:** supported by most. BambooHR's warning before bypassing others is worth copying.
- **Workforce managers in place of line managers:** products resolve a manager _for this employee_. Ours is any Workforce manager of the Account, so "manager, then manager's manager" can only be written as two different roles.
- **Reminders only:** Deel has reminders [D1]. Personio can pass a request to a delegate when the approver is absent [P4], which the map rules out; with roles rather than people, any other holder can act.
- **Length as a condition:** see the conclusion. It has less support than Type.

## Questions this raises

1. If a step has no holder other than the requester, does it wait for an Administrator, or is it skipped? Skipping risks nobody deciding.
2. If one User holds the roles of two steps, does one decision count for both?
3. Does Leave recorded by a Workforce manager skip a later HR manager step? The products say yes, but it lets the first step's holder go round the second.
4. Must every workflow have one step without a condition?
5. Is length counted in the Worker's working days or calendar days, and what of Types counted in hours? NetSuite uses the type's own unit [N1].

## Sources

- [B1] BambooHR, Employee Access Manual (search text): <https://help.bamboohr.com/s/article/639584>. The sequential routing and denial statements came from a search across this and [B4], and may be on either.
- [B2] BambooHR, 100+ Ways to Customize BambooHR: <https://www.bamboohr.com/resources/guides/100-ways-to-customize-bamboohr>. It describes approvals in general, not time off by name.
- [B3] BambooHR, FAQ: Time Off Troubleshooting (search text): <https://help.bamboohr.com/s/article/1478228>
- [B4] BambooHR, Approve Time Off (search text): <https://help.bamboohr.com/s/article/788839>
- [B5] BambooHR API, Approve Time Off Request: <https://documentation.bamboohr.com/reference/create-time-off-request-approval>
- [B6] BambooHR API, Time Off: <https://documentation.bamboohr.com/reference/time-off>
- [P1] Personio, Set up time off approval rules (search text): <https://support.personio.de/hc/en-us/articles/26385271786653-Set-up-time-off-approval-rules>
- [P2] Personio, Overview of approvals (search text): <https://support.personio.de/hc/en-us/articles/360000905085-Overview-of-approvals>. The step limit ("up to five more") and the no-steps case came from searches across Personio's approval articles.
- [P3] Personio, FAQ: Time off and attendance (search text): <https://support.personio.de/hc/en-us/articles/6619817395485-Absences-and-attendance-FAQs>
- [P4] Personio, Summary of Time off permissions (search text): <https://support.personio.de/hc/en-us/articles/36540434486685-Summary-of-Time-off-and-Team-calendar-permissions-New-experience>. Delegation is in [P1] or [P2].
- [H1] HiBob, Approval on time off (search text): <https://help.hibob.com/en/articles/4567891-approval-on-time-off>
- [H2] HiBob, Set up and manage time off policies (search text): <https://help.hibob.com/hc/en-us/articles/4409792243985-Set-up-and-manage-time-off-policies>
- [H3] HiBob, Managing Employee Time Off (search text): <https://help.hibob.com/en/articles/4240915-managing-employee-time-off>
- [H4] HiBob, Managing time off requests (search text): <https://help.hibob.com/en/articles/4276313-managing-time-off-requests>
- [W1] Workday, Advanced Business Process Configurations: <https://doc.workday.com/workday-education/en-us/course-manuals/hcm-core-supplemental-for-administrators/advanced-business-process-configurations.html>
- [W2] Workday, Business Process Configuration: <https://doc.workday.com/workday-education/en-us/course-manuals/student-for-administrators/business-process-configuration.html>
- [W3] Workday, Concept: Approval Step: <https://doc.workday.com/admin-guide/en-us/manage-workday/business-processes/business-process-step-types/dan1370797855296.html>
- [W4] Workday, About Time Off Workflows: <https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-time-off/time-off-background-information/about-time-off-workflows.html>
- [W5] Workday, Concept: Business Process Management: <https://doc.workday.com/admin-guide/en-us/manage-workday/business-processes/manage-business-processes/ikj1637605088663.html>
- [W6] Workday, The Job Application Business Process (search text): <https://doc.workday.com/workday-education/en-us/course-manuals/recruiting-for-administrators/the-job-application-business-process.html>
- [D1] Deel, How to Configure Time Off Approval Policies (search text): <https://help.letsdeel.com/hc/en-gb/articles/26276116902673-How-to-Configure-Time-Off-Approval-Policies>. Its substitute wording speaks of timesheet hours.
- [D2] Deel, How to Review and Manage Employee Time Off Requests (search text): <https://help.letsdeel.com/hc/en-gb/articles/4412320367377-How-to-Review-and-Manage-Employee-Time-Off-Requests>
- [D3] Deel, How to Manage Direct Employee Time Off Requests (search text): <https://help.letsdeel.com/hc/en-gb/articles/20466554214033-How-to-Manage-Direct-Employee-Time-Off-Requests>. The statement came from a search across Deel's request articles, so it may be in [D2].
- [F1] Factorial, How to create time off approval systems: <https://help.factorialhr.com/en_US/absences-approvals/how-to-create-time-off-approval-systems>
- [F2] Factorial, About the time off approver: <https://help.factorialhr.com/en_US/absences-approvals/about-the-time-off-supervisor>
- [F3] Factorial, Global Approver Role for Absences: <https://help.factorialhr.com/en_US/absences-approvals/global-approver-role-for-absences>
- [F4] Factorial, How to create absence types: <https://help.factorialhr.com/en_US/absences-approvals/how-to-create-absence-types-2>
- [F5] Factorial, How do I set up the approval flow? (expenses): <https://help.factorialhr.com/control-and-approve/how-do-i-set-up-the-approval-flow>
- [O1] OmniHR, How to Add Time Off Approval Flow by Duration: <https://omnihr.freshdesk.com/support/solutions/articles/157000219841>
- [N1] Oracle NetSuite, Setting Up Time-Off Type Auto-Approval and Time-Off Self-Approver: <https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/subsect_161535656280.html>
- [Z1] Zoho People, Multiple Criteria. Simple Approvals. (vendor blog): <https://www.zoho.com/blog/people/zoho-people-multiple-criteria-simple-approvals.html>
- [Z2] Zoho People, Approvals: Overview and Use Cases: <https://help.zoho.com/portal/en/kb/people/administrator-guide/common-settings/articles/approvals-overview-use-cases>
