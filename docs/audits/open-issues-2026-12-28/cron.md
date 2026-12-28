# Sweep issue triage: group `cron`

Checked against `main` at `cc56710f66` (2026-12-28). Read-only: nothing in the repo or on GitHub was changed.

- Paths are relative to `/home/user/waves-customer-portal`. `scheduler.js` means `server/services/scheduler.js`.
- Line numbers are today's, found again by function name. The line numbers in the issue text are old.
- Production data, Railway variables and the live portal were not read. A finding behind a switch ("dark") is graded on the code and the switch's default. Where the live value decides the answer, the row says so.
- Every overflow one-liner has its own row, so the row counts are higher than the issue's headline count.

Status words:

- **FIXED**: gone from today's code, or overtaken (the code path it described no longer exists).
- **STILL TRUE**: the code still does what the finding says.
- **PARKED**: an owner note, `docs/sweep-notes.md` or the issue's triage comment set it aside. Each parked row was also checked on today's code and says what is still there.
- **CAN'T TELL**: needs production data or an owner answer.

---

## #9181: Weekly sweep 2026-12-03 — Cron & scheduled jobs

**Verdict: KEEP. 3 findings above P3 are still true (B1, B2, B3).**

Counts (45 rows): STILL TRUE 40, FIXED 1, PARKED 1, CAN'T TELL 3.

The issue has no comments, so it has no "Triage done" comment. Nothing in `docs/sweep-notes.md` parks any of its findings.

