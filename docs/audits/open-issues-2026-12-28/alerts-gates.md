# Issue triage — group `alerts-gates`

Checked against `main` at `cc56710f66` (2026-12-28). Read-only: nothing in the repo or on GitHub was changed.
Every status below was decided by re-reading the code on today's `main`, found again by function or identifier name. The line numbers in the issues are old; the line numbers here are today's. Paths are relative to `/home/user/waves-customer-portal`.

Not checked anywhere in this report (no production access in this task): live values on Railway (`GATE_ADMIN_BELL_POLICY`, `GATE_ALERT_CATALOG`, `GATE_SMS_PROMPT_AUTOPROMOTE`, `OPENAI_MODEL`) and rows in the production database (`sms_templates`, `admin_alerts`, notifications). No tests or linters were run (no `node_modules`), so function complexity was judged by reading, not measured. Where a finding depends on one of these, the row says so.

Status words: **FIXED** (code now does what was asked, or the faulty code is gone), **STILL TRUE** (defect still in the code), **PARKED** (owner, `docs/sweep-notes.md` or an issue comment accepted it, declined it or said no action is needed), **CAN'T TELL**.

How triage-parked items are marked: several findings are still in the code, and an earlier triage comment only wrote "parked" beside them (set aside for later, with no owner ruling and no `docs/sweep-notes.md` entry). Those rows are marked **STILL TRUE (triage parked)**, so they show up in the live list. **PARKED** is kept for rows where a decision exists. If triage-parked rows should count as PARKED instead, the other count is given under each issue.

Some FIXED rows are findings that turned out to be wrong on re-check (nothing to fix). They say so.

---

## #7303 — Weekly sweep 2026-10-31 — Admin alerts & notifications

