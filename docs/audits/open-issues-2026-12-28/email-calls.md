# Issue triage — group `email-calls`

Checked against `main` at `cc56710f66` (2026-12-28). Read-only: nothing in the repo or on GitHub was changed.
Every status below was decided by re-reading the code on today's `main`, not from the issue text or the triage comments.

Not checked anywhere in this report (no production access in this task): live `GATE_*` values on Railway, live `email_templates` / `automation_steps` rows, and row counts in the production database. Where a finding depends on one of these it says so.

Status words: **FIXED** (code now does what was asked, or the faulty code is gone), **STILL TRUE** (defect still in the code), **PARKED** (owner, `docs/sweep-notes.md` or an issue comment accepted, declined or deferred it), **CAN'T TELL**.

---

## #7765 — Weekly sweep 2026-11-08 — Email templates & senders

Counts: 46 rows. FIXED 11 · STILL TRUE 31 · PARKED 4 · CAN'T TELL 0.
Still true by level: 1 leftover half of a P2, 13 P3, 17 P4.

Verdict: **KEEP, cut down.** One item above P3 is still true (the leftover half of B2). B4 (P2) is parked and waits on the owner. If the owner accepts the B2 leftover as long-term work (the issue's own fix direction calls it "longer term"), nothing above P3 is still true and the issue can close, with the P3 list moved to a short new issue.

IDs: `B*` and `A*` are the issue's own. `OB*` / `OA*` are the overflow one-liners in the order the issue lists them. `4616-*` are the five items the owner carried over from #4616 in the comment of 2026-12-02. `B2-ledger` and `B5-residual` are leftovers of B2 and B5.

### Part B — email deep-dive

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P2 | The email preheader went into the HTML unescaped, so a customer-typed name could inject markup into an email sent to a third party. | FIXED | `server/services/email-template-library.js:920` (`escapeHtml(previewText)`); test `server/tests/email-template-library.test.js:157-163`; PR #7775 |
| B2 | P2 | Document request, reminder and signed-copy emails did not check the local do-not-email list, so a blocked address was still emailed. | FIXED | `server/services/document-email-suppression.js` (new); `server/services/document-contract-delivery.js:415, 476, 485`; `server/services/contract-signed-email.js:117-126`; PR #7777 |
| B2-ledger | P2 (leftover half; the issue calls it "longer term") | The same document emails still write no send record and no idempotency key, so a bounce cannot be tied back to the document. | STILL TRUE | Still direct `sendgrid.sendOne`: `document-contract-delivery.js:683`, `contract-signed-email.js:136`; no `email_messages` write in either file. Softened: an untracked hard bounce still records a suppression and alerts staff (`server/routes/webhooks-sendgrid.js:422-426, 589-597`). Later sweeps #9181 and #9375 list this half as still open. |
| B3 | P2 | A first send whose worker died after the "started" mark was held forever, never settled and never alerted. | FIXED | `server/services/transactional-email-provider-retry.js:310` (`settleStuckFirstAttempts`), run from `runDueRetries` `:1161`, on the every-minute tick `server/services/scheduler.js:5423-5431`; PR #7776 |
| B4 | P2 | The newsletter proof "APPROVED" reply is accepted on the From address alone, with no sender verification. | PARKED (owner decision pending) | `docs/sweep-notes.md:103-109`. Code unchanged for APPROVED: `server/services/newsletter-proof.js:1141`. The Pest Insider HOLD path does verify the sender (`:397-409`, `:1134-1140`). |
| B5 | P2 | The public newsletter sign-up form undid an opt-out before the reader proved they own the address, the purge then deleted the opt-out record, and every re-submit re-sent a confirmation. | FIXED | `server/services/newsletter-subscribers.js:229-231` → `deferResignupToConfirm` `:342-360`; 10-minute cooldown `:29`, `:324-330`; purge puts opt-out rows back instead of deleting `:596-606`; callers `server/routes/public-newsletter.js:575`, `server/routes/public-quote.js:4527`; PR #7778 |
| B5-residual | P3 | A repeat SendGrid unsubscribe event does not cancel a live re-sign-up link. | PARKED | `docs/sweep-notes.md:110-116` |
| B6 | P2 | The SendGrid event webhook accepted at most 100 KB, so a large batch of events was rejected and lost. | FIXED | `server/routes/webhooks-sendgrid.js:164` (`limit: '1mb'`); PR #7775 (1 MB, not the 5 MB suggested) |
| B7 | P3 | For sends with no ledger row, a failed suppression write is only logged while the batch is still acknowledged, and spam reports are not recorded at all. | STILL TRUE | `server/routes/webhooks-sendgrid.js:589-595` (catch only logs); `:584-588` (comment: spam reports and unsubscribes skipped here on purpose) |
| B8 | P3 | A customer who re-subscribes on SendGrid's preference page stays unsubscribed locally, because `group_resubscribe` events are ignored. | STILL TRUE | `server/routes/webhooks-sendgrid.js:793-797` (comment "we don't use SG groups"), `:864`, `:1275` |
| B9 | P3 | Lead-nurture emails had no stop once the lead booked, converted or paid. | FIXED | Stops in `server/services/new-lead-drip-stops.js:305-320` (booked, paying customer, estimate, replied and more), wired at `server/services/automation-runner.js:323, 331-345`; `cold_lead` retired with no enroller (`server/models/migrations/20261215131500_retire_trimmed_automations_and_templates.js:23`); PR #8452 and follow-ups #8780, #9005, #9062. Caveat: the stops are keyed to the four shipped step IDs (`new-lead-drip-stops.js:40-41, 54-58`), so a step someone adds by hand to `new_lead` would not get them. Production step list not checked. |
| B10 | P3 | A due automation step that throws before writing a row is retried every tick forever with no failure mark or alert, and 50 of them stop every other automation email. | STILL TRUE | `server/services/automation-runner.js:1554-1561` (catch only logs), `:1545-1546` (oldest 50 per tick). Partial help: the from-address is checked when a sequence is saved (`server/routes/admin-automations.js:164, 190`). |
| B11 | P3 | The bed-bug heat prep email carried the retired company sign-off, a second office number and the owner's mobile. | FIXED | `server/models/migrations/20261125230002_prep_bed_bug_heat_signoff.js` (owner pick 2026-11-25); PR #8550 |
| B12 | P3 | Two live customer emails had no `GATE_*` kill switch (template status was the only off switch). | STILL TRUE (1 of 2) | The bond-renewal email no longer exists (owner 2026-12-24, `server/services/lifecycle-email-sweeps.js:6-8`). The referral invite still reads no lane gate: `server/services/referral-invite-email.js:68-69` is only a path switch; sent from `server/routes/review-gate.js:273-276` and `server/services/review-request.js:4129-4130`. No sweep-notes ruling that template status is the accepted kill. |
| B13 | P3 | The autopay "we will retry" email can quote the full invoice total instead of the amount actually owed after credit. | STILL TRUE | `server/services/payment-lifecycle-email.js:746` (`payment.amount \|\| invoice?.total`); the sibling notice is right at `:931-935` (`invoiceAmountDue`). Only when `payment.amount` is empty and credit was applied. |
| B14 | P3 (dark) | With newsletter auto-send on and proof approval off, the win-back email is queued, held forever, blocks later win-backs, and the alert clears itself. | STILL TRUE | `server/services/newsletter-sunset.js:519, 255-257, 339, 438-440`; `server/services/newsletter-sender.js:2087-2090` (warn only). Both gates documented as shipping dark (`docs/gates-and-env.md:357`); live values not checked. |

### Part B — overflow one-liners (all P4)

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| OB1 | P4 | Marketing emails sent through the template library set no `List-Unsubscribe` header in code and rely on SendGrid adding it. | STILL TRUE | `server/services/email-template-library.js:1900-1923` passes no `headers` to `sendOne`; only `sendBatch` sets them (`server/services/sendgrid-mail.js:405-407`) |
| OB2 | P4 | Three email templates were left active after their only senders were removed. | STILL TRUE (2 of 3) | `card.issued` and `estimate.deposit_abandoned` still have no sender and no archiving migration (not in `server/models/migrations/20261226080000_combine_duplicate_emails.js:85-87`). `project.invoice_before_report` has a sender again (`server/services/project-email.js:527-553`, `server/routes/admin-projects.js:5999`). Live row status not checked. |
| OB3 | P4 | Estimate link builders hard-code the portal address instead of using `publicPortalUrl()`. | STILL TRUE | e.g. `server/services/estimate-follow-up.js:744`, `server/services/estimate-service-details.js:1248`, `server/services/estimate-extension.js:837, 925`, `server/routes/admin-estimates.js:752, 1557, 1587, 1731, 4084, 6725`. The frozen phone in the seed equals today's constant, so that part is cosmetic. |
| OB4 | P4 | Retry-notice idempotency keys are built on two different calendars (UTC and Eastern). | STILL TRUE | `server/services/payment-lifecycle-email.js:57-59` vs `server/services/billing-retry-email-obligation.js:14-19`. No live double send was found. |
| OB5 | P4 | `GATE_NEWSLETTER_SUNSET` and `GATE_CALL_BOUNCE_REVERIFY` have no paragraph in `docs/gates-and-env.md`. | STILL TRUE | 0 hits for either in `docs/gates-and-env.md`; index lines `docs/gate-index.md:555` and `:116`; boot-time read `server/config/feature-gates.js:2562` |
| OB6 | P4 | Email template edits are not audited, the version save has no "someone else changed it" check, and variable checking is skipped when the allowed list is empty. | STILL TRUE | `server/routes/admin-email-templates.js:751-777`, `:815-834`; `server/services/email-template-library.js:260` |
| OB7 | P4 | Six small gaps: retry and bounce recovery ignore template status, webhook events are never purged, a preview route returns 500 on a bad ID, one reactivation updates every row for an email, a daily copy resend has no bound, and a UTC-midnight date is read as date-only. | STILL TRUE (all six) | `server/services/transactional-email-provider-retry.js:89-98`; `server/services/email-bounce-recovery.js:233-246`; no purge of `sendgrid_webhook_events` found; `server/routes/public-automation-preview.js:63-67`; `server/services/automation-runner.js:834-840`; `server/services/lifecycle-email-sweeps.js:342`; `server/utils/date-only.js:104-112` |
| OB8 | P4 (dark) | The "no mail server" staff alert says the address "is now suppressed" when it is not. | STILL TRUE | `server/services/email-bounce-recovery.js:1699`; reached for dead-domain events from `server/routes/webhooks-sendgrid.js:423-425` |
| OB9 | P4 | Staff-sent and staff-scheduled Gmail messages run no suppression check. | STILL TRUE (documented as deliberate) | `server/services/email/send-message.js:8`; no suppression code in `server/services/email/scheduled-email-sender.js` |

### Part A — commit sweep

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P3 | Four staggered cron jobs were misread by node-cron and ran on the crowded five-minute marks. | FIXED | Explicit minute lists at `server/services/scheduler.js:6037, 6383, 6407, 6438, 7800`; guard test `server/tests/scheduler-cron-minute-lists.test.js:55-74`; no stepped-range expression left in `server/`; PR #9044 |
| A2 | P3 | The dispatch day board sends the plan's monthly rate to a technician login. | PARKED (overtaken by an owner ruling) | Owner 2026-12-23: technicians see prices on their own visits (`docs/design/decisions/2026-12-23-technicians-change-visit-price.md:3`, `docs/technician-provisioning-runbook.md:288`); PR #10703. Code still sends `monthlyRate` (`server/routes/admin-dispatch.js:1820`); a technician request on this route is limited to that technician's own visits (`:1675-1680`). |
| A3 | P3 (dark) | The monthly catch-up can bill a stale day from before the switch was turned on, so a customer who paid by hand could be charged twice. | STILL TRUE | `server/services/billing-monthly-catchup.js:177-183` (boundary written only when no bookmark exists), `:188-190`, `:200-204`, `:97-103`. `GATE_BILLING_MONTHLY_CATCHUP` documented as shipping dark (`docs/gates-and-env.md:619`); live value not checked. Also listed as open in #9181 and #9375. |
| A4 | P3 (dark) | The reschedule-link daily cap and burst limit let the move through on a read error, with no log line. | STILL TRUE | `server/services/scheduling/customer-move-limits.js:257-266, 271-280` (`catch { return false; }`). `GATE_RESCHEDULE_CAP_ALL` documented dark (`docs/gates-and-env.md:809`); live value not checked. |
| A5 | P3 (dark) | The Send-to-Claude receipt refusal depended on a second, undocumented gate. | FIXED (code removed) | `server/services/admin-alert-send-to-claude.js` no longer exists; PR #10891 removed Send to Claude; `GATE_CLAUDE_INPUT_GUARD` has no reader left |

### Part A — overflow one-liners (all P4)

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| OA1 | P4 | The termite renewal reminder computed its target day in UTC. | FIXED (code removed) | `server/services/workflows/renewal-reminder.js` was rewritten; `checkAndSend` (`:104-157`) texts and emails no customer and has no UTC date math |
| OA2 | P4 (dark) | Two regexes for the same invoice note disagree on leading whitespace. | STILL TRUE | `server/services/invoice-notes.js:18` vs `:26` |
| OA3 | P4 | Five copies of the date-to-`YYYY-MM-DD` rule exist instead of `dateOnlyString`. | STILL TRUE | `server/utils/invoice-due-base-day.js:11`; `server/services/annual-prepay-series-slot.js:29`; `server/services/public-pest-pressure-index.js:103`; `server/services/intelligence-bar/series-move.js:35`; `server/services/intelligence-bar/proposal-pins.js:34, 61` |
| OA4 | P4 | Eight gates had an index line but no paragraph in `docs/gates-and-env.md`. | STILL TRUE (4 of 8) | Still missing: `GATE_NEWSLETTER_SUNSET`, `GATE_CALL_BOUNCE_REVERIFY`, `GATE_CONTACT_LOGIN_HOLDER_ONLY`, `GATE_VOICEMAIL_TEXT_CALLER_ONLY` (0 hits each). `GATE_PORTAL_CHAT_CUSTOMER_CAP` is now documented; the other three gates were removed from the code. |
| OA5 | P4 | Docs still name gates that were removed. | STILL TRUE (partly) | `docs/intelligence-bar-capabilities.json` still names GATE_BID_KIT, GATE_BID_CHECKLIST, GATE_EMAIL_SEND_LATER, GATE_TAX_* and GATE_TRUCK_KIT; `docs/tool-inventory-tracker-scope.md:7` now says GATE_TRUCK_KIT is removed |
| OA6 | P4 | One raw `notifyAdmin('lead', …)` call was edited without being converted to the alert helper. | STILL TRUE | `server/services/estimator-engine/index.js:836`; baseline still 1 at `server/tests/fixtures/admin-alert-raw-callsites.json:55` |
| OA7 | P4 (dark) | The estimate follow-up reply-pause lets the email go on a read error. | STILL TRUE (deliberate per the code comment) | `server/services/estimate-follow-up.js:328-347` (`return false; // fail open`) |
| OA8 | P4 | A dispatch gate decided whether a paragraph appeared in the Monday watering email. | FIXED | Gate removed 2026-11-23 (`server/services/auto-dispatch/mowing-days.js:5`); `server/services/irrigation-weekly-email.js:219-240` reads no gate |
| OA9 | P4 | `GATE_CURRENT_CUSTOMER_QUOTE_TEXT` is read at boot while its docs say rollback is "unset". | STILL TRUE (cosmetic) | `server/config/feature-gates.js:1935` |
| OA10 | P4 | `login_attested_phone_keys` is saved even with its gate off. | STILL TRUE (deliberate, documented) | `server/services/contact-access-grants.js:295`; `server/services/customer-contact.js:634`; `server/config/feature-gates.js:310` |
| Design note | none | Recording that the other-spelling email is committed on a "delivered" event (dark gate). | PARKED | The issue itself says owner-ruled 2026-11-05, "recorded not flagged". Code not re-read. |

### Carried over from #4616 (owner comment, 2026-12-02)

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 4616-B4 | P3 | `GATE_SERVICE_DETAILS_PDF` is on unless set to `false`, the reverse of the house rule, on a route that emails and texts a customer. | STILL TRUE (needs the owner's call) | `server/routes/estimate-public.js:29133, 32133`; `server/routes/admin-estimates.js:803, 817, 3939` |
| 4616-B5 | P3 | `sendgrid.sendTemplated` has no callers and skips the annual-offer guard. | STILL TRUE (delete needs the owner's go) | `server/services/sendgrid-mail.js:480-516`, export `:558`; only reference is a test mock, `server/tests/booking-preferred-time.test.js:138` |
| 4616-A1 | P3 | When an invoice is briefly locked, the pay page gets a generic server error instead of "try again in a moment". | STILL TRUE | `server/services/estimate-deposits.js:1849-1854` sets `status` 409 but not `isOperational`; `server/routes/pay-v2.js:1035-1040` catches only `DEPOSIT_RECONCILIATION_REQUIRED`; `server/middleware/errors.js:122-145` returns 500 for anything not operational |
| 4616-A2 | P3 | A deposit left unapplied before 2026-09-19 blocks the pay page for good while the page tells the customer to refresh in a moment, and nothing ever retries it. | STILL TRUE (code); how many such deposits exist needs a production count, not checked | `reconcileReceivedDepositToInvoice` is called only from the Stripe webhook path (`server/services/estimate-deposits.js:318, 1460, 1501`); no sweep, script, migration or admin action calls it; block at `:1818-1832`; customer copy `client/src/pages/PayPageV2.jsx:2655-2661` |
| 4616-A3 | P3 | A test's fake database ignores every `where` filter, so it cannot catch a wrongly scoped query. | STILL TRUE | `server/tests/call-reschedule-property-guard.test.js:36` (`where: () => query, whereIn: () => query`) |

Pointers the issue makes to other sweep issues (#6273 B1, #5874 A1/B4, #3960 A1/A2) are not findings of #7765 and were not re-checked here.

### Still true, most serious first

1. **B2-ledger** (P2 leftover): document emails leave no send record, so a bounce cannot be tied back to the document. The do-not-email half is fixed.
2. **B13** (P3) — *wrong message to a customer*: the autopay retry email can state the full invoice total instead of the amount owed after credit.
3. **A3** (P3, dark) — *could charge a customer twice*: turning on the monthly catch-up after a missed run can bill a stale day again.
4. **4616-A2** (P3) — *blocks a payment and shows a misleading message*: an old stranded deposit blocks the pay page with "refresh in a moment" and nothing retries it. Needs a production count.
5. **B10** (P3): one broken automation step is retried forever with no alert; 50 of them stop all automation emails.
6. **B12** (P3): the referral invite email has no kill switch other than its template row.
7. **4616-A1** (P3): pay page shows a server error instead of "try again in a moment" during a brief lock (fails safe, no charge).
8. **B7**, **B8** (P3): suppression bookkeeping gaps on the SendGrid webhook (a failed write is only logged; re-subscribes on SendGrid's page are ignored).
9. **B14**, **A4** (P3, dark): newsletter win-back can be held forever; reschedule caps let a move through on a read error.
10. **4616-B4**, **4616-B5**, **4616-A3** (P3): a default-on gate, a dead guard-skipping sender, a test fake that ignores filters.
11. P4 list: OB1–OB9, OA2–OA7, OA9, OA10.

Waiting on the owner, not counted as still true: **B4** (P2) — the newsletter "APPROVED" reply is trusted on the From address alone.

---

## #3144 — Call booking: 5 P2 residuals from #3119 (review round 25)

Counts: 6 rows. FIXED 1 · STILL TRUE 4 · PARKED 1 · CAN'T TELL 0.

Verdict: **KEEP — 4 remain**, all P2. None of the four can lose money or send a customer a wrong message; they affect office prompts and the accuracy of offline audit scripts.

Only PR #9042 references this issue (search and issue timeline both checked).

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 1 | P2 | A malformed main email hid a valid service-contact email, so the office got a false "collect the email" card. | FIXED | `server/services/call-recording-processor.js:9555-9564` (`pickBookingEmail`, first valid address wins), used at `:9592`, advisory at `:9629`; test `server/tests/call-recording-processor-guards.test.js:1076`; PR #9042 (merged 2026-12-02) |
| 2 | P2 | A confirmed call with no email and no linked customer (several customers share the phone) files no "collect the email" card. | STILL TRUE | Card still guarded on `customerId`: `server/services/call-recording-processor.js:25538`; customer creation still suppressed on a shared phone: `:16496-16511`. The only other filing site (`:21394`) needs a customer too. |
| 3 | P2 | Saving a first email for a customer and closing the "collect the email" card are two separate steps, so a failure in between leaves the card open. | STILL TRUE | Post-commit `try/catch` with a warning only: `server/services/call-recording-processor.js:9754-9764` (phone-match backfill) and `:9848-9860` (appointment backfill). The nightly sweep has no rule that resolves this card on evidence (`server/services/triage-auto-resolve.js`, rule list `:1198-1325`). Softened since filing: an untouched card of this kind is dismissed after 7 quiet days when `GATE_TRIAGE_AUTO_RESOLVE` is on (`triage-auto-resolve.js:145, 267, 1322-1325`); live gate value not checked. |
| 4 | P2 | If the clean-up of a stale address-recovery marker fails it is only logged, so the audits can count an unverified address as verified. | STILL TRUE | `server/services/call-recording-processor.js:15152-15163` (`.catch(... logger.warn ...)`, no alert). The marker is still stamped with model and prompt version only (`:15132-15135`). The per-pass counter the issue said needed a migration now exists (`call_log.processing_generation`, `server/models/migrations/20260810000001_call_log_processing_generation.js`, PR #3304) but neither the stamp nor the three audits use it. |
| 5 | P2 | The audit scripts do not re-run address recovery on a fresh extraction, so they report "address not validated" where production would auto-route. | STILL TRUE | No `recoverStreetAddress` call in either script; the address-key check drops the stored verdict when the fresh street differs: `server/scripts/verify-v2-shadow-path.js:135-144`; `server/scripts/replay-call-extraction-variance.js:1037-1051, 1500-1510` |
| Owner decision | none | Whether the call path should resend a newsletter confirmation link after it corrects an email (declined under the no-unasked-customer-comms rule). | PARKED (owner decision; the issue says "not a residual") | Unchanged: the call path does not read `pendingConfirmation` (`server/services/call-recording-processor.js:9745-9750, 9838-9843`); only operator-present callers resend (`server/services/contact-correction.js:1271-1272`, `server/services/intelligence-bar/tools.js:1973, 2536`) |

### Still true, most serious first

1. **Item 2**: staff finishing a booking by hand on a shared-phone call are not prompted to collect the missing email.
2. **Item 4**: a failed marker clean-up is silent, so the audits that decide whether to trust automatic call routing can over-count verified addresses. The counter needed for the real fix already exists.
3. **Item 5**: the two audit scripts under-count auto-routing because they do not redo address recovery.
4. **Item 3**: a "collect the email" card can stay open after the email was saved (may now age out after 7 days if that sweep is on).