### Part B: cron and scheduled jobs

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P1 | A job that restarts keep killing never shows in the nightly failing-jobs digest, because the digest's "killed" branch can no longer be reached. | STILL TRUE (partly covered) | `server/services/failing-jobs-check.js:86-92` (`classifyFailureKind` needs `state === 'failing'`, 2 or more consecutive failures and `last_error === DEAD_RUN_ERROR`); `server/utils/cron-lock.js:725-758` (`settleDeadRunningJobs` writes `deploy_interrupted`, never raises the failure counter, and adds `[interrupts=N]` from the second kill); `server/services/intelligence-bar/job-health-tools.js:45-53` (that status reads as interrupted or stale, never failing); the test still builds its row by hand, `server/tests/failing-jobs-check.test.js:79-127`. Cover added since the sweep: the 5:30 AM Morning Ops email (on by default) lists any job cut off in the last 24 hours, `server/services/morning-ops-audit-checks.js:684-716` (#9735, #10248). It does not tell a repeat from a one-off, and the digest branch is still dead. |
| B2 | P2 | On shutdown the server does not stop the cron jobs or wait for running ones, so a job can be cut mid-run or a once-a-day job lost for the day. | STILL TRUE | `server/index.js:2095-2148` (`shutdown` closes sockets and HTTP, then `db.destroy()` with a 5 second race at `:2130`, then `process.exit(0)` at `:2137`; no cron stop, no wait on `activeRuns`). No draining flag in `server/utils/cron-lock.js`, `server/utils/scheduled-cron.js` or `scheduler.js`. |
| B3 | P2 | The referral thank-you email is sent to a member who turned email off; it is live, with no switch. | STILL TRUE | `server/services/referral-engine.js:894-925` (`sendDueReferralRewardEmails` calls `sendRewardEarnedEmail` with no preference read); the friend's email in the same sweep does check, `:862`; the check itself is `customerEmailEnabled`, `:643-651`; cron `scheduler.js:1814-1820` (every 15 minutes, 9:00 to 11:45 AM); `server/services/email-template-library.js` has no `email_enabled` read. |
| B4 | P3 | Four paths drop a scheduled run with only a log line, so job health keeps showing yesterday's success. | STILL TRUE | `server/utils/cron-lock.js:505-510` (no database connection), `:515` (a throwing lock query), `:533-542` (lock session lost before the job body); `server/utils/scheduled-cron.js:87-91` (a replay more than 60 seconds late, warning only). None records a missed run. |
| B5 | P3 | Two 6 PM office alarms look at the scheduled date, so a visit closed two or more days late is never checked. | STILL TRUE | `server/services/assessment-unquoted-alarm.js:57-58, 298-305`; `server/services/tech-handoff-checkin.js:23, 40-42, 97-98` (`ROLLING_WINDOW_DAYS = 1`); crons `scheduler.js:11202-11216`. |
| B6 | P3 | The 6 PM closeout sweep marks its bell "All open stops closed and billed" when the items only aged out of its window. | STILL TRUE (narrowed) | `server/services/closeout-sweeper.js:237-256` (`settleOpenCloseoutBells`, text at `:246`), called when both lists are empty, `:291-294`. Narrowed since the sweep: on-site stops now stay in view for 7 days (`loadStuckVisits`, `:119-142`, `STUCK_LOOKBACK_DAYS = 7`, #9744 and #10746). Confirmed stops are still today-only, and everything still drops out on day 8. |
| B7 | P3 | Monthly and weekly jobs that run on one tick have no catch-up, and the GPS drift check reports success when it failed. | STILL TRUE | GPS drift check `scheduler.js:11195-11200`, with `server/services/scheduling/service-time-gps-check.js:285, 296` returning instead of throwing; monthly close packet `scheduler.js:11184-11189`; competitor-gap miner `scheduler.js:4269-4279` (no restart retry); SiteOne programs check `scheduler.js:2505-2516`; price-scan catch-up reruns only failed or stalled rows, `server/services/price-scan/catch-up.js:39-63`; card-spend digest window is "now minus 24 hours", `server/services/card-spend-alerts.js:293`, and an unwritten bell is logged as deduped, `scheduler.js:6343`. |
| B8 | P3 | Several jobs have no lock and no job-health row, so paid calls can double on a restart overlap and a failure is one log line. | STILL TRUE (2 of the 6 paid jobs since retired) | No lock: rank tracker `scheduler.js:4138-4145`, AI Overview check `:4148-4155`, link-prospect indexer `:4431-4438`, signup classifier `:4451-4459`. Retired 2026-12-15: LLM mention probe (`:4157`) and newsletter autopilot (`:5211-5212`). No job-health row: `server/services/equipment-crons.js:13, 25`; `server/services/analytics/ga4-crons.js:19`; `server/services/bouncie-mileage-crons.js:43, 99`; token health check `scheduler.js:9629-9639`; banking sync `scheduler.js:11245-11255`. The Bouncie 1 AM sync still fetches yesterday only (`bouncie-mileage-crons.js:48-51, 61`), swallows sync errors (`:64-66`), then logs "Daily sync complete" (`:90`). Its weekly re-match is now locked (`:17-33`, `:135`). |
| B9 | P3 | The pre-visit late-balance text and email sweep is switched by an env var that no gate list knows. | STILL TRUE | `server/services/previsit-balance-reminder.js:70` (`process.env.PREVISIT_BALANCE_REMINDER === 'true'`); zero hits in `server/config/feature-gates.js`, `docs/gates-and-env.md` and `docs/gate-index.md`. Its live value was not readable here. |
| B10 | P3 | The 10 AM "one job per minute" rule is broken by newer money jobs, and its guard test cannot see `index.js`. | STILL TRUE (1 of 4 parts gone) | Two jobs on 10:05: `scheduler.js:6001` and `server/index.js:2055`. Draft-invoice auto-send on 10:15, `scheduler.js:8039`. Failed-card retry on 10:25, `scheduler.js:9992`. The test reads `scheduler.js` only: `server/tests/scheduler-cron-minute-lists.test.js`. Gone: the "every 10 min (offset 1)" job was retired (`server/models/migrations/20261224160000_retire_voicemail_text_and_bell_agent.js`). The dozen "unused minute" comments were not re-checked one by one. |
| B11 | P3 | The monthly close-packet bell used an alert area the alert contract rejects. | FIXED | `server/services/accounting/nightly-sync-and-packet.js:149, 243` now use `area: 'Billing'`; #9295 (e1985127e, 2026-12-04); the test asserts it, `server/tests/accounting-nightly-sync-and-packet.test.js:221, 249`. |
| B12 | P4 | Health-ledger noise: skipped-tick recorders count one missed run as failures, and two lock names are each shared by two different jobs. | STILL TRUE | 22 skip recorders still call `recordJobStart(`, `scheduler.js:3304-4045`; shared names `mrr-monthly-snapshot` (`:2531`, `:2613`) and `estimate-follow-up` (`:8244`, `:8280`). |
| BO1 | P4 | Comment headers sit on the wrong job or name a retired one. | STILL TRUE | `scheduler.js:1983-1997`, `:4602-4606`, `:5881-5888`, `:7795`, `:9504` (says 6:00, runs 6:05), `:5730`, `:5898`; `:4360` says "never sends" while `:4364` passes `autoSend: true`. |
| BO2 | P4 | Three lock-free sweeps log failures as warnings and write no job-health row. | STILL TRUE | `scheduler.js:6383-6394`, `:6407-6428`, `:6437-6450`. |
| BO3 | P4 | The lead-callback 15-minute reminder is marked sent before the text goes, and the send result is thrown away. | STILL TRUE | `server/services/lead-callback-scheduler.js:83` (claim), `:98-100` (send result not kept). The claim is now re-opened when the owner bell fails to land (`:93-97`), but not when the customer text is blocked. |
| BO4 | P4 | The Sunday link feeders sleep in 10-minute timers for up to an hour while holding a lock slot and a database connection. | STILL TRUE | `scheduler.js:4396-4420`. |
| BO5 | P4 | The boot block has no per-block isolation, so one throw skips every later job registration. | STILL TRUE | `server/index.js:1614-2088`; only the pricing sync has its own try/catch (`:1624-1629`). |
| BO6 | P4 | The registered-jobs list reads the whole server source in one blocking pass on the first job-health read. | STILL TRUE | `server/utils/registered-cron-jobs.js:42-66`; caller `server/services/intelligence-bar/job-health-tools.js:67`. |
| BO7 | P4 | A crash or out-of-memory exit is labelled "deploy interrupted" too. | STILL TRUE | `server/utils/cron-lock.js:725-758`. |

The issue's last Part B overflow line is a cross-reference to #5874 O4, O5 and O6, #7246 A4 and #7765 A3. It is not a finding and has no row.

### Part A: commit sweep

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P3, dark | Saved-card charges ignore a promo code the customer entered on the pay page, so the customer can be charged the full amount. | STILL TRUE | `server/services/stripe.js:2609-3776` (`chargeInvoiceWithSavedCard` has no promo reference at all); the fence is only called from pay-page paths: `stripe.js:5188, 5356, 5364, 5588, 5701, 5790, 5890, 6966` and `server/services/pay-combined.js:559`; the fence itself, `server/services/invoice-promo-code.js:252-262`. Matters only if `GATE_PAY_PROMO_CODE` is on (not readable here). |
| A2 | P3, dark | A second hold on the same visit never gets its day-14 bell, and may not get its day-7 check-in draft. | STILL TRUE | `server/services/visit-hold.js:40` (the bell key carries the visit id only), `:473-488`, `:555-561`. A draft the system retired now re-arms (`:605-627`); one that was sent or declined does not. Behind `GATE_VISIT_HOLD`. |
| A3 | P3, dark | With truck clock-in on, a delayed engine-off arrival is paid from an earlier GPS sample, up to 10 minutes early. | STILL TRUE | `server/routes/webhooks-bouncie.js:361-386` (passes the original `point` after `maybeReconcileDelayedEngineOff`, `:237-262`); `server/services/truck-clock-in.js:59-64, 79-82`. The value of `GATE_TRUCK_CLOCK_IN` was not readable here. |
| A4 | P3, dark | Inspector links never expire and cannot be revoked on purpose. | STILL TRUE | `server/services/service-report/commercial-partner-mode.js:640-680` (only `revoked_at IS NULL` is checked; the only revoke is the overflow when a sixth link is minted). Behind `GATE_COMMERCIAL_REPORT_MODE`. |
| A5 | P3 | The retired phone-only lead text drip is still a complete sender, and its gate name now switches a different feature. | STILL TRUE | `server/services/new-lead-phone-sms-drip.js:554, 567` (no caller outside tests); allow-list entries `server/services/messaging/send-customer-message.js:568, 647`; importers `server/routes/notification-prefs.js:210` and `server/services/field-finding-publication.js:17`. Nothing sends today. |
| A6 | P3, dark × dark | The Post-Rain Route Mover lists visits that are on hold. | STILL TRUE | `server/services/rain-out-batch.js:125-140` (`loadDayStops` has no `excludeHeld` and no `held_at`). |
| A7 | P3, live | A Stripe confirm runs inside a transaction that holds the payer statement and its invoice row locks. | STILL TRUE | `server/services/stripe.js:1064-1074` (`confirmStatementPaymentUnderLock`, no timeout, default retries). Payer statements only. |
| A8 | P3, live | A staff sign-out that does not reach the server leaves a working 30-day refresh cookie on the device. | STILL TRUE | `server/routes/admin-auth.js:1231` (`/logout` needs a valid bearer); `client/src/lib/adminAuth.js:383-397` (best-effort notify), `:443-457` (`handleAdminUnauthorized` never calls the server). |
| AO1 | known (#8576 A2) | A pay-page promo code still stacks on a staff discount. | STILL TRUE | `server/services/invoice-promo-code.js:61-66` (no stacking refusal); `server/services/estimate-promo-code.js:73` (refuses). Dark. |
| AO2 | P4, dark | Smart retry skips an invoice refused before Stripe every day with only an info log, and has no cutoff for old failed-card rows. | STILL TRUE | `server/services/invoice-card-smart-retry.js:649-654`, `:339-372`. |
| AO3 | P4 | `docs/sweep-notes.md` is stale in two places. | STILL TRUE | `docs/sweep-notes.md:128-129` says `main` has no ruleset; GitHub shows "Protect main (PR only, Codex-safe)" active since 2026-11-29, now with a required status check. `docs/sweep-notes.md:65` ("64 gates read `isProd ? strict : on`") no longer matches `server/config/feature-gates.js:3450`. |
| AO4 | P4 | `GATE_CUSTOMER_PROPERTIES` is read straight from the environment and has no reader in `feature-gates.js`. | STILL TRUE | `server/services/call-recording-processor.js:17154, 17678, 17778, 18180`; `server/services/estimate-property-linkage.js:27`; `server/services/sms-additional-properties.js:13`. |
| AO5 | unverified | #8934 kept the ON path for 21 "always-on" gates without per-gate production evidence. | CAN'T TELL | Needs the Railway variable history from before #8934 merged. |
| AO6 | unverified | WDO and termite inspections are taxed unless the customer is residential by property type. | CAN'T TELL | Logic unchanged, `server/services/tax-calculator.js:108-115, 229-231`. Needs the owner to say how realtor and title accounts are typed. |
| AO7 | unverified | The tax lookup picks a taxability row by a loose text match with no ordering. | STILL TRUE | `server/services/tax-calculator.js:220-227`. The real effect depends on the `service_taxability` rows, which were not read. |
| AO8 | unverified | The termite-bait exclusion is stamped on every new schedule-modal booking. | CAN'T TELL | `server/routes/admin-schedule.js:10820`; the comment at `:4372-4376` cites the owner (2026-11-28, new quotes and bookings). Whether a hand re-book of an existing bait customer was meant needs the owner. |
| AO9 | unverified | Turning the rain-out mover gate off after a 6 AM commit does not stop the queued 7:30 texts. | STILL TRUE | `server/services/rain-out-batch.js:1292-1340`; `server/services/messaging/deferred-replay-registry.js:1800-1810`. |
| AO10 | unverified, dark | Truck "office trip start" opens a paid shift for the mapped technician with no check on who is driving. | PARKED | A documented, owner-approved rule (owner 2026-10-25 and 2026-11-26): `docs/gate-index.md:896`. Code: `server/services/truck-clock-in.js:83-86`. |
| AO11 | unverified | `expireLegacyShadowDecisions()` runs ahead of two safety nets in one block, so a throw there skips both. | STILL TRUE | `scheduler.js:4948-4956`. |
| AO12 | unverified | The booking-funnel canary is unconditional, so a non-production environment that runs the scheduler could text the owner's phone. | STILL TRUE | `scheduler.js:1764-1777`; `server/services/booking-funnel-canary.js:84-98`. |
| AO13 | P4 | The refresh cookie is one static 30-day token with no rotation. | STILL TRUE (half fixed) | No rotation: `server/routes/admin-auth.js:1101-1139`. Fixed half: access tokens now carry the session id and logout revokes it (`admin-auth.js:1133-1134, 1183-1187`; `server/services/staff-token-revocation.js:68`; #9569). |
| AO14 | P4, owner awareness | A 3-room chemical bed-bug job now books at 90 minutes, under the 120-minute self-book cutoff. | STILL TRUE | `server/services/pricing-engine/service-duration.js:347-357` (the comment says the owner locked this formula on 2026-12-08), cutoff `:19`, used at `:948-950`. |
| AO15 | P4 | A branch in the customer profile route tests an outcome value the writer never returns. | STILL TRUE | `server/routes/customer-profile.js:225` (`'updated'`); `server/services/customer-email-write.js:115` (returns `'changed'`). |
| AO16 | unverified | Account deletion needs only the 15-minute bearer and leaves the customer's visits on the route. | STILL TRUE (half fixed) | Bearer only: `server/routes/auth.js:974`; no handling of `scheduled_services`. Fixed half: the office bell is now written inside the deletion transaction (`auth.js:830-860, 1036-1038`). |
| AO17 | unverified | The customer email-change code quota is per customer only. | STILL TRUE | `server/routes/customer-profile.js:109-111, 368`. |
| AO18 | known class | The smart-retry test runs on mocks and asserts on source text. | STILL TRUE | `server/tests/invoice-card-smart-retry.test.js:6-41, 517-520`. |

### Still true, most serious first

1. **B1 (P1)**: a job killed by restarts night after night never reaches the nightly failing-jobs digest. Partly covered by the new line in the 5:30 AM audit email.
2. **B3 (P2, live). Wrong customer message**: the referral thank-you email goes to members who turned email off.
3. **B2 (P2)**: on restart the server neither stops nor waits for running jobs, so a once-a-day job can be lost for that day.
4. **A1 (P3, dark). Wrong bill**: saved-card charges ignore a promo code the customer entered, so they pay full price.
5. **A8 (P3, live)**: a sign-out that fails to reach the server leaves a working 30-day login cookie on the device.
6. **A3 (P3, dark). Money (staff pay)**: paid start can be up to 10 minutes early.
7. **A7 (P3, live)**: a slow Stripe confirm holds payer-statement row locks.
8. **B8 (P3)**: unlocked paid jobs can double their spend; a missed Bouncie sync loses that day's mileage records.
9. **B7 (P3)**: period jobs with no catch-up; the GPS drift check reports success when it failed; a missed 6 PM tick drops that day's card charges from the digest.
10. **B6 and B5 (P3)**: a closeout bell can close as "closed and billed" when the visit only aged out (an unbilled visit could be missed); two alarms miss visits closed late.
11. **B9 (P3)**: a hidden switch controls a customer text and email. **AO9**: queued rain-out texts are not stopped by turning the gate off.
12. **B4, B10, A2, A4, A5, A6 (P3)**: dropped ticks not recorded; 10 AM minute clashes; held-visit and inspector-link gaps; a dead sender still in the tree.
13. **AO1 (dark). Money**: a promo code stacks on a staff discount. **AO7. Tax**: the taxability row choice is not deterministic.
14. **P4 and unverified one-liners**: B12, BO1 to BO7, AO2, AO3, AO4, AO11 to AO18.

---

## #5874: Weekly sweep 2026-10-03 — Cron & scheduled jobs

**Verdict: KEEP for one item above P3 (B2, parked). Everything else above P3 is fixed.**

Counts (27 findings, B7 counted once): FIXED 8, PARKED 18, STILL TRUE 1 (O10, info only), CAN'T TELL 0.

The issue has a "Triage done" comment (2026-10-31, against main 80108df11b) and a follow-up (2026-12-02, #9044). All 18 parked findings are still in today's code; two are partly fixed (B4, O6).

Two things to know before closing it:

- **B2** is parked in `docs/sweep-notes.md:119-125`, which still says "the code fix waits". The fix has since been built (#7725) behind `GATE_BILLING_MONTHLY_CATCHUP`. That switch ships off and the owner turns it on. Its live value could not be read here. If it is on, B2 is fixed and nothing above P3 is left.
- The repo's own rule (`docs/sweep-notes.md:10-17`) keeps a parked finding listed in the open issue so the weekly sweep does not file it again. Only B2 is in `docs/sweep-notes.md`. The other 17 parked findings are recorded only in this issue's triage comment, so they would need copying into `docs/sweep-notes.md` before the issue closes.

### Part B: cron and scheduled jobs

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P1 | The every-5-minute scheduled-text tick swallowed claim failures with no log and no record. | FIXED | `scheduler.js:6501-6509` now logs at error level and records a failed `scheduled-sms-claim` run (constant at `:150`); #6952. |
| B2 | P2 | A wholly missed 8:00 AM billing run skips that day's autopay members for the month, and 8:00 is a crowded minute. | PARKED | Parked in `docs/sweep-notes.md:119-125` (owner ruling 2026-09-01; an ops check on the 1st of each month). Still in the code: the run is `'0 8 * * *'`, `scheduler.js:9936-9950`, and it shares 8:00 with `scheduler.js:4624`, `:6257`, `:11246`, plus `:2954` on Mondays. Fix built since: catch-up runs at 10:29 and 14:29 (`scheduler.js:9960-9970`, `server/services/billing-monthly-catchup.js`, #7725) behind `GATE_BILLING_MONTHLY_CATCHUP`, which ships off (`docs/gates-and-env.md:619`, `docs/gate-index.md:90`). Live value not readable here. |
| B3 | P2 | The unassigned-overdue and tech-late detectors raised and cleared the same alert every 5 minutes on street-level-hold visits. | FIXED | `server/services/unassigned-overdue-detector.js:110-113` (held visits excluded) and `:157-162` (the hold is re-read right before alerting); #7244. |
| B4 | P3 | One failed email send pauses a payer statement's reminder chain for good, and a timed pause never lifted. | PARKED (half fixed) | Parked in the 2026-10-31 triage comment. Fixed half: timed pauses now resume by themselves, `server/services/payer-statement-followups.js:259-270` (#8812). Still in the code: a thrown send error returns `{ ok: false }` (`:179-180`), `fireStep` then pauses with no end date (`:208-216`), and `runPending` skips it (`:271-273`). |
| B5 | P3 | Tax-deadline reminders were stamped "reminded" even when nothing was sent. | FIXED | The text path is gone. A row is stamped only after a bell is written: `server/services/tax-deadline-reminders.js:148-156, 227-231`; cron `scheduler.js:8589-8605`; #7184, with its gate removed by #7729. |
| B6 | P3, dark | A restart between claim and close leaves a text-reply move stuck as "claimed" for good, with no sweep, alert or retry. | PARKED | Parked in the 2026-10-31 comment. Still in the code: `server/services/sms-scheduling-act.js:64-78, 423-443`; nothing else writes that status (`server/services/sms-scheduling-funnel.js:193` only counts it). Off unless `GATE_SMS_SCHEDULING_ACT_MOVE` is on. |
| B7a | P3 | The midnight and Monday time-tracking jobs ran without a lock. | FIXED | `server/services/time-tracking-crons.js:262-265, 296-299` now use `runExclusive`; #8717. The "SMS Virginia" wording is gone from the file. |
| B7b | P3 | The 5 AM event normalizer had no lock. | FIXED | #9044 added the lock; the job was then retired on 2026-12-15 (`scheduler.js:5156-5157`). |
| B7c | P3 | Two customer-send jobs inside `scheduler.js` shared 10:05. | FIXED | The property-alerts sweep moved to 10:06 (`scheduler.js:7872`); #9044. The 10:05 clash with `server/index.js:2055` is a separate finding, #9181 B10. |

### Part A: commit sweep

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P2 | The Tech Photos modal dropped the server's "reconcile" step for photos added after completion. | FIXED | `client/src/components/tech/TechServicePhotosModal.jsx:27, 321-330` now uploads through `useServicePhotoRecovery`; `client/src/lib/service-photo-recovery.js:113-126, 148-152` posts `/photos/reconcile` when the server asks; #5872. |
| A2 | P3 | A membership dues invoice stuck as a draft counts the month as billed, but nothing collects it or rings a bell. | PARKED | Parked in the 2026-10-31 comment (a billing change). Still in the code: `server/services/monthly-dues-evidence.js:65-66` (any status but void, refunded or cancelled covers the month); `server/services/billing-lane.js:1137-1144`; drafts never get follow-ups, `server/services/invoice-followups.js:73`. The code says so itself at `server/services/intelligence-bar/billing-mode-change.js:484`. No bell was found. |
| A3 | P3 | The pre-visit balance text holds row locks on all of a customer's invoices and payments while the text is being sent. | PARKED | Parked in the 2026-10-31 comment. Still in the code: `server/services/previsit-balance-reminder.js:429-461, 493-507`; the Twilio client has no timeout, `server/services/twilio.js:410`. The lane is off unless `PREVISIT_BALANCE_REMINDER=true` (`:70`). |
| A4 | P3 | Auto-assign and recommend-slots required two modules that never existed. | FIXED | No `tech-matcher` or `csr-booker` require is left anywhere in `server/`; `server/routes/admin-schedule.js:30501-30550` is the basic slot finder only. The tech-matcher branch was removed by #9044; the csr-booker require was already gone at that PR's parent commit (b5535386b). |
| A5 | P3 | The photo reconcile route rewrites a record's `service_data` without a row lock, so an edit made at the same moment can be lost. | PARKED | Parked in the 2026-10-31 comment. Still in the code: `server/routes/tech-track.js:1106-1113` (read with no lock), `:1171-1201` (`reconcilePhotoSummary` writes at `:1182` and `:1199`). |
| A6 | P3 | A database timeout inside one AI tool aborted the whole AI reply on the text lane. | FIXED (overtaken) | The text lane no longer calls the assistant (#6745, per the triage comment). Today's only callers are `server/routes/ai-assistant.js:175` and `server/services/portal-messages-night-ai.js:149`. The classifier itself is unchanged, `server/services/ai-assistant/tools.js:240-245, 310`. |
| A7 | P3, dark | A reply the 15-minute sweep recovers from a tracking line can still drive a live visit move that lead intake already handled. | PARKED | Parked in the 2026-10-31 comment. Still in the code: `server/services/sms-scheduling-decide.js:574` (the sweep takes `domain_lead` and `van_lead` rows), `:640-643` (lead intake keeps no per-text record), `:457-473` (a sweep decision still reaches `executeMove`). Off unless `GATE_SMS_SCHEDULING_ACT_MOVE` is on. |
| A8 | P3 | `VITE_GATE_*` switches are invisible to the gate catalogue. | PARKED | Parked in the 2026-10-31 comment. Still in the code: `scripts/lib/gate-scan.js:46`; the one live case at `client/src/components/admin/Customer360ProfileV2.jsx:7448` and `client/src/components/admin/CustomerPropertiesPanelV2.jsx:355`; zero lines in `docs/gate-index.md` and `docs/gates-and-env.md`. |
| A9 | P3 | An undocumented env switch can force customer report emails on, or off, for every technician. | PARKED | Parked in the 2026-10-31 comment. Still in the code: `server/services/complete-scheduled-service.js:261-267, 15741-15747`; `server/services/intelligence-bar/closeout-repair-tools.js:128-132`; a third reader has been added, `server/services/linked-day-messages.js:111`. Zero lines in `docs/`. Its live value was not readable here. |

### Overflow one-liners

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| O1 | P4 | A comment in the Stripe webhook still says a duplicate dues invoice is "voided if unpaid"; the code only raises an alert. | PARKED | Still in the code: `server/routes/stripe-webhook.js:5164-5166`; `server/services/invoice.js:2758-2817` (alert only). |
| O2 | P4 | The Plaid variables are undocumented, and the Plaid token key falls back to the data-hygiene vault key. | PARKED | Still in the code: `server/services/plaid-sync.js:42-44`; `server/config/feature-gates.js:3579-3584`. No `PLAID_*` variable has a line in `docs/gates-and-env.md`; `docs/gate-index.md:632` has no description. |
| O3 | P4 | Four more env knobs have no catalogue entry. | PARKED | Still true: `GATE_PEST_FORECAST_HISTORY` (`docs/gate-index.md:618`, no description, nothing in `docs/gates-and-env.md`); `TERMITE_CERTIFIED_OPERATOR_TECHNICIAN_IDS` (`server/routes/admin-contracts.js:821`, no docs line); `SELF_SERVE_MOVE_NOTICE_HOURS` (`server/services/scheduling/self-serve-notice.js:65`, no docs line); `SELF_SERVE_ARRIVAL_GRACE_MINUTES` (named only inside another gate's line, `docs/gate-index.md:100`). |
| O4 | P4 | The `billing-cron.js` header still documents a run on the 1st at 8 AM; the live run is daily. | PARKED | Still in the code: `server/services/billing-cron.js:38-47`; live wiring `scheduler.js:9936`. |
| O5 | P4 | A comment says lawn recovery is registered independently of the cron master gate; it is registered inside it. | PARKED | Still in the code: `server/services/lawn-visit-delivery.js:390-391` against `server/index.js:1957-1959`. |
| O6 | P4 | The Bouncie mileage jobs build dates from UTC instead of Eastern time. | PARKED (partly changed) | Still UTC: the daily sync, `server/services/bouncie-mileage-crons.js:48-51`, and the monthly summary, `:104-110`. Now Eastern: the auto-match and weekly re-match, `:18`. |
| O7 | P4 | The seasonal mosquito fallback uses the UTC month. | PARKED | Still in the code: `server/routes/feed.js:730-731`. |
| O8 | P4 | `abortAfter` drops the timeout when `AbortSignal.any` is missing. | PARKED | Still in the code: `server/services/llm/call.js:371-381`. It cannot happen on the pinned Node (`package.json:91`, `>=20.9`). |
| O9 | info | Twilio `/status` answers 500 when only the rate-review reconcile fails, so Twilio replays the whole callback. | PARKED | Still in the code: `server/routes/twilio-webhook.js:1657, 1717-1719, 2103`. No idempotency audit is recorded on the issue. |
| O10 | info | Catalogue note for sweep-notes: the photo-recovery hook was dark with no importers, and `pest-forecast/validation.js` is script-only. | STILL TRUE (half overtaken) | The hook is live now (`client/src/components/tech/TechServicePhotosModal.jsx:27`, `client/src/components/tech/VisitPhotoReview.jsx`). `server/services/pest-forecast/validation.js` is still used only by `server/scripts/evaluate-pest-forecast.js:11` and is not listed in `docs/sweep-notes.md`. |
| O11 | process | 40 commits that week were pushed straight to `main` with no PR. | FIXED (overtaken) | The GitHub ruleset "Protect main (PR only, Codex-safe)", active since 2026-11-29, requires a pull request and status checks on the default branch. The last 100 commits on `main` all carry a PR number. |

### Still true, most serious first

All of these are parked, and all are still in today's code.

1. **B2 (P2). Loses money**: if the 8 AM billing run is missed, that day's members are not charged that month, unless the catch-up switch is on.
2. **A2 (P3). Loses money**: a dues invoice stuck as a draft counts the month as billed, and nothing collects it or rings.
3. **B4 (P3). Money owed goes unchased**: one failed email send stops a payer statement's reminders for good.
4. **A7 and B6 (P3, dark). Wrong customer visit or message**: a recovered text reply can move a visit that lead intake already handled, and a restart can lose a customer's "YES" with no bell.
5. **A9 (P3). Customer email**: an undocumented switch can force report emails on for every technician.
6. **A3 (P3)**: the pre-visit balance text holds a customer's invoice and payment locks during the send (lane off by default).
7. **A5 (P3)**: the photo reconcile can lose a report edit made at the same moment.
8. **A8 (P3)**: `VITE_GATE_*` switches are missing from the gate catalogue.
9. **O1 to O9 (P4 and info)**: stale comments and headers, undocumented variables, UTC dates in two Bouncie jobs and the mosquito fallback, the Twilio `/status` replay.
10. **O10 (info)**: `pest-forecast/validation.js` is still not listed in `docs/sweep-notes.md`.