Counts: 27 rows. FIXED 10 · STILL TRUE 9 · PARKED 6 · CAN'T TELL 2.
Still true by level: 8 P3, 1 P4. All 9 were set aside by the triage comments (2026-11-02, and 2026-10-31 on #3960); none has an owner ruling. Counting them as PARKED instead: STILL TRUE 0 · PARKED 15.

Verdict: **CLOSE.** Nothing above P3 is still true. All nine silenced owner alerts (the P1) are fixed. Nine P3/P4 leftovers and two production checks remain; A1 is on a billing path and is worth its own small issue. See "Before closing" at the end of this file.

IDs: `B1-a` to `B1-i` are the nine alert sites the issue lists under B1, in the issue's order. `B1-audit` and `B1-prod` are the two extra asks inside B1. `O1` to `O8` are the overflow one-liners in the issue's order (the doc-rot bullet is two rows, O2 and O3). `3960-A7` and `3960-OF1` are the two items carried over from #3960 in the comment of 2026-12-02.

### Part B — alerts deep-dive

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1-a | P1 | The voice agent's hot-lead page to the owner was silently dropped, yet the caller was told the team had been notified. | FIXED | PR #7396 (merged 2026-11-02). `server/services/voice-agent/relay-alert.js:49-52` (`pageDelivered`: only a bell row or a push counts), `:474-478` (sends `relay_hot_lead`), `:496-505` (not delivered: latch left open, claim released for a retry). Allowed to ring: `server/services/notification-bell-policy.js:59` |
| B1-b | P1 | The voice agent's re-service page to the owner was dropped the same way. | FIXED | PR #7396. `server/services/voice-agent/relay-alert.js:582` (`relay_reservice_filed`, push only), `:597-603` (not delivered: the page stays owed). Allowed to ring: `server/services/notification-bell-policy.js:60` |
| B1-c | P1 | The Monday "timesheets ready to approve" text to the owner never arrived. | FIXED | PR #7318 (2026-11-01). Now an admin bell: `server/services/timesheet-approval-bells.js:40-44` (`raiseAdminAlert`, `bellDefault: true`), called from `server/services/time-tracking-crons.js:337` |
| B1-d | P1 | The "new SMS lead ready to price" and "duplicate estimate blocked" owner alerts were dropped. | FIXED | PR #7427 (2026-11-02). `server/services/lead-intake.js:310-318` (`recordOwnerAlert('sms-lead')`), callers `:553`, `:655` |
| B1-e | P1 | The "content pull request stuck over 12 hours" owner alert was dropped. | FIXED | PR #7427. `server/services/content/post-publish-visibility-worker.js:259` (`'content-pr-stuck'`) |
| B1-f | P1 | The "auto-published page has a serious visibility problem" owner alert was dropped. | FIXED | PR #7427. `server/services/content/post-publish-visibility-worker.js:300` (`'content-visibility'`) |
| B1-g | P1 | The daily content digest to the owner was dropped. | FIXED | PR #7427. `server/services/content/autonomous-runner.js:2306` (`'content-daily-digest'`) |
| B1-h | P1 | The blog-drought alert to the owner was dropped. | FIXED | PR #7427. `server/services/content/autonomous-runner.js:2391` (`'content-drought'`) |
| B1-i | P1 | The content engine error alert to the owner was dropped. | FIXED | PR #7427. `server/services/content/autonomous-runner.js:2875` (`'content-engine-error'`) |
| B1-audit | none | The sweep also suggested writing an audit entry whenever the bell policy silences an alert. | PARKED (rebutted) | `docs/sweep-notes.md:21-26`. The audit write exists: `server/services/notification-triggers.js:2155-2168` (`auditBellPolicyMuted` at `:2164`, while `GATE_ALERT_CATALOG=watch`) |
| B1-prod | none | Whether the bell policy is on in production, and whether any hot-lead page was lost between 2026-09-01 and the fix. | CAN'T TELL | Needs production data: the Railway value of `GATE_ADMIN_BELL_POLICY`, and hot-lead receipts with no notification row. The triage of 2026-11-02 says "not run". |
| B2 | P3 | The timesheet alert's link carried a week that the page ignored. | FIXED | PR #7318. Link: `server/services/timesheet-approval-bells.js:32`. Page reads it: `client/src/pages/admin/TimeTrackingPage.jsx:307` passes `weekStart` to `client/src/pages/admin/staff/ApprovalsTab.jsx:18-30` |
| B3 | P3 | One admin's "read all" clears the other admin's unread badge. | PARKED (by design) | `docs/sweep-notes.md:48-53` |

Checks behind the B1 rows:

- No owner-phone alert text is left on the silenced path. Five senders of an `internal_alert` text remain and every one passes `allowOwnerSms: true`, which skips the redirect (`server/services/twilio.js:333`): `server/services/time-tracking-crons.js:50`, `server/services/tech-open-visit-nudge.js:433-439`, `server/services/sms-draft-canary.js:133-134`, `server/services/booking-funnel-canary.js:93-94`, `server/services/seo/backlink-monitor.js:474`. Every other mention of `internal_alert` in `server/` is a filter or a comment.
- What the nine fixed alerts do now. B1-a rings the bell and pushes to the phone. B1-b pushes to the phone for the ticket's own bell card. B1-c rings the bell. B1-d to B1-i each write a quiet line in Agents → Activity (the four "needs you" kinds also show in the needs-you list); they do not ring and do not push. That is the owner's choice of 2026-11-02 about which kinds ring: `server/services/owner-alerts.js:52, 62-66` (the six kinds), `:70-78` (the kinds that ring; none of the six is in it).

### Part A — commit sweep

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P3 | In a partial cancel, the locked re-check of a recurring series' price template does not re-check for a discount saved in between, so the flat tier reprice can land on a series that now carries a discount. | STILL TRUE (triage parked) | `server/services/cancellation-processor.js:643-663` (`applySeriesTemplates`): the locked re-read selects only `id`, `recurring_template_overrides`, `estimated_price`, `primary_line_price` (`:652-653`) and never calls `templateBlockedReason` (`:599-607`). The plan step does call it (`:630`), but on a read that holds no row lock, so a discount saved between that read and the lock is missed. No change to this code since PR #7267. Triage 2026-11-02: "confirmed at HEAD ... a narrow window on a billing path; the fix direction in the finding stands." |
| A2 | P3 | The bug-ID browser extension's per-person limits are kept in memory, so they reset on every deploy. | STILL TRUE (triage parked) | `server/routes/public-bug-id-extension.js:70-88` (no shared store; the header at `:23` says "in memory"). Cost is still bounded by the shared daily cap (`:41`, `server/middleware/public-llm-shared-cap.js`). Triage parked it for the bug-ID lane. |
| A3 | P3 | Switching scheduled jobs off does not remove a live learned texting-prompt rule, and at low volume nothing rolls a bad rule back. | STILL TRUE (triage parked) | `server/services/scheduler.js:1616` (the refresh starts before the jobs-off return at `:1624`); the promote and rollback jobs sit after it (`:5063`, `:5073`); minimum samples at `server/services/sms-prompt-autopromote.js:91, 94, 842, 874`. Neither fix exists: `docs/gates-and-env.md:851` describes the refresh and the manual rollback, but has no line saying a patch survives a cron kill, and there is no alert for "patch live, monitor not running". Softened: the same paragraph says auto-send is off in production, so a patch changes drafts that a person reviews. |
| A4 | P3 | The Mercury payroll "claim" leaves the row in the same state, so two dispatches at the same moment would both send the request. | STILL TRUE (triage parked) | `server/services/payroll-mercury.js:194` (updates only `updated_at` where `state='queued'`). An idempotency key is sent with the request (`:202`). The sweep judged it not reachable today (every caller serializes), and a duplicate would be a second approval request in Mercury, not a payment. |

### Overflow one-liners

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| O1 | P3 | The old SMTP fallback for invoice emails adds the CC address without the do-not-email check. | STILL TRUE (triage parked; cannot run in production) | `server/services/invoice-email.js:886-889`. Production refuses the fallback first: `:877-880` (`smtpFallbackAllowed()`), `server/services/email-fallback-gate.js:15-17` (false when `NODE_ENV` is production) |
| O2 | P3 | A comment still points to a deleted file (`schedule/AnnualPrepayLauncher`). | STILL TRUE (triage parked; cosmetic) | `client/src/components/admin/Customer360ProfileV2.jsx:4067`; the file no longer exists |
| O3 | P3 | A migration comment still describes the removed `GATE_SMS_SHARED_PHONE_LINK`. | STILL TRUE (triage parked; cosmetic) | `server/models/migrations/20261011010000_customers_sms_primary_for_shared_phone.js:6`. It is an applied migration, so the repo's habit is to leave it. |
| O4 | P4 | One shared timer throttles every "cap check failed" warning, so one warning can hide another for a minute. | STILL TRUE (triage parked) | `server/middleware/public-llm-shared-cap.js:32-37`, used at `:66`, `:84` |
| O5 | none | In job costing, a covered visit's prepay share outranks any recorded revenue, a hand-typed correction included. | PARKED (by design) | `docs/sweep-notes.md:54-57` |
| O6 | none | Note: Apple picks up the new app-link exclusions only when its own cache refreshes. | PARKED (no action) | Issue comment 2026-11-02: "need no action". A timing note from 2026-10-31; not re-checked. |
| O7 | none | Note: `/api/dispatch/jobs?status=scheduled` now also leaves out rescheduled and no-show visits, and not every mobile or Intelligence Bar caller was listed. | PARKED (no action) | Issue comment 2026-11-02: "need no action". Callers not re-listed here. |
| O8 | none | Watch item: monthly billing still has no retry after a missed run. | PARKED | `docs/sweep-notes.md:117-123`. It belongs to #6273 and #5874. |

### Carried over from #3960 (comment of 2026-12-02)

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 3960-A7 | P3 | Old lawn-readiness alert rows can never close, and no screen shows them. | CAN'T TELL (needs a production count) | The code is unchanged: `server/services/ops-queue.js:439` still skips the type, and no migration closes the rows. How many open rows exist needs a count in production. |
| 3960-OF1 | P3 | The docs say some switches are "off unless exactly `true`" when the code also accepts `1` and `on`. | STILL TRUE (triage parked; doc only, errs safe) | `docs/gates-and-env.md:447` (`GATE_JOB_CARD`), `:566` (`GATE_TECH_VISIT_NOTIFICATIONS`) against `server/config/feature-gates.js:4867-4869` (`gateEnvValue`), `:3295`, `:3961` |

### Prior fixes the issue records (spot check, not counted above)

The issue lists findings from other sweep issues as "now fixed". They belong to those issues. Each was spot-checked on today's `main`:

| Item | Spot check |
|---|---|
| #3960 B2 (bell links open the visit) | Holds: `server/services/notification-triggers.js:606, 1313`; PR #7244 |
| #3960 B3 (payment-error alerts ring again after 24 hours) | Holds: `server/services/bill-payment-error-alerts.js:9, 184, 190` |
| #3960 B5 (Twilio failure alert no longer repeats on a silenced result) | Holds: `server/services/twilio-failure-alerts.js:433-434` |
| #3960 A4 (test used a block that can no longer happen) | Holds: `server/tests/admin-communications-sms.test.js:585, 608`; no `EMOJI_FOR_CUSTOMER` left in the file |
| #3960 B4 (bell-policy doc contradiction) | Holds: `server/services/notification-bell-policy.js:1-12` |
| #3960 B6 (dead admin NotificationBell) | Holds: `client/src/components/admin/NotificationBell.jsx` is gone; the live one is `client/src/components/NotificationBell.jsx` |
| #3960 A3 (annual-prepay dropdown) | PR #7248 merged 2026-10-31; helpers present at `client/src/components/admin/Customer360ProfileV2.jsx:339-343`; behaviour not re-traced |
| #5874 B3 (held visits alert churn) | Holds: `server/services/unassigned-overdue-detector.js:78, 112, 162`; `server/services/tech-late-detector.js:224` |
| #4616 B2 (automation emails escape names) | Holds: `server/services/automation-runner.js:29-46` |
| #4616 B1 (sequence cursor) | PR #7268 merged 2026-10-31; cursor code at `server/services/automation-runner.js:850, 937-938`; behaviour not re-traced |
| #6341 B1, B3 to B7, B10 | Hold; see the #6341 section below |
| #7246 B1 (three more database suites in CI) | PR #7299 merged 2026-10-31; not re-checked (belongs to #7246) |

The issue's "Still open at HEAD" pointers (#6273 B1/B2/B4/B5/A1, #5874 B2, #4616 B3, #3960 A1/A2/A5, #7246) are not findings of #7303 and were not re-checked here.

### Still true, most serious first

1. **A1** (P3) — *could bill a customer wrongly, in a very narrow window*: a partial cancel reprices a recurring series without re-checking, under the lock, that no discount was saved at that same moment. Later auto-added visits would then carry the flat new-tier price on top of the discount. The fix is small: read the discount columns in the locked re-read and re-run `templateBlockedReason`.
2. **A3** (P3): a learned texting-prompt rule stays live when scheduled jobs are switched off, and never rolls itself back at low volume. Staff still review every draft today, so no wrong text goes out by itself. Needs one runbook line or one alert.
3. **A2** (P3): the bug-ID extension's per-person limits reset on every deploy. The daily cap still bounds the cost.
4. **A4** (P3): the Mercury payroll claim is not exclusive. Safe today; the worst case is a second approval request, not a second payment.
5. **3960-OF1** (P3): docs say "exactly `true`" for switches that also accept `1` and `on`.
6. **O1** (P3): the SMTP fallback CCs without the do-not-email check. It cannot run in production.
7. **O4** (P4), **O2**, **O3** (cosmetic): a shared warning timer and two stale comments.

Can't tell without production data: **B1-prod** (was a hot-lead page lost before the fix?) and **3960-A7** (how many dead lawn-readiness rows are open?).

---

## #6341 — Weekly sweep 2026-10-18 — Feature gates & dead code

Counts: 24 rows. FIXED 16 · STILL TRUE 6 · PARKED 1 · CAN'T TELL 1.
Still true by level: 5 P3, 1 P4. Five of the six were set aside by the triage comment of 2026-10-31; none has an owner ruling. Counting them as PARKED instead: STILL TRUE 1 · PARKED 6.

Verdict: **CLOSE.** Nothing above P3 is still true. All three P2s are fixed (B1 by #7242, B2 by #7195 and then #9024, B3 by #7276). Six P3/P4 leftovers and one production check remain. See "Before closing" at the end of this file.

On the gate-retirement hold (owner 2026-12-06, no routine gate retirement until after 2027-01-04): no row rests on it. The three gates this issue named (B1, B2, B9) were all removed before that date.

IDs: `B*` and `A*` are the issue's own. `O1` to `O5` are the overflow one-liners in the issue's order. `B3-note` is the stale audit row mentioned inside B3. `B10-follow-up` is the MileageTab follow-up from the triage update of 2026-10-31. B11 is three rows, by what was found. O5 is two rows.

### Part B — gates and dead code deep-dive

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P2 | `GATE_AI_BLOG_WRITER` was offered as a kill switch but nothing read it. | FIXED | PR #7242 (2026-10-31). The only mention left is the retired list: `server/config/feature-gates.js:7174` |
| B2 | P2 | `GATE_DATA_HYGIENE_UI` was a dead gate, and the review screen it claimed to gate was open to any admin. | FIXED | PR #7195 (2026-10-31) gated it; PR #9024 (2026-12-01) then removed the gate. Docs now say the screen is always on for admins: `docs/gates-and-env.md:1046`. No reader of the gate is left; route guard `server/routes/admin-data-hygiene.js:30`; the scanner, extraction and reveal keep their own gates (`:128`, `:134`, `:195`) |
| B3 | P2 | Three unmounted V1 route files still looked live (`admin-seo.js`, `admin-backlink-agent.js`, `referrals.js`). | FIXED | PR #7276 (2026-10-31). All three files are gone; only the `-v2` files remain in `server/routes/` |
| B3-note | P3 | An audit spreadsheet still lists deleted route files. | STILL TRUE (cosmetic) | `docs/audits/admin-simplification/module-index.csv:377, 453, 464, 548` (a dated audit snapshot) |
| B4 | P3 | `lawn-report-narrative.js` was orphaned but the Models tab still named it as a live lane. | FIXED | PR #7276. File gone; the lane names only `visit-summary-narrative.js`: `server/services/model-switchboard.js:531` |
| B5 | P3 | `estimate-auto-renew.js` was dead, but the notification catalogue still said estimates renew themselves and the customer is told. | FIXED | PR #7276. File gone; no `auto_renewed` entry in `server/config/notification-events.js`; `server/services/scheduler.js:8323` says extensions are manual only |
| B6 | P3 | `call-sentiment.js` was dead but registered as a live Models-tab lane. | FIXED | PR #7276. File gone; no `call_sentiment` lane in `server/services/model-switchboard.js` |
| B7 | P3 | Two dead modules that text customers (`cancellation-save.js`, `referral-nudge.js`) were still fully wired inside. | FIXED | PR #7276. Both files are gone from `server/services/workflows/` |
| B8 | P3 | `AUTO_DISPATCH_ALLOW_APPLY`, the master switch for schedule changes, was in no gate doc. | FIXED | Documented by PR #8371 (2026-11-23): `docs/gates-and-env.md:835`. Code: `server/services/auto-dispatch/config.js:79`, `server/routes/admin-auto-dispatch.js:94`. Leftover: still no line in `docs/gate-index.md`, because the scanner only matches `GATE_` names (`scripts/lib/gate-scan.js:46`); the issue only said "consider" this part. |
| B9 | P3 | `GATE_FIELD_CONTENT` gated a module that does not exist. | FIXED | PR #6752 (2026-10-26). No mention left in the repo |
| B10 | P3 | About 30 dead client pages and components looked live, and `CLAUDE.md` named one of them. | FIXED | PR #7276, with #7140 (WeatherBar) and #7242 (`CLAUDE.md:39`). Every listed file is gone except two that are live: `client/src/components/report/lawnV2/lawnLayoutCoverage.js` (the finding was wrong to list it) and `client/src/components/TurnstileWidget.jsx` (deleted by #7276, built again by #9384, used at `client/src/components/NewsletterSignup.jsx:31`) |
| B10-follow-up | P3 | The triage kept `equipment/MileageTab.jsx` and noted that the per-vehicle mileage lane had no screen. | FIXED (overtaken) | The file was deleted by PR #8915 (2026-11-29); `GATE_TRUCK_VIEWS_PER_VEHICLE` was removed by PR #7853 (2026-11-13). Each truck's mileage log now shows on the Equipment page: `client/src/pages/admin/EquipmentMaintenancePage.jsx:515-563, 587`; `server/routes/admin-equipment-maintenance.js:26-30, 500-510`. One leftover is listed under "Noticed while checking". |
| B11a | P3 | Text templates that no code sends: health outreach, onboarding follow-ups, churn and cancellation save steps, old balance reminders, estimate auto-renewed, seasonal alert, self-booking confirmation, legacy service reminder, and two `auto_*` keys. | FIXED | Rows removed by migrations in `server/models/migrations/`: `20260514000006_delete_service_reminder_legacy_sms_template.js`; `20260518000001_retire_customer_save_sequences.js:19`; `20260616000003_sms_templates_remove_retired_copy.js:1-10`; `20260706000010_sms_template_cleanup.js:16-60`; `20261224010000_text_templates_cleanup.js:18-33` (PR #10760, owner 2026-12-24 "let's go ahead and do this"). `cold_lead` and `pricing_update` are automation sequences, switched off by `20261215131500_retire_trimmed_automations_and_templates.js:22-29, 51-55` (PR #9482). Nothing re-creates template rows at boot any more: the only insert outside migrations in `server/routes/admin-sms-templates.js` is for variants (`:361`). |
| B11b | P3 | The same list said `appointment_confirmation_v2`, `reminder_24h_v2`, the other `auto_*` keys and `job_*_es` have no sender. | FIXED (the finding was wrong: these are sent) | The keys are built at run time: `server/services/appointment-reminders.js:1761` (`${baseKey}_v2`); `server/services/recruiting-comms.js:243-244` (`${baseKey}_es`); `server/services/new-recurring-welcome-sms.js:6` (`auto_new_recurring`); `server/services/appointment-tagger.js:712-716` (`auto_cockroach`, `auto_bed_bug`, `auto_flea`) |
| B11c | P3 | `ach_failover_card_switched` and `ach_failover_payment_method_changed` have no sender. | CAN'T TELL | No sender and no insert anywhere in the repo; only a copy-update migration names them (`server/models/migrations/20260527100002_sms_surcharge_copy.js:8, 13`). They were not in the 2026-12-24 removal list. Whether the two rows exist in production, and are active, needs a look at the live `sms_templates` table. |

### Part A — commit sweep

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P3 | A Models-tab lane note still names the removed `GATE_LAWN_REPORT_LEAD`. | STILL TRUE (triage parked; cosmetic) | `server/services/model-switchboard.js:403` (note: "lawn v6 copy (GATE_LAWN_REPORT_LEAD); kill LAWN_DRAFT_TIMING_CHECK=off") |
| A2 | P3 | The lead auto-reply drops the customer's name whenever the whole text is longer than one segment, even when the name is not the cause, and writes no log. | STILL TRUE (triage parked: owner call) | `server/services/lead-auto-reply.js:284-298`: `:296` returns the named text only when it fits one segment; `:297` otherwise returns the "there" version with no comparison, no segment check and no log. The shipped copy fits today; it bites only if the template is made longer. |
| A3 | P3 | Before switching on the courtesy-reply rule, check how a bare "Ok" after a reminder that asks for a confirmation is meant to be handled. | PARKED (owner-ratified) | Owner 2026-10-14, as the issue itself says. The gate is gone and the rule is now standing behaviour: `docs/gates-and-env.md:889`; `server/routes/twilio-webhook.js:478-480`. A bare "Ok" is logged and marked read with no bell. |

### Overflow one-liners

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| O1 | P3 | Watch item: in the Intelligence Bar, a read that ends in an error does not switch later writes to confirm cards, so an endpoint that echoed stored text in an error would get past that guard. | STILL TRUE (triage parked; a deliberate boundary, nothing to fix today) | `server/services/intelligence-bar/owner-direct.js:258-263` ("An error, a refusal or a bare note does not taint"), `:312-326` |
| O2 | P3 | The 8 MB response cap looked only at the declared size, so a chunked response was read in full first. | FIXED | PR #8908 (2026-11-29). The body is read as a stream and stopped at the cap: `server/services/intelligence-bar/admin-read-tools.js:313-341`, `:355-357` |
| O3 | P3 | `CONTACT_DICTATION_ENABLED` (on by default, spends on transcription) has no entry in `docs/gates-and-env.md`. | STILL TRUE (triage parked) | Reads: `server/services/contact-dictation.js:41`, `server/services/call-recording-processor.js:10434, 10541`. No mention in `docs/gates-and-env.md`; the only doc line is `docs/call-extraction-hardening-runbook.md:244` |
| O4 | P4 | A database built from migrations alone lacks some indexes on leads that the deleted bootstrap used to add. | FIXED (not true on `main`) | The same indexes are created with the tables: `server/models/migrations/20260401000095_lead_attribution.js:25, 73-77`; `server/models/migrations/20260701000004_leads_soft_delete.js:35`. The later clean-up drops one only when an identical twin exists: `server/models/migrations/20261204083100_drop_verified_duplicate_indexes.js:8-13, 22-27` |
| O5a | P4 | Never-wired files: `managed-assistant.js`, `trimmed-system-prompts.js` and two self-run harnesses under `services/`. | FIXED (deleted) | PR #9229 (2026-12-04) and PR #8915 (2026-11-29). None of the four files exists |
| O5b | P4 | `ai-assistant/tools-expanded.js` is never wired, but it holds working send-text, payment-link and booking tools. | STILL TRUE (triage parked) | `server/services/ai-assistant/tools-expanded.js` exists; only tests load it (`server/tests/ai-assistant-lawn-health-scale.test.js:13`, `server/tests/ai-assistant-send-payment-link-operator.test.js:29`). Deleting it needs the owner's go (repo rule 5). |

### Still true, most serious first

1. **A2** (P3) — *customer message (impersonal, not wrong)*: if the lead auto-reply template is made longer than one text segment, every new lead gets "Hello there" instead of their name, and nothing logs it.
2. **O5b** (P4): a never-wired assistant file still holds working send-text, payment-link and booking tools. It is dormant, but someone could wire it by mistake. Delete or document; deletion is the owner's call.
3. **O3** (P3): `CONTACT_DICTATION_ENABLED`, a paid switch that is on by default, is missing from the gates doc.
4. **A1** (P3): a Models-tab note names a removed gate.
5. **O1** (P3): the Intelligence Bar's error-text boundary. Deliberate; act only if an endpoint starts echoing stored text in its errors.
6. **B3-note** (P3): an audit spreadsheet lists deleted files.

Can't tell without production data: **B11c** (do two unused `ach_failover_*` text templates still exist?).

---

## #3810 — Models tab follow-ups: multi-leg lane model, unpin alias grouping, call-research raw provider

Counts: 9 rows. FIXED 2 · STILL TRUE 7 · PARKED 0 · CAN'T TELL 0.
The seven still-true rows are three pieces of work: item 1 (one change, five lanes), item 2, and a small leftover of item 5.

Verdict: **KEEP — 2 of the 3 numbered items remain, both P2.** Items 1 and 2 are still true. Item 3 and the "also open" satellite ruling are done. None of it touches money or customer messages; it affects what the Models tab shows and what its env composer proposes.

The issue has no triage comment and no owner ruling. Every item was deferred by the session that built #3769 ("Codex P2 deferred under the severity gate's round cap").

IDs: the issue's own numbers. `1a` to `1e` are the five lanes under item 1. `4` is the "Also open" line. `5` is the comment of 2026-09-03.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 1a | P2 | The blog image lane records only the first two models of its chain; the rest are in a note. | STILL TRUE | `server/services/model-switchboard.js:654` (two legs, the rest as text). The real default chain has five: `server/services/content/image-generator.js:133` |
| 1b | P2 | The sealed-exam lane records two of its six exam legs. | STILL TRUE | `server/services/model-switchboard.js:656` (Sonnet and Sol; "Gemini / Luna / Opus / Fable measurement legs too" as text). All six: `server/services/sms-sealed-eval.js:92-112` |
| 1c | P2 | The mentions-prober lane records only its Claude arm; the OpenAI, Gemini and Perplexity arms are in a note. | STILL TRUE, and the note is now out of date | `server/services/model-switchboard.js:655` (the note says `gpt-4o-search-preview` and `gemini-2.5-flash`). The code defaults are `gpt-5-search-api` and `gemini-3.5-flash-lite`: `server/services/seo/llm-mention-prober.js:240, 274` |
| 1d | P2 | The SMS pathology lane does not record its weekly deep pass as a leg. | STILL TRUE | `server/services/model-switchboard.js:418` (note: "summary pass rides DEEP"). The pass: `server/services/sms-pathology-ledger.js:482, 565-566` |
| 1e | P2 | The WDO brief lane does not record its text-only branch as a leg. | STILL TRUE | `server/services/model-switchboard.js:509` (note: "text-only briefs ride contentDraft"). The branch: `server/routes/admin-projects.js:753-757` |
| 2 | P2 | Unpins are grouped by each lane's own variable, not by the variable that is actually deleted, so deleting the shared legacy one resets more lanes than the review shows. | STILL TRUE | `client/src/pages/admin/agents/modelDraft.js:245-257` (grouped by `leg.pinEnv`), `:230` (the delete uses `leg.setEnv`). Two lanes still share legacy `OPENAI_MODEL`: `server/services/model-switchboard.js:492` (property lookup trio, second leg) and `:640` (transcript labelling); alias handling at `:1105-1119`. It bites only when `OPENAI_MODEL` is set on Railway and the lane's own variable is not; live values not checked. |
| 3 | P2 | The call-research lane hid a mistyped provider name and showed a healthy primary. | FIXED (code removed) | PR #10961 (2026-12-24) removed nightly call research. No `CALL_RESEARCH_PROVIDER`, no `call-research-miner.js` and no call-research lane are left |
| 4 | owner ruling | The satellite "one Gemini model" ruling of 2026-09-02 was not coded. | FIXED | PR #4730 (2026-09-24) and PR #4824 (2026-09-25). `server/config/models.js:879` ("one Gemini read, Sol only on a miss"); lane `server/services/model-switchboard.js:491`; the old `server/services/satellite-analyzer.js` is gone |
| 5 | none stated | Five agent runners each carried their own copy of the session loop, which pushed three `run` functions to complexity 28, 48 and 45. | STILL TRUE (small leftover) | Mostly overtaken. Two of the three named runners are deleted (`bi-agent.js` by #10272, `content-agent.js` by #9229), and the third `run` is now short (`server/services/seo/backlink-strategy-agent.js:319-384`, read in full; complexity not measured). A shared module exists and all three remaining runners use it: `server/services/agent-control/session-stream.js:6`, `session-events.js`, `session-guard.js`. What is left: the stream-opening function is copied almost word for word in `server/services/lead-response-agent.js:296-331` and `server/services/seo/backlink-strategy-agent.js:232-265`, and `server/services/content/agents/agent-dispatcher.js:438` has its own. |

### Still true, most serious first

1. **Item 2** (P2): deleting the old `OPENAI_MODEL` variable resets two lanes (property lookup trio and transcript labelling) while the review shows them as separate groups. It matters only if that variable is set on Railway, which was not checked.
2. **Item 1** (P2, rows 1a to 1e, one change): five lanes list only their first one or two models, so "models in use" and the migration counts miss the rest. The mentions-prober note (1c) also names two models the code no longer uses.
3. **Item 5** (small): one stream-opening function is still copied in two agent runners. The complexity problem that prompted it is gone.

---

## Before closing #7303 or #6341

The repo's own sweep rule (`docs/sweep-notes.md:11-17`) says a parked finding "stays listed in the open issue, so the sweep does not re-flag it". The weekly sweep reads the open sweep issues and `docs/sweep-notes.md` to know what to skip. #7303 is the newest Admin-alerts sweep and #6341 is the newest Feature-gates sweep, so there is no newer issue of the same kind that already carries these leftovers. If the two issues are closed, the leftovers above should first be copied into `docs/sweep-notes.md` ("Already-catalogued open findings") or into one short new issue. #3960 was closed this way on 2026-12-02: its two leftovers were re-listed on #7303.

## Noticed while checking (not findings of these issues)

- `server/routes/admin-mileage.js` is still mounted (`server/index.js:1291`, 15 endpoints, among them trip edits and geo-fence writes) but nothing in `client/` calls `/admin/mileage/...` since `MileageTab.jsx` was deleted. The client uses `/admin/tax/mileage` and `/admin/equipment-maintenance/.../mileage` instead. It may be dead; callers outside this repo were not checked, and deleting it needs the owner's go.
- `docs/sweep-notes.md:91` says "SMS template rows are never deleted". PR #10760 (owner 2026-12-24) deleted 30. The line is out of date.
- `docs/sweep-notes.md:25` still says the silenced pages "are being converted". They are converted (#7396, #7427).
