# Issue triage — group `billing`

Repo `wavespestcontrolfl/waves-customer-portal`, checked against `main` at `cc56710f66` (2026-12-28).
Paths are relative to the repo root. Line numbers are today's.
Read-only work: nothing in the repo or on GitHub was changed. No production system was read
(no database, Railway, Stripe or Twilio), so every "is this gate on in production" question is unanswered here.

Statuses: FIXED, STILL TRUE, PARKED, CAN'T TELL.

| Issue | Findings | Fixed | Still true | Parked | Can't tell | Verdict |
|---|---|---|---|---|---|---|
| #9375 | 37 | 5 | 29 | 0 | 3 | KEEP (3 above P3 remain: B3, A1, A2) |
| #6273 | 13 | 3 | 2 | 8 | 0 | CLOSE (after moving the parked lines into `docs/sweep-notes.md`) |
| #3149 | 1 | 0 | 0 | 0 | 1 | CLOSE once `GATE_SMS_REAL_ANSWERS` is confirmed on in Railway |
| #3131 | 8 | 1 | 7 | 0 | 0 | KEEP (7 remain; none rated above P3) |

---

## #9375 — Weekly sweep 2026-12-10 — Billing & money paths

Open, 0 comments, so it has no "Triage done" comment yet. Nothing from it is listed in `docs/sweep-notes.md`.

### Part B — deep-dive findings

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P2 | A scheduled invoice send that dies partway, or fails five times, is parked and nobody is told. | FIXED | PR #11249 (merged 2026-12-25). New bell `invoice-unsent:` covers both cases: `server/services/attention-bell-kinds.js:189-211` (`loadUnsentInvoices`), registered `:318`; runs in the 5-minute tick `server/services/scheduler.js:8272, :8297`. Bells ship on unless `ATTENTION_BELLS=off` (`server/config/feature-gates.js:10777-10780`). The park code itself is unchanged, as intended. |
| B2 | P2 | The 10:07 retry sweep treats any thrown error as a card decline, so a database error burns a retry, emails "payment failed" and can pause service. | FIXED | PR #11249. A non-payment error now leaves the row armed with no try spent and no notice: `server/services/billing-cron.js:1488-1492`, `server/services/autopay-retry-guards.js:321-333` (`leavesRetryArmed`). The per-row read is in its own try: `server/services/billing-cron.js:61-69`, `:1129-1136`. |
| B3 | P2 | When a bank authorization is revoked, the handler turns Auto Pay off for the whole customer (even one paying by card), writes no log or alert, and tells Stripe "done" even when its own write failed. | STILL TRUE | `server/routes/stripe-webhook.js:9733-9752` (`.catch(() => {})`, no check that the bank is the method in charge, no `autopay_log`, no alert); dispatched at `:1056-1057`. Can end as a missed month. |
| B4 | P3 | A late or repeated "payment failed" event on a single-invoice payment can mark a newer in-flight bank payment as failed and reopen the invoice. | STILL TRUE | `server/routes/stripe-webhook.js:3178-3200` (the live-intent check runs only for combined payments), `:3206-3209` (single path guards only paid/refunded/disputed), `:3264-3280`. Can send a wrong "payment failed" message. |
| B5 | P3 | Two webhook safety nets swallow a failure and still mark the event done: the dispute-opened office alert and the reset after a successful bank payment. | STILL TRUE (both) | Dispute alert: `server/routes/stripe-webhook.js:8634-8648` (same shape `:8163-8169`, `:8222-8228`). Bank reset: `:2636-2642`. |
| B6 | P3 | Retry tries 2 and 3 run a day later than the date the customer is emailed. | STILL TRUE | Next retry stamped from "now" after the Stripe call: `server/services/billing-cron.js:1857-1869` (also `:1077`, `:1117`); due test `next_retry_at <= now`: `server/services/retry-collectibility.js:406-413`; cron `'7 10 * * *'` at `server/services/scheduler.js:9974`. Wrong date in a customer email. |
| B7 | P3 | A customer who moves their billing day to a day already past this month is not charged this month. | STILL TRUE | `server/routes/customer-autopay.js:447-453` writes the new day with no check of the current month; `server/services/billing-monthly-catchup.js` has no handling for it. A lost month. |
| B8 | P3 | A dunning text can go out for an invoice that turned `processing` after the batch was picked. | FIXED | PR #9632 (merged 2026-12-19). `processing` is now a send blocker: `server/services/autopay-invoice-hold.js:208-212`, checked at claim (`:283-313`, called from `server/services/invoice-followups.js:1820`) and again at dispatch (`server/services/invoice-followups.js:455`). |
| B9 | P3 | The partial deposit-refund key is payment + amount, so a second same-amount refund inside Stripe's key window moves no money but is recorded as refunded. | STILL TRUE | Key: `server/services/stripe.js:1875`. Caller ignores the returned refund and stamps the total: `server/services/estimate-deposits.js:1127-1129`, `:1167`. A customer can be shorted a refund (narrow case). |
| B10 | P3 | An open NET-terms company statement is closed only by a manual click and nothing flags one left open after month end. | FIXED | PR #11605 (merged 2026-12-28). Daily job: `server/services/payer-statement-autoclose.js:96-115`; rings a bell for each ended, unsent statement even with `GATE_PAYER_STATEMENT_AUTO_CLOSE` off (`:64-73`, `:22-45`); wired at `server/services/scheduler.js:1136-1143`. |
| B11 | P3 (dark) | Draft auto-send does not know about the skipped-treatment-add-on invoice hold. | STILL TRUE (dark, `GATE_DRAFT_INVOICE_AUTO_SEND`) | `server/services/draft-invoice-auto-send.js:141-157`, `:412-454`: only the chemical add-on case is excluded. |
| B12 | P3 (dark) | One free wasp redemption that straddles New Year uses a slot in both years. | STILL TRUE (dark, `GATE_MEMBER_FREE_TIER1_WASP`) | `server/services/member-free-wasp-usage.js:58-99`. Errs against the customer, never an over-grant. |

