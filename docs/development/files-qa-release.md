# Releasing Files on `qa`

The checklist for [#1363](https://github.com/recipher/poc/issues/1363), in order. **Every step is Johnny's: an agent never deploys, announces or signs off.** Copy the boxes into the issue and tick them there. **Made-up files and people only**: real files wait for [#1330](https://github.com/recipher/poc/issues/1330).

**Why this order:** the platform goes first, because Files' deploy reads links the platform publishes, then Files, so that it's listening, then Entities, and only then the announces, which nobody would hear before.

So where the ticket says "Files is deployed first", it means before the announces, not before the platform.

## Before you start

- [ ] The spec's pull request is merged to `main`, **without [#1362](https://github.com/recipher/poc/issues/1362)**, which opens Files. Deploy everything below from that commit, platform and External Apps alike.
- [ ] `qa` can email any address ([#1125](https://github.com/recipher/poc/issues/1125)), which ends in a platform deploy: step 2 can be that one. Until then only the Novu account's own address gets email, and step 11 can't pass.
- [ ] You're an **Administrator** on `qa`, and have test mailboxes you can read for each side. A **Payroll provider member** of an External provider needs one at a domain that isn't ours.

## Deploy, with only Administrators seeing Files

1. - [ ] **Make the clients and set the secrets.**
     - Files: its Auth0 client, `poc-files-deploy`, and its FGA client, `files` ([its Setup](../../external/files/README.md#setup)).
     - Entities: its new FGA client, `entities-writer`, which may only write and delete tuples ([A stage's FGA](fga.md#a-stages-fga)).
     - Put each App's values in its own `.env.qa`, then run `npm run secrets:set -- --stage qa` in `external/files` and in `external/entities`.
2. - [ ] **Deploy the platform**: `npm ci && npm run deploy:qa`, from the root. It brings Files' Admission, the FGA model, Access's rule that makes members Users, Home's lines and the S3 endpoint. Connections to S3 open at that moment drop once.
3. - [ ] **Deploy Files**: in `external/files`, `npm ci`, read `npx sst diff --stage qa`, then `npm run deploy:qa`. If it fails with an access error on `FilesMalwareProtection`, its new role wasn't ready: deploy again. If the error names `iam:PassRole`, your AWS access can't make GuardDuty's plan: ask for that permission, or have someone who has it deploy Files. Until then `FILES_SCANNER=off` in `.env.qa` deploys the rest ([On a deployed stage](../../external/files/README.md#on-a-deployed-stage)), but steps 6 and 7 can't pass, so go no further than step 5.
4. - [ ] **Deploy Entities**: in `external/entities`, `npm ci && npm run deploy:qa`. It has the members and **Overseas bases** its announce carries.
5. - [ ] **Announce** from Account, Worker and Entities, in any order, each through a tunnel to its own database: [Account](../../packages/account/README.md#refilling-copies-of-accounts), [Worker](../../packages/worker/README.md#refilling-copies-of-workers), [Entities](../../external/entities/README.md#refilling-copies-of-entities-records). Each says how many it announced. If one says it couldn't announce some, run it again. Then check that the queue `FilesFailedEvents` is empty.

**Add no members yet**, but for yourself in step 7: adding someone shows them Files.

## Check storage, still with only Administrators

6. - [ ] **Run the storage and scanning script**, in `external/files`, with Files not under Maintenance. If GuardDuty is on in the AWS account, first tell whoever watches it that two test-virus findings are coming.

     ```sh
     npx sst shell --stage qa -- npm run storage:check
     ```

     Answer `y`. It takes a few minutes, or up to an hour if scans don't come. Paste its output in the issue. It must exit without a failure. If it doesn't, see [if the storage check fails](#if-the-storage-check-fails).

7. - [ ] **Send one file in the browser.** The script runs as you, so only this shows that Files' own server and Lambda have the access they need.
     1. In **Legal Entities**, **Settings**, **Operations teams**, open a team that operates a **Legal Entity**. On **Members**, add yourself. You already see Files, so this shows it to nobody new.
     2. In Files, press **Send files** and send a made-up PDF to a made-up **Worker** whose email is yours.
     3. After 2 minutes or so it goes from **Checking** to **Available**. Download it and open it.
     4. Under **Downloads** on its page, check that the network address is yours.

**Stop here unless 6 and 7 both passed.** Everything after this shows Files to people.

## Open it

8. - [ ] **Merge #1362 to `main` and deploy the platform again**: `npm run deploy:qa`, from the root. **Workers** and **Account Owners** see Files at once, then **Payroll managers**. Files needs no deploy.
9. - [ ] **Reconcile**, with tunnels to Worker's and Account's databases ([Repairing drift](fga.md#repairing-drift)). It catches any Payroll manager the old server took while deploying.

     ```sh
     npm run fga:reconcile -- --stage qa --worker-port 15432 --account-port 15433
     ```

     Then look, as each: a Worker, an Account Owner and a Payroll manager see Files in the sidebar, and it opens. A **Workforce manager** who is nothing else doesn't see it.

10. - [ ] **Add the members**, in **Legal Entities**. This comes after the platform's deploy in step 2, or they'd get no User and no way to sign in.
      - **Operations teams**: **Settings**, **Operations teams**, the team, **Members**. Only our own domains are taken.
      - **Payroll providers**: **Payroll Providers**, the provider, **Members**. An External one needs its domain under **Email domains** first.
      - Each is told in the **Inbox**, and by email, that they now have access, and the message opens Files. Add yourself to a team that has a member: they and the other Administrators are told instead of you.
      - One provider outside the UK too, with [an Overseas basis](files-runbooks.md#recording-an-overseas-basis), marked as made up.

## Check it, from both sides

11. - [ ] **With each kind of Counterparty**, in two browsers, one a side:

      | Check                                                                                                                               | Payroll provider | Account | Worker |
      | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------- | ------ |
      | We send. It's under **For you** for them, and they download it                                                                      |                  |         |        |
      | They send. It's in our **To do**, under **New files**, and we download it                                                           |                  |         |        |
      | **Ask for files**. It's under **We need from you**, they answer, and we press **Complete**                                          |                  |         |        |
      | **Refused**: a text file holding the [EICAR test virus](https://www.eicar.org). Its sender is told, and nobody else can download it |                  |         |        |
      | We **Recall** one. They see that it was recalled, but not its title or file names                                                   |                  |         |        |
      | They recall one they sent                                                                                                           |                  |         |        |
      | An email arrives on each side, naming no title, file or kind of file                                                                |                  |         |        |

      Tell whoever watches GuardDuty about the test virus, and expect your own antivirus to object. A file with a password is no substitute: the form refuses it before it's sent.

12. - [ ] **An Overseas basis**: remove the overseas provider's. Sending is refused, and its member can't download what we sent. Record it again, and both work.
13. - [ ] **An expired link**: download a file with the browser's network tools open, and copy the storage link it used. Open that link over a minute later: storage refuses it. **Download** on the page still works.
14. - [ ] **An iPhone**: as a Counterparty, download a PDF, a Word file, a spreadsheet and a photo. Each keeps its name and opens in the right program. Send a photo back.
15. - [ ] **A Misdelivery, start to finish**, by [its runbook](files-runbooks.md#a-file-went-to-the-wrong-place), with someone who hasn't read it before:
      1. Send a file, and have two people on the other side download it. A Payroll provider or an Account can have two.
      2. One presses **This isn't for us**. Their download stops, and our side and Administrators are emailed.
      3. **Answer** that it went to the wrong recipient. Both people are asked to delete their copies.
      4. One confirms. Remove the other from their side: they show as **Contact outside Files**. **Mark settled**.
      5. **Download timeline**, and check that it has all of that. The row says **All settled**.
      6. **Erase** it, and check that its title and file names have gone, from **What happened** too.
      7. Note whatever the runbook got wrong or left out.

16. - [ ] **Home**: someone with only Files sees what's waiting there.

## Sign off

17. - [ ] **Johnny signs off both sets of checks** on [#1363](https://github.com/recipher/poc/issues/1363): storage (6 and 7), and the browser (11 to 16). Files is then released on `qa`. Real files still wait for [#1330](https://github.com/recipher/poc/issues/1330).

## If the storage check fails

| It says                                 | Look at                                                                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| The scanner isn't `ACTIVE`              | GuardDuty's console, Malware Protection for S3, the plan's status reason. Usually its role or the key                                     |
| Files are tagged, but Files wasn't told | The rule and queues: messages in `FilesScanResults` or `FilesFailedScanResults`, then the Lambda's log. Under Maintenance nothing is told |
| It was killed, and left files           | Run it again an hour later, which deletes them                                                                                            |

Fix it, deploy Files, and run step 6 again from the start.

## If it has to be closed again

**Deploying the old code doesn't close Files**: a deploy writes tuples and deletes none.

- **Within 30 seconds, for everyone**: `npm run maintenance -- on files --stage qa` ([Maintenance](maintenance.md#maintenance-on-a-stage)).
- **For Counterparties alone**: revert #1362's fixed tuple and its Payroll managers' grant, but **keep Account's migration and its line in `index.ts`**, or its next deploy fails. Deploy the platform, then delete the tuples `app:files#viewer_app@app:worker` and each `payroll_manager` on `app:files` by hand ([FGA](fga.md), "Taking a tuple out by hand", which comes with #1362). Payroll provider members see Files until they're removed.