### Part B — overflow one-liners

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| BO1 | P3 | Company-statement reminders advance with no status check, so an admin pause or stop made during the send is overwritten. | STILL TRUE | `server/services/payer-statement-followups.js:221-228` (`where({ id })` only, rewrites `status`). The invoice version of this was fixed (#6273 B2). |
| BO2 | P3 (dark) | The monthly catch-up judges the pause guard on the catch-up day, so a customer paused through their billing day and since unpaused is charged for a month the on-time run would have skipped. | STILL TRUE (dark, `GATE_BILLING_MONTHLY_CATCHUP`) | `server/services/billing-cron.js:631`, `:322`; `server/services/monthly-dues-eligibility.js:50-56`. |
| BO3 | P4 | Payment reconcile books the reconcile day as the payment date, accepts a one-dollar mismatch as paid in full, and sets the payment method only when an amount is given. | STILL TRUE | `server/routes/admin-payments-reconcile.js:289`; `:169` and `:428`; `:426-437`. |
| BO4 | P4 | A charge whose "succeeded" event beats the local insert leaves an unresolved orphan that later blocks retries. | STILL TRUE (code unchanged; very unlikely) | `server/routes/stripe-webhook.js:2146-2155`; `server/services/retry-collectibility.js:251-265`. |
| BO5 | P4 | The dunning log line counts every non-verification outcome as "sent". | STILL TRUE | `server/services/invoice-followups.js:1299`, `:1306-1309`. |
| BO6 | P4 | Log and error text still say "chemical add-on" when the cause is a skipped treatment add-on. | STILL TRUE | `server/services/complete-scheduled-service.js:12254-12260`, `:12277`, `:12298-12305`; the same hold also covers treatment add-ons (`server/services/closeout-handoff.js:575-595`). |
| BO7 | P4 | The card-expiry email has no kill switch. | STILL TRUE | `server/services/autopay-notifications.js:428-437`; `server/services/payment-lifecycle-email.js:641-669` (only preference and hold checks). |
| BO8 | Unverified | No-show fee keys are fixed per request, so a retry with a replaced card inside 24 hours may hit Stripe's key mismatch. | CAN'T TELL | Keys unchanged: `server/services/appointment-card-request.js:3163`, `server/services/estimate-card-holds.js:1345`. The claim reopens after a decline (`appointment-card-request.js:3219-3220`, `estimate-card-holds.js:1361-1362`), but whether a card can be swapped on the same request between tries was not proven. Missing: a trace of that path or Stripe logs. |

### Part A — commit sweep findings

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P2 | A text, call or email from an unknown sender that names one customer's address is linked and switched on as that customer's access code or visitor-pass link with no office step. | STILL TRUE | `server/services/access-code-capture.js:817-841` (match on address text only), `:1017-1041` (builds the auto-link), `:1172-1190` (`link` then `accept` with no staff user), `:1263-1265`; pass links need only https, no host list (`:2295-2325`). The comment at `:990-995` still says the office decides. PR #11213 (2026-12-25) changed one line of this file (the screen and bell wording), not the behaviour. The issue itself calls this an owner decision. |
| A2 | P2 | A number routed to "silent voicemail" is let through at call time only for customers, so a caller who later becomes a lead stays muted for up to 90 days; the automatic robocall flagger has no kill switch. | STILL TRUE | Call-time check reads customers only: `server/middleware/spam-block.js:134-148`, `server/utils/known-caller-phone.js:107-117, :143-145`. Lead check exists only when the route is written: `server/middleware/spam-block.js:246-255`. Auto-writer has no gate: `server/services/call-recording-processor.js:11803-11810`. Nothing clears the row when a lead is created (only delete is manual, `server/routes/admin-communications.js:4827`). A lead can be lost. |
| A3 | P3 | The "hold the review ask while a payment has failed" rule turns into a send after 72 hours, and a failed read also sends. | STILL TRUE | `server/services/review-request.js:1400-1408` (no hold after 72 h); `server/services/review-ask-drafter.js:1758-1792` (errors return "no failure found"). Sends need `GATE_REVIEW_SEQUENCES`. |
| A4 | P3 | `GATE_UNIFIED_CARD_ADD_TRIGGER` is a mode gate listed as a plain on/off switch, so Settings could only write a value its reader treats as off. | FIXED | PR #9502 (merged 2026-12-15). Both gates named in the fix are now in the mode list: `server/config/feature-gates.js:7195-7196`; values checked at `:7286-7295`; Settings no longer offers an on/off flip for mode gates (`server/services/gate-list.js:161`) and reads `live` as on (`:226-230`). Leftover, cosmetic only: the header line `server/config/feature-gates.js:65` still starts `=true`. |
| A5 | P3 | The `docs/sweep-notes.md` by-design line still lists `GATE_NAMED_COMPETITOR_AUTOPUBLISH` among switches that read unset as on. | STILL TRUE | `docs/sweep-notes.md:70-75` vs the strict reader at `server/config/feature-gates.js:2736-2744` ("fail-closed by default, owner 2026-12-04"). |

### Part A — overflow one-liners

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| AO1 | P3 (unverified) | The schedule-block reminder labels a block id as a visit and uses a "done when" value nothing else knows, so its bell never closes itself. | STILL TRUE (code facts; the possible double push was not traced) | `server/services/schedule-block-reminders.js:306-319`; `schedule_block_started` appears nowhere else. |
| AO2 | P4 | `alreadyBlocked` is always false for non-hard block types. | STILL TRUE | `server/middleware/spam-block.js:290-293` (`insert().onConflict().ignore()` with no `returning`). |
| AO3 | P4 | The after-hours lead reply swaps a literal phrase from an editable template, so any edit to the template silently turns the after-hours wording off. | STILL TRUE | `server/services/lead-auto-reply.js:277-282`. |
| AO4 | P4 | `GATE_SMS_RICH_LEAD_DRAFTS` is read raw in one place and trimmed/lower-cased elsewhere. | STILL TRUE | Raw `=== 'true'`: `server/routes/twilio-webhook.js:2280`; trimmed: `server/config/feature-gates.js:9907`, `server/services/sms-rich-lead-drafter.js:34`. Fails dark. |
| AO5 | P4 | The multi-hour estimate text and email have no `GATE_*` (listed for the owner to judge). | STILL TRUE (owner judgment) | `server/services/estimate-multihour-sms.js` has no gate read. |
| AO6 | P4 | Comments and docs still cite gates that were removed. | STILL TRUE | `server/services/sms-shadow-drafter.js:109, :368, :1845, :6531`; `server/services/sms-sealed-eval.js:138`; `.claude/skills/waves-ib/SKILL.md:32, :40`; `server/services/intelligence-bar/action-registry.js:413`, `tasks.js:150`; `docs/intelligence-bar-capabilities.json:40122`. None of the three gates exists in `feature-gates.js` or `docs/gate-index.md`. |
| AO7 | P4 (dark) | Voice V2 rejects an in-flight call if its gate is turned off between the webhook and the socket upgrade, with no fall back to the old bridge. | STILL TRUE (dark) | `server/services/voice-agent/relay-server.js:228-232`, `:299-301`. |
| AO8 | P4 | Two voice files pack statements onto very long lines, which passes the function-length fence. | STILL TRUE | `realtime-v2-callbacks.js` has 18 lines of 250+ characters (longest 489); `realtime-v2-tools.js` has 7 (longest 351). |
| AO9 | Unverified (dark) | A recurring booking carrying a termite or rodent setup fee may split the fee into its own visit. | CAN'T TELL | Pattern unchanged at `server/services/multi-service-booking-split.js:14`; the effect depends on catalog rows in the database. Dark behind `GATE_MULTI_SERVICE_SEPARATE_VISITS`. Missing: the catalog data. |
| AO10 | Unverified (dark) | In the card-add sweep a live attempt that ends "skipped" leaves no stamp, so it can be retried every 10 minutes and count toward the batch cap. | STILL TRUE (as coded; effect not proven; dark) | `server/services/unified-card-add-sweep.js:213-241`, `:278-291`, `:321`; the pick query keeps the row eligible (`:110-163`). |
| AO11 | Unverified | The 5:20 AM draft-expiry job casts a stored text value to a timestamp, so one malformed value would abort the night's run. | STILL TRUE (as coded; needs a bad value to bite) | `server/services/messaging/draft-expiry.js:91-92`; cron at `server/services/scheduler.js:2797-2807`. |
| AO12 | Needs prod | Are all hub tracking numbers in the A2P messaging campaign (#9203)? | CAN'T TELL | Not answerable from the repo. Missing: the Twilio campaign's number list. |

### Still true, most serious first (#9375)

1. **B3 (P2) — can lose money.** Revoked bank authorization switches Auto Pay off for the whole customer with no log, no alert and no retry of a failed write. Next billing day nothing is charged.
2. **A1 (P2) — trust boundary, owner decision.** Unknown sender naming one address replaces that customer's live gate code or puts an arbitrary link on technician screens, with no office step.
3. **A2 (P2) — can lose a lead.** A number auto-flagged as a robocall stays on silent voicemail after the person becomes a lead; the auto-flagger has no off switch.
4. **B7 (P3) — can lose money.** Billing day moved to a past date: no charge that month, no retry, no alert.
5. **B9 (P3) — can short a customer's refund.** Second same-amount partial deposit refund inside Stripe's key window is recorded but not paid.
6. **B4 (P3) — wrong message to a customer.** A late failure event can reopen an invoice and send "payment failed" after the customer paid by bank.
7. **B6 (P3) — wrong date in a customer email.** Retry emails name a day one day before the real attempt.
8. **A3 (P3) — wrong message to a customer.** Review ask goes out after 72 hours while a failed payment is still unpaid, and on any read error.
9. **B5 (P3).** A failed dispute alert or bank-reset write is swallowed and never retried.
10. **BO1 (P3).** Statement reminders can undo an admin pause or stop.
11. Dark until a gate is flipped: B11, B12, BO2, AO7, AO10. Check each before its gate goes on.
12. P4 and housekeeping: A5, BO3–BO7, AO1–AO6, AO8, AO11.

---

## #6273 — Weekly sweep 2026-10-11 — Billing & money paths

Open, one comment: "Triage done (2026-10-31)". "Parked" below means that comment or `docs/sweep-notes.md` says so.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P2 | A monthly Auto Pay charge refused before Stripe (for example no usable card) leaves no payment row, so that month is skipped with no retry, notice or alert. | PARKED (still on main) | Parked in `docs/sweep-notes.md:117-123` and the triage comment (3 monthly customers left; an outside check on the 1st of each month asks the owner). Code: `server/services/billing-cron.js:972-991`. A code fix now exists but only behind `GATE_BILLING_MONTHLY_CATCHUP`, which ships off: with it on, such a customer is re-run for two days and then raises "charge N Auto Pay customers by hand" (`server/services/billing-monthly-catchup.js:131-144`, `:185-190`). Its production value was not checked. |
| B2 | P3 | The dunning step-advance could overwrite an admin stop or pause made during a send. | FIXED | PR #6430 (merged 2026-10-22). The advance now requires `status: 'active'` and keeps the status on a miss: `server/services/invoice-followups.js:2161-2174`. |
| B3 | P3 | The non-monthly retry branch charges without the billing lock (dormant: nothing arms such a row). | PARKED (code unchanged) | Triage comment. `server/services/billing-cron.js:1456-1464`. |
| B4 | P3 | The fallback payment insert books the day the handler ran, not the Stripe settlement day. | PARKED (code unchanged) | Triage comment. `server/routes/stripe-webhook.js:2316`. |
| B5 | P3 | Three two-step money tools in the Intelligence Bar carry no side-effects flag. | PARKED (and now stated as by design) | Triage comment. Tools still unflagged: `server/services/intelligence-bar/billing-write-tools.js:36, :52`; `reprice-visits-tools.js:81`. `server/contract-tests/registry.js:21-22` says "Two-step writes stay smokable on purpose". |
| B6 | P3 | Accepting an estimate can replace a newer staff-verified lawn size with the older estimate figure. | PARKED (owner call; code unchanged) | Triage comment. `server/services/lawn-size-sync.js:282-316`, `:341-387` (no recency check). |
| A1 | P2 | After the CI restructure, nothing in the repo proved that a red test run blocks a merge. | FIXED | GitHub ruleset "Protect main (PR only, Codex-safe)" (id 28326206, active, no bypass list, updated 2026-12-24) now requires the status check `ready to merge` on `main`. That check reads the whole `tests` workflow run for the final commit: `scripts/merge-ready/index.js:44-51` (`tests.yml`, per `scripts/merge-ready/config.js:7`); rule described in `docs/merge-lock.md`. The 2026-10-31 triage had already confirmed that the background lanes turn `server` red. |
| A2 | P3 | The missed-call text-back gates have no paragraph in `docs/gates-and-env.md`. | PARKED (still missing) | Triage comment. Still 0 hits in `docs/gates-and-env.md`; one-line entries exist at `docs/gate-index.md:528-529`. |
| A3 | P3 | The auto-dispatch 2-moves cap counts only rows with the current signature, so older automatic moves may not count. | PARKED (code unchanged) | Triage comment. `server/services/auto-dispatch/move-limit.js:53-65`. It concerned moves made before 2026-10-09. |
| O1 | P3 | The open-hours display shows an absent technician as open when the absence table cannot be read. | PARKED (deliberate, per its comment) | Triage comment. `server/routes/admin-schedule.js:8115`. |
| O2 | P3 | Three stale comments: a deleted flag read, a retired gate described as live, and a redundant pattern in the model list. | STILL TRUE (all three) | `client/src/components/AdminLayoutV2.jsx:374`; `server/services/intelligence-bar/write-gates.js:4` and `ops-tools.js:97` vs `server/routes/admin-intelligence-bar.js:552`; `server/config/models.js:126`. Not mentioned in the triage comment. |
| O3 | catalogue | `createScheduleBooking` had no real callers (staged dark). | FIXED (overtaken) | It is now called by `server/services/intelligence-bar/book-plan-visits-tools.js:669-673` and `server/services/live-call-copilot-actions.js:419`; adapter at `server/routes/admin-schedule.js:11881-11902`; the contract test the sweep asked for exists (`server/tests/schedule-create-booking-adapter.test.js`). |
| O4 | P4 | `billing_day` has no database limit, and the missed-call text-back logs raw error text. | STILL TRUE | Only migration is `server/models/migrations/20260414000031_autopay_controls.js:15` (no CHECK); `server/services/missed-call-text-back.js:955`, `:1025`. Not mentioned in the triage comment. |

### Still true, most serious first (#6273)

1. O2 (P3): three stale comments. No effect on behaviour.
2. O4 (P4): no database limit on `billing_day` (the one writer keeps it to 1–28); raw error text in two log lines.

Notes for whoever closes it:

- By the repo's own rule (`docs/sweep-notes.md:10-17`) a parked finding stays listed in the open issue so the sweep does not file it again. B3, B4, B5, B6, A2, A3 and O1 are parked only in the issue comment. Closing #6273 without copying those seven lines into `docs/sweep-notes.md` invites the next sweep to re-file them.
- `docs/sweep-notes.md:127-130` says `main` has no branch protection or ruleset. That is out of date since the merge lock (2026-12-23/24).
- B1 is the one P2 left. It is parked by an owner-level ruling, and it is the same "silently skipped month" family as #9375 B3 and B7.

---

## #3149 — Assistant billing lane: revalidate a scheduled reply's charge SEMANTICS at fire time, not just its cents

Open, 0 comments, not in `docs/sweep-notes.md`. No level given in the issue.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 1 | none given | A scheduled reply written as "we'll charge $98.50" stays valid on the amount alone after the customer switches to a credit card or pauses Auto Pay, so it sends with a claim that is no longer true. | CAN'T TELL | Depends on the production value of `GATE_SMS_REAL_ANSWERS`, which the repo does not record and which was not read. With it on (drafts stamped `house_voice_v12…`), an AI-written reply may state money only as word-for-word copies of sentences built from live billing records, any other figure blocks the send, and the copied sentences are rebuilt from live data at fire time: `server/services/scheduler.js:42-68`; `server/services/sms-amount-recheck.js:139-142`, `:375-397`, `:414-431`, `:520-539`; dues wording `server/services/payment-status-contract.js:347-359`; leftover-money check `:1021-1025`. That is PR #5331 (merged 2026-10-02, owner ruling 2026-10-01) and is the issue's option 1. With the gate off, the old amount-only rule still applies (`server/services/sms-amount-recheck.js:540-553`) and the defect stands. |

Evidence the gate is on, short of proof: merged PR titles #5499 (2026-10-02) and #5839 (2026-10-05) both say "GATE_SMS_REAL_ANSWERS — ON in prod", and later work builds on it (`GATE_SMS_PROMPT_B1`, owner 2026-10-24).

What stays open even with the gate on: a reply that staff edited is treated as the staff member's own wording and is not judged by the contract (owner rulings 2026-07-30 and 2026-10-01; `server/services/scheduler.js:69-70`, `server/services/sms-amount-recheck.js:536`, `:551`). That is a ruling, not a defect.

### Still true, most serious first (#3149)

Nothing confirmed still true. One check settles it: read `GATE_SMS_REAL_ANSWERS` in Railway. On: close. Off: the issue is still true as written and could send a customer a wrong statement about a charge.

---

## #3131 — annual-prepay first-visit follow-ups: 7 accepted residuals from #3126 + the <0.7 confidence booking gate

Open, 0 comments, not in `docs/sweep-notes.md`. The issue gives no levels; it groups items as "display consistency" (1–2) and "rare-edge correctness" (3–7). All line numbers are in `server/services/annual-prepay-renewals.js` unless another file is named.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 1 | none given (display) | When existing visits already fill every paid slot, the real first-visit date is never saved, so a late-paid term's paid invoice and PDF show the original dates. | STILL TRUE | Save needs a created or adopted row: `:2568-2580`. With no slots left the loop ends at once: `:1799`, `:1817-1818`. The paid view rebuilds dates from the term with no payment-day floor: `server/services/invoice-prepay.js:157-195`. |
| 2 | none given (display) | Before payment, the pay page shows the original term dates and month count beside a visit list that uses the shifted schedule. | STILL TRUE | Stored dates published: `server/services/invoice-prepay.js:361-363`. Visit list floored and slid: `server/services/invoice-prepay.js:181-195`. |
| 3 | none given (rare edge) | When a later term caps the window so that no visit fits, the seeder returns quietly and files no exception. | STILL TRUE | Early return with no exception: `:1764-1766`. The cap: `:1465-1493`. The shortfall exception sits after the early return (`:2080-2084`), and the caller does not act on the reason (`:5591-5600`). |
| 4 | none given (rare edge) | A term created already paid has its slid renewal date overwritten with the earlier, un-slid end. | STILL TRUE | New-term path: `:8945-8949` writes `normalizedEnd` after the refresh synced the slid end at `:5615-5617`; the write is unconditional (`:5697-5708`). The edit path was fixed (`:8877-8879` uses the refreshed end). |
| 5 | none given (rare edge) | A stored first-visit promise is not rechecked or cleared when a term's dates are edited without a new first-visit date. | STILL TRUE | Written only when a new date is supplied: `:8837-8839`; the in-window check applies only to a supplied date: `:8740-8746`. The invoice edit route sends term dates and no first-visit date: `server/routes/admin-invoices.js:2671-2683`. The only other write is the post-seed stamp (`:2572-2575`). |
| 6 | none given (rare edge) | The retime of an adopted first visit uses the visit length read before the lock, not the fresh one. | STILL TRUE | Length taken from the earlier snapshot: `:2373-2375`. The row is re-read under the lock (`:2393`, `:2401`) but the old length is still used for the conflict check and the new end time (`:2405`, `:2434`). |
| 7 | none given (rare edge) | The route's first-visit fit check guesses the cadence from the visit count only, while the seeder also reads the service name. | STILL TRUE | Route: `server/routes/admin-customers.js:6417-6420`, falling back to count-only at `:652`. Seeder: `:1648` using `inferCoverageCadence` (`:553-576`). |
| 8 | none given (carried note) | A new caller's booking was blocked by an overall confidence score under 0.7 even though the date and time were clear. | FIXED (overtaken) | PR #4218 (merged 2026-09-09) lowered the line to 0.5 and changed the scoring so short clear calls no longer score low: `server/services/call-triage-flags.js:327-333`. A call that confirms a slot and is still held now rings a bell, checked every 10 minutes (`server/services/scheduler.js:10959-10969`, `server/services/call-booking-miss-watchdog.js:161-169`). A "Book" row on Dispatch exists behind `GATE_CALL_HELD_VISIT`, off unless set (PR #6316; `server/routes/admin-schedule.js:7206-7221`, `server/config/feature-gates.js:2446`). Not built: field-by-field confidence. A new caller under 0.5 is still held for a person, on purpose (`server/services/call-triage-flags.js:3051-3055`). |

### Still true, most serious first (#3131)

1. **3 — customer has paid, nothing is scheduled, nobody is told.** Only when payment lands so late that a later term leaves no room for any visit.
2. **4 — renewal steps can start early.** Only for a backdated term that is created already paid; the comment at `:5612-5614` names this risk.
3. **5** — an old promised date can outlive a change to the term dates and pull the schedule off the new window.
4. **1 and 2** — display only: the invoice, PDF or pay page can show dates that differ from the real schedule.
5. **6 and 7** — narrow timing and validation gaps; no money effect found.
