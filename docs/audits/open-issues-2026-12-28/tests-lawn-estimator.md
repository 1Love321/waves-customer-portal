# Issue triage: group `tests-lawn-estimator`

Checked against `main` at `cc56710f66` (2026-12-28) in `/home/user/waves-customer-portal`. All paths below are relative to that folder.

**How this was checked, and its limits**

- Read-only. Nothing in the repo or on GitHub was changed. No tests were run, the app was not started, no database or live portal was touched.
- Each finding was re-located by function or identifier name, not by the old line numbers.
- Regexes were traced by hand, not executed.
- Production gate values were not checked (the repo cannot show them). Where a finding depends on a gate being on, the row says so.
- Statuses: **FIXED** (gone from today's code), **STILL TRUE** (still in today's code), **PARKED** (the owner, `docs/sweep-notes.md` or an issue comment accepted, declined or deferred it), **CAN'T TELL** (needs production data or could not be checked here).
- For a PARKED finding the Evidence column also says whether the code is unchanged, so nothing parked is mistaken for fixed.

**Verdicts at a glance**

| Issue | Fixed | Still true | Parked | Can't tell | Verdict |
|---|---|---|---|---|---|
| #7246 Weekly sweep, test suites | 11 | 2 (+1 new, related) | 36 | 0 | KEEP: 1 above P3 remains |
| #4883 Estimate assistant intent gate | 0 | 6 | 0 | 0 | KEEP: all 6 remain |
| #4370 Lawn egress, product names | 0 | 4 | 0 | 0 | KEEP: the P1 remains |
| #4367 Lawn copy clause parser | 1 | 2 | 0 | 2 | KEEP: refactor not started |
| #3137 Estimator scope guards | 1 | 6 | 0 | 1 | KEEP: 4 above P3 remain |

---

## #7246: Weekly sweep 2026-10-31, Test suites

One comment on the issue: "Triage done" by `wavespestcontrolfl`, 2026-11-01. It fixed some findings, parked most, and says the issue "stays open for the parked P3/P4 findings and the 6 suites still in the fixture."

### Part B (test suites)

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| B1 | P2 | 148 real-database test suites skipped themselves in every CI job and still showed green. | FIXED | PRs #7311 and #7313 (both merged 2026-11-01) wired 137 in; `server/tests/ci-db-suites-reached.test.js:112-145` now fails CI when a new one would skip everywhere. |
| B1-r | P2 (residual) | Five real-database suites still never run in CI: termite renewal decline and grace coverage (money; flaky), the office inbox "needs response" history after a phone change (3 of 16 tests failed and nobody diagnosed why), callback alerts, callback ledger, staff documents. | STILL TRUE | `server/tests/fixtures/ci-db-suites-not-run.json:2-4,6-7` (unchanged since #7313); `.github/workflows/tests.yml:611` still filters the termite suite out. |
| B1-x | P2 (residual) | `products-catalog-label-fields` is left out of CI on purpose because it pins production-only data. | PARKED | `docs/sweep-notes.md:131-135`; `server/tests/fixtures/ci-db-suites-not-run.json:5`; `.github/workflows/tests.yml:19,921,932`. |
| B1+ | new, not in the issue | At least three more real-database suites (about two dozen tests) skip in every CI job, and the new guard cannot see them: two SMS suites whose variable names end in `_QA_URL` (who may get a STOP/HELP/START reply; the solicitation digest), and the reclaimed-water property suite, whose variable arrives through a helper file. | STILL TRUE | `server/tests/twilio-compliance-history-postgres.test.js:16-17`; `server/tests/sms-solicitation-digest-postgres.test.js:12-13`; `server/tests/customer-properties-reclaimed-db.test.js:3-4` (its three sibling suites are named at `.github/workflows/tests.yml:829`; it is not). Guard blind spot: name rule `server/tests/helpers/db-skip-gates.js:11`, and a file with no database variable of its own is skipped at `server/tests/ci-db-suites-reached.test.js:120-124`. None of the three file names, and neither `_QA_URL` variable, appears in any workflow, script or doc. Found by a text search of `server/tests`, so there may be others. |
| B2a | P3 | The deposit-credit tests use a fake database that ignores its filters, so dropping the "received only" or "this customer only" filter would still pass. | PARKED | Triage comment 2026-11-01 ("parked"). Unchanged: `server/tests/estimate-deposits.test.js:873-893`; no real-database suite covers `pendingDepositCredit`. |
| B2b | P3 | The bank-payment "processing" text claim is never checked for its filters, so a duplicate webhook could re-send the text and the test would pass. | PARKED | Triage comment. Unchanged: `server/tests/stripe-webhook-ach-processing-claim.test.js:92-128,153-170`. |
| B2c | P3 | The STOP/HELP/START eligibility test uses a fake that ignores every filter. | PARKED | Triage comment. Unchanged: `server/tests/twilio-webhook-compliance-eligibility.test.js:12-23`. A real-SQL suite does pin these filters (`server/tests/twilio-compliance-history-postgres.test.js:103-123`) but it never runs in CI (see B1+). |
| B2d | P3 | The Auto Pay switch-off test would still pass if the code turned Auto Pay off for every customer. | PARKED | Triage comment. Unchanged: `server/tests/autopay-disable.test.js:18-28`. |
| B2e | P3 | The card-reader deposit test returns fixed rows whatever it is asked for, so it does not prove the token, technician and invoice are tied together. | PARKED | Triage comment. Unchanged: `server/tests/stripe-terminal-deposit-fence.test.js:50-69`. |
| B2f | P3 | The invoice follow-up test does not pin which invoices are eligible. | PARKED | Triage comment. Unchanged: `server/tests/invoice-followups-stale-skip.test.js:80-91`. |
| B3 | P3 | The raw `notifyAdmin(` counter only fails when a file gains a call, not when its baseline goes stale. | PARKED | By design: `docs/sweep-notes.md:58-61`. Code unchanged: `server/tests/admin-alert-raw-callsite-ratchet.test.js:48`. |
| B4 | P3 | `AGENTS.md` sat 26 bytes under its size limit. | PARKED | By design: `docs/sweep-notes.md:62-64`. Also no longer close: the file is 20,605 bytes against a 26,624 limit today (`scripts/check-domain-rules.js:824`). |
| B5a | P3 | The "payment method removed" email test reads source text instead of running the code. | PARKED | Triage comment. Unchanged: `server/tests/stripe-webhook-detached-removed-email.test.js:11-45`. |
| B5b | P3 | The blocked-marketing-purposes test pins a line of source text, not that the list is used when sending. | PARKED | Triage comment. Unchanged: `server/tests/scheduled-sms-blocked-purposes.test.js:10-18`. |
| B5c | P3 | The invoice follow-up "claim guard" test reads source text. | PARKED | Triage comment. Unchanged: `server/tests/invoice-followups-stale-skip.test.js:257-258`. |
| B5d | P3 | The lawn inventory forecast test is a pattern match on source text. | PARKED | Triage comment. Unchanged: `server/tests/lawn-9x-rounds-steps.test.js:827-830`. |
| B6 | P3 | A scheduling test built its day keys in UTC while the code counts Eastern days. | FIXED | PR #7309; `server/tests/find-time-rejections-by-date.test.js:42-49` now builds from `etDateString`. |
| B7a | P3 | The Intelligence Bar write-gate test has loose floors (14 modules, 149 tools), looks only at top-level tool files, and its "preview changes nothing" check cannot see raw SQL, texts or Stripe calls. | PARKED | Triage comment. Unchanged: `server/tests/intelligence-bar-write-gate-contract.test.js:198,528-529,636`. Softened by the two-way tool inventory at `:544-559`. |
| B7b | P3 | A tool module that fails to load silently drops out of the contract check, and a CI comment wrongly says warnings never fail the job. | PARKED | Triage comment. Unchanged: `server/contract-tests/registry.js:58,93`; `.github/workflows/tests.yml:819-821`. |
| B8 | P3 | A gate test passed only because a variable happened to be unset. | FIXED | PR #7309; `server/tests/send-customer-message-contract.test.js:8-15` pins it off and `:99-115` adds the gate-on case. |
| B9a | P4 | One plan-restart test uses a real clock against a hard-coded 2027-12-31 date and will go red on 2028-01-01. | STILL TRUE | `server/tests/plan-restart.test.js:1014-1017` (no injected clock); the triage comment only catalogued it. |
| B9b | P4 | A review-timing test failed in the repeated 1 AM hour on fall-back night. | FIXED | PR #7309; `server/tests/review-sequences.test.js:4226-4232`. |
| B10a | P4 | Three Stripe webhook suites mock a file path that does not exist. | PARKED | Triage comment. Unchanged, all under `server/tests/`: `stripe-webhook-portal-add-method-payer-fence.test.js:21`, `stripe-webhook-refund-email-dedupe.test.js:40`, `stripe-webhook-refund-failed.test.js:29`. |
| B10b | P4 | `admin-unread` is mocked in suites that do not need it. | PARKED | Triage comment. Now mocked in 38 suites; 28 of them load neither of its two direct users (`server/routes/admin-notifications.js:15`, `server/services/notification-triggers.js:2285`). Indirect loading was not traced. |
| B10c | P4 | `time-tracking` is mocked as an empty object in two suites after its use was removed. | PARKED | Triage comment. Unchanged: `server/tests/tech-notifications-feed-order.test.js:5`, `server/tests/tech-notifications-schedule-changes.test.js:8`. |
| B10d | P4 | One client test waits on a check that is always true. | PARKED | Triage comment. Unchanged: `client/src/components/admin/MistingLayoutDesigner.test.jsx:681`. |
| B11a | P4 | `assessDepositFollowUpEligibility` has no callers; only a test block titled "RETIRED" keeps it alive (also listed as an overflow one-liner). | PARKED | Triage comment. Unchanged: `server/services/estimate-deposits.js:847,864,2155,2159`; `server/tests/estimate-deposits.test.js:1767`. |
| B11b | P4 | `newsletterUiCopy.js` and its test were orphaned. | FIXED | Both deleted by PR #7254 (merged 2026-10-31); no file matches today. |
| B11c | P4 | `tech-notify.js` has no test that loads the real file. | PARKED | Triage comment. Unchanged: the only test reference is a mock, `server/tests/onsite-assessment-treat-today.test.js:47`. |
| B11d | P4 | The email-reply stack (19 modules) had no users and needed a wire-or-delete decision. | FIXED | Wired by PR #8741 (`server/services/email/email-actions.js:2098,2117-2118`); the unused modules were deleted by PR #8915. Three modules remain, all used. |

### Part A (commit sweep)

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| A1 | P2 (dark) | One failed annual-plan lookup blanked a customer's whole Documents list. | FIXED | PR #7308; `server/routes/documents.js:1139-1147` skips and logs; the download route keeps its 503 at `:1179-1181`. |
| A2 | P3 | Past-month "Charge now" checks that the month is uncollected, not that the customer owed it, and charges today's rate. **Money: could charge a month never owed (needs an office click).** | PARKED | Triage comment. Unchanged: month list `server/routes/admin-billing-health.js:556-576`; lane and rate read from today's customer row `:296-329,578-602`; the only "was it owed" check is annual prepay `:428-440`; no pause or lane-start check anywhere in the file; a supplied description still drops the month label `:604-610`. |
| A3 | P3 | When the monthly charge fails before any payment row exists, the Auto Pay log still says a retry is armed. | PARKED | Triage comment (audit row only). Unchanged: `server/services/billing-cron.js:986-991` and `:1012-1017`. |
| A4 | P3 | The referral thank-you email cron has no environment kill switch and runs on the 10:00 billing minute. **Customer email.** | PARKED | Triage comment (the template row can stop it; a new gate is the owner's call). Unchanged: `server/services/scheduler.js:1814-1820`; `server/services/referral-engine.js:894-926`. |
| A5 | P3 | The Zelle bank gate defaults on outside production. | PARKED | Rebutted: `docs/sweep-notes.md:65-69`. |
| A6 | P3 | A text that combines a "got no text" complaint with a refusal ("I got no text. I don't want them") is not treated as an opt-out. **Customer texts keep going.** | PARKED | Triage comment: the owner chose option A on #6352 (wording limits accepted) with a daily review. Code still behaves this way by hand trace: `server/services/messaging/opt-out-detector.js:81,105-121`. The daily `optout-no-text-review` check is not in the repo, so whether it still runs could not be confirmed here. |
| A7 | P3 (dark) | The Intelligence Bar email tool sends with no bounce or complaint check. **Customer email, only if its gate is on.** | PARKED | Triage comment. Unchanged: `server/services/intelligence-bar/compose-email-tools.js:14,117`; gate read at `:39`. |

### Overflow one-liners

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| O1 | P3 | The unvoid "one live bill per visit" guard is a plain read; the sweep asked for one check of the completion flow's locks. | PARKED | Triage comment ("parked as listed"). Unchanged: `server/services/invoice.js:675-714,1055-1075`. Completion does lock the visit row (`server/services/complete-scheduled-service.js:7540`), but whether the invoice is created inside that lock was not traced to the end. |
| O2 | P3 (dark) | Neighbor-county sales tax rates are hard-coded. **Money if `GATE_TAX_SERVICE_COUNTY` is on: a wrong rate goes onto invoices.** | PARKED | Triage comment. Unchanged, and Hillsborough was added: `server/services/tax-calculator.js:37-47`, used at `:167-174`. The table is labelled 2026 rates and the year ends this week. |
| O3 | P3 | The signed-contract PDF file name uses a UTC date while the label uses Eastern. | PARKED | Triage comment. Unchanged: `server/routes/documents.js:654` against `:647-651`. |
| O4a | P3 | Two gates have an index line but no paragraph in `docs/gates-and-env.md`: `GATE_AI_CHANGE_CHECK`, `GATE_SITEONE_PROGRAMS_CHECK`. | PARKED | Triage comment. Unchanged: only `docs/gate-index.md:30` and `:785` mention them. |
| O4b | P3 | `GATE_STOCK_COUNT_AWARE_USAGE` had no docs paragraph. | FIXED | The gate was removed by PR #7854 (merged 2026-11-13); no reference remains. |
| O5 | P4 | Two tree-and-shrub files sign with a fallback key when `JWT_SECRET` is missing. | PARKED | Triage comment. Unchanged: `server/services/tree-shrub-assessment.js:61`; `server/services/tree-shrub-lighting.js:101`. |
| O6 | P4 | Admin table controls roll back by URL switch, a third release mechanism. | PARKED | Triage comment. Mostly removed since; one reader left: `client/src/pages/admin/BidDeskPage.jsx:659`. |
| O7 | P4 | A report-PDF cache version bump made every cached PDF re-render once. | PARKED | Triage comment. That bump is long past: the version is now `p17-page-cards-20261225` (`server/services/service-report/pdf-storage.js:92`). The render-load question needs production data. |
| O9 | process | 22 commits were pushed straight to `main` with no pull request. | FIXED | GitHub ruleset "Protect main (PR only, Codex-safe)", active since 2026-11-29 with no bypass list, requires a pull request and the `ready to merge` check; the latest 300 commits on `main` all carry a PR number. (`docs/sweep-notes.md:128-130` still says main has no ruleset; that note is out of date.) |
| O10 | P4 | The schedule-a-text tool told the model 19:59 was allowed while the guard stops at 19:45. | FIXED | PR #8908; `server/services/intelligence-bar/schedule-sms-tools.js:70` now says 19:45. |
| O11 | P4 | Click tracking is off for app links, so "opened or clicked" evidence leans on opens alone. | PARKED | Triage comment. Unchanged: `server/services/messaging/email-link-policy.js:57`; `server/services/sendgrid-mail.js:303`; `server/services/triage-auto-resolve.js:1717,1726`. |
| O12 | open question | A proof-approved newsletter row stays "scheduled" for as long as the proof gate is off. | PARKED | Triage comment. Unchanged: `server/services/newsletter-sender.js:2083-2090` (a warning in the log each minute; no alert in that branch). |
| O13 | none | Three suppression readers selected a column that does not exist. | FIXED | Already fixed in the sweep window by PR #6605. |

There is no O8 row: the overflow line about `assessDepositFollowUpEligibility` is the same item as B11a and is counted there. The overflow line about the stale CI comment is the same item as B7b.

Not re-checked here: the issue's "Prior findings now fixed" and "Still open at HEAD" lists. They belong to other sweep issues (#3960, #4616, #5007, #5874, #6273, #6341).

**Counts:** FIXED 11 · STILL TRUE 2 (plus 1 new related gap, B1+) · PARKED 36 · CAN'T TELL 0.

**Verdict: KEEP.** One finding above P3 is still true (B1-r, the P2 residual).

Closing later takes two things. First, wire in or explicitly park the five suites (and the three in B1+). Second, `docs/sweep-notes.md:13-15` says a sweep issue closes only when no finding is left open, and that a parked finding stays listed in the open issue so the weekly sweep does not re-flag it. So the 36 parked items would have to be written into `docs/sweep-notes.md` before closing, or the next sweep will raise them again.

### Still true, most serious first

1. **B1-r (P2 residual).** Five real-database suites never run in CI. The termite renewal decline and grace suite covers money. The office inbox suite had 3 failing tests on 2026-11-01 that were never diagnosed, so there may be a real fault in the "needs response" history after a customer's phone change.
2. **B1+ (new, not in the issue).** At least three more real-database suites never run in CI and the guard built for B1 cannot see them. One is the only real-SQL check of who may receive a STOP/HELP/START reply. **Customer texts.**
3. **B9a (P4).** A plan-restart test goes red on 2028-01-01.

### Parked, but still in the code and touching money or customer messages

These are not "still true" by status, because the triage comment parked them. They are listed so that closing the issue does not lose them.

1. **A2.** Past-month "Charge now" can collect a month the customer never owed. **Money.**
2. **O2.** Hard-coded 2026 county tax rates, used when `GATE_TAX_SERVICE_COUNTY` is on. **Money.**
3. **A6.** A complaint plus a refusal in one text is not an opt-out; the owner accepted this with a daily review that could not be confirmed from the repo. **Customer texts.**
4. **A4.** The referral thank-you email has no environment kill switch. **Customer email.**
5. **A7.** The Intelligence Bar email tool has no bounce or complaint check (dark). **Customer email.**

---

## #4883: Estimate assistant: precise intent gate for the deterministic safety/product fallback

No comments. The issue gives no priority level. Every commit to `server/services/estimate-assistant.js` since #4836 was listed (#4884, #4913, #4982, #5195, #5612, #7698, #8079, #8860, #9011, #9209, #10640, #10733, #11343, #11592); none adds an intent gate. No test pins the issue's example questions.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| G1 | not rated | The gate is still one broad keyword pattern, applied to every question, with no intent classifier. | STILL TRUE | `server/services/estimate-assistant.js:1193` (pattern), `:2206-2211` (unconditional route). |
| G2 | not rated | Scheduling and coverage questions get the wrong canned answer: "When is my application?", "Do you spray inside?" and "Do you treat fleas on dogs?" get pesticide label copy; "Can I schedule my lawn treatment for Tuesday?" gets the lawn summary instead of scheduling. | STILL TRUE | Keywords `application`, `spray`, `dogs`, `lawn` at `:1193`; label branch `:2017-2032`; lawn branch `:2035-2044`; scheduling branch `:2059` is never reached. |
| G3 | not rated | "Is it safe to enter my credit card / accept this estimate / re-enter my password?" all get pesticide label copy. | STILL TRUE | Keyword `safe` at `:1193` and `:2017`. |
| G4 | not rated | Lawn-condition questions get canned copy instead of the model: "Why is my lawn dry?" gets label copy; "What does fertilization do for my lawn?" gets the lawn summary. | STILL TRUE | `dry` at `:2017`; `lawn` at `:2035`. |
| G5 | not rated | In the fallback, the include/plan branch still runs before the product/label branch. | STILL TRUE | `:1967` comes before `:2017`. |
| G6 | not rated | Acceptance not met: a product question can still reach the live model. "What pesticide does this plan include?" does not match the gate (`pest` does not match "pesticide"), so it goes to the model, whose only guard is a prompt instruction. **Customer could get an unreviewed product or safety answer.** | STILL TRUE | `:1193`, `:2206`, model call `:2226-2228`; prompt rule `:58`; the only post-check is plan-terms copy `:1902-1907`. |

**Counts:** FIXED 0 · STILL TRUE 6 · PARKED 0 · CAN'T TELL 0.

**Verdict: KEEP, all 6 remain.** The issue has no level, so "nothing above P3" cannot be read off it; it stays open because G6 is a customer-facing answer risk and nothing here was fixed.

### Still true, most serious first

1. **G6.** A product or pesticide question phrased without the gate's keywords reaches the live model. **Customer message risk.**
2. **G3.** Payment and password "is it safe" questions get pesticide label copy. Wrong and confusing on the public estimate page. **Customer message risk.**
3. **G2.** Scheduling questions get label or lawn copy, never the scheduling answer.
4. **G4.** Lawn-condition questions never reach the model.
5. **G5 / G1.** Branch order and the broad gate itself are unchanged.

---

## #4370: Lawn customer egress: fail closed on product / active-ingredient names outside the fixed scrub list

No comments. Deferred from PR #4328 round 16, where Codex rated it P1. Commits to the two files since then (#4256, #4258, #5798, #5821, #6966, #9092, #10941; #9943, #10095) do not address it.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| F1 | P1 (Codex) | The scrub still removes only a fixed list of 14 product and ingredient names, so a sentence naming any other product ("Atrazine was applied to the front lawn") passes into customer copy. **Customer could be shown a product name we do not publish.** | STILL TRUE | `server/services/lawn-diagnostic-report.js:1093` (list), `:1114-1124` (scrub); used by `server/services/lawn-visit-customer-copy.js:64-70` (`customerObservations`) and `:234-240` (`safeConfirmationStep`); the screen at `:230-232` has no product check. |
| S1 | P1 (part of fix) | The list is not built from the product catalog. | STILL TRUE | `lawn-diagnostic-report.js:1093` is a literal; nothing reads the products tables there. |
| S2 | P1 (part of fix) | There is no fail-closed rule that withholds a sentence saying a product "was applied / sprayed". | STILL TRUE | No such rule in `lawn-visit-customer-copy.js:64-70` or `:230-240`. |
| S3 | P1 (part of fix) | No test covers an unlisted product name on these paths. | STILL TRUE | The two suites that test these helpers (`server/tests/lawn-visit-customer-copy.test.js`, `server/tests/lawn-ai-reliability-and-report-leaks.test.js`) contain no "was applied / sprayed / treated with" sentence; atrazine appears only in catalog and protocol tests. |

**It matters more now than when it was deferred.** PR #4328 deferred it because this prose was "not wired into the production save path". It is wired now: `server/routes/admin-lawn-assessment.js:1404` → `server/services/lawn-visit-runs.js:319` (`confirmRun`) → `:160-203` (`reviewRun` writes `lawn_assessments.observations` at `:196-199`) → the customer lawn report reads it at `server/services/service-report/lawn-report-v2.js:736`. What limits it: prose is blanked when technician notes fed the model (`lawn-visit-customer-copy.js:55-62`, called at `server/services/lawn-visit-assessment.js:145`), a technician reviews before it publishes, and the lane sits behind `GATE_LAWN_VISIT_ASSESSMENT` (production value not checked).

**Counts:** FIXED 0 · STILL TRUE 4 · PARKED 0 · CAN'T TELL 0.

**Verdict: KEEP, the P1 remains (1 finding, 3 unbuilt parts of its fix).**

### Still true, most serious first

1. **F1.** Unlisted product and ingredient names can reach the customer lawn report. **Customer message risk.**
2. **S2.** No fail-closed rule for "X was applied" sentences.
3. **S1.** The name list is fixed, not built from the catalog.
4. **S3.** No test for it.

---

## #4367: Lawn customer copy: replace the negation/predicate regex pair with a clause parser

No comments. Owner-ruled follow-up to PR #4328 (2026-09-11). No priority level; it is a planned rebuild, not a reported fault.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| S1 | not rated | The clause parser was never built; the regex pair it was to replace is still there. | STILL TRUE | `server/services/lawn-diagnostic-report.js:606` (`NEGATION_MARKER`), `:614`, `:673`, `:708`, `:750`, `:783`, `:911-913`, `:1053-1054`. No parser exists in the repo. |
| S2 | not rated | The five helpers still re-match text with regexes instead of using a parse. | STILL TRUE | `lawn-diagnostic-report.js:810` (`safeConditionLabel`), `:929` (`residualDefinitiveClaim`), `:1065` (`stripConfirmedLanguage`); `server/services/lawn-visit-customer-copy.js:149` (`distinctCauseCount`), `:197` (`establishesCause`). |
| S3 | not rated | Every fixture from #4328 must stay green after the swap. | CAN'T TELL | A condition on work that has not started; no tests were run here. |
| S4 | not rated | The same publishing rules must hold after the swap. | CAN'T TELL | Same: nothing to check until the parser exists. |
| D1 | not rated | Phrasing classes left over from #4328 round 16 belong here. | FIXED | Round 16 (Codex review 5174493151) had five findings. Four were fixed in the PR's last commit `513a3fd53` and are in today's code: `lawn-diagnostic-report.js:606` (lack of), `:911-913` (verified / proven), `:908` (auxiliaries), `:1108` (00-prefix phone numbers). The fifth is #4370. Nothing was left for this issue. |

**Counts:** FIXED 1 · STILL TRUE 2 · PARKED 0 · CAN'T TELL 2.

**Verdict: KEEP, 2 remain.** This is the owner-ruled rebuild and it has not been started. There is no known customer-facing fault behind it, so by the "nothing above P3" rule alone it could close, but dropping an owner-ruled rebuild is the owner's call.

### Still true, most serious first

1. **S1.** No clause parser; the regex pair is unchanged.
2. **S2.** The five helpers still re-match text.

---

## #3137: Estimator scope guards: residuals from #3106

No comments. PR #3106 merged 2026-08-01 behind `GATE_ESTIMATOR_SCOPE_GUARDS`. The four later commits to `server/services/estimator-engine/scope-guards.js` (#4066, #4331, #4623, #6802) do not touch the address parser. The issue says nothing here reaches a customer while the gate is off; the production gate value was not checked.

| ID | Level | Finding (one plain sentence) | Status | Evidence (file:line or PR) |
|---|---|---|---|---|
| 1 | P1 if the rule is real | `AGENTS.md` says existing customers are blocked from engine drafting, but the code prices them and only adds a "have a look" note; the issue says only the owner can settle which is right, and it blocks the gate flip. | STILL TRUE | `AGENTS.md:60` ("existing customers blocked"); `server/services/estimator-engine/context-builder.js:847-856`; `server/services/estimator-engine/draft-builder.js:1083`. No ruling found in the repo or on the issue. **Needs the owner.** |
| 2a | P1 | Compound house numbers: "123 1/2 Palm St" yields `2 Palm St` and "12-14 Oak Rd" yields `14 Oak Rd`. **Wrong customer's price on a draft, if the gate is on.** | STILL TRUE | `server/services/estimator-engine/scope-guards.js:241` (pattern), `:283` (skips the first fragment, then scanning resumes); nothing checks the character before the number. Traced by hand. |
| 2b | P1 | "100 Palm Ave Sarasota, FL" loses the city, so the short "100 Palm Ave" can match a same-street customer in another city. **Wrong customer's price on a draft, if the gate is on.** | STILL TRUE | `scope-guards.js:389-392`, `:408`, `:425`, `:467` all miss this layout, leaving the locality empty; `:586-592` accepts a row when no locality was stated. Traced by hand. |
| 2c | P1 | "100 53rd Ave E Bradenton FL 34203" rebuilds the city as "E Bradenton", so the correct customer row is rejected and the sender is treated as a new prospect. | STILL TRUE | `scope-guards.js:430` (directionals are not boundaries), `:451-454`; `server/services/estimator-engine/address-compare.js:172-185,230`. Traced by hand. |
| 3 | P2 | Three automated writers still lock and check by phone only, so a duplicate draft can land for a customer drafted under another phone. | STILL TRUE | `server/services/estimator-engine/booking-predraft.js:283,351`; `server/services/lead-intake.js:270-271`; `server/routes/lead-webhook.js:863-864`. Only the engine uses the identity lock: `draft-builder.js:1395,1637`. |
| 4a | info | The gate is fail-closed: only `1`, `true` or `on` turn it on. | STILL TRUE | `scope-guards.js:45-48`. Correct as designed; nothing to fix. |
| 4b | watch | On first flip, check that out-of-scope texts skip and new-prospect texts still alert and draft. | CAN'T TELL | Needs production: whether the gate was ever flipped, and what happened. The repo shows only `docs/gate-index.md:313` ("[rollout]"). |
| 4c | watch | `customers.created_via` is read and written ungated, so its migration must run before traffic. | FIXED | Overtaken: no code reads or writes `created_via` any more (the writer was removed by PR #4206; only the migration and one test fixture mention it). Migrations still run before deploy, not in-process: `server/index.js:1564-1574`; `deploy/portal.Dockerfile:19`. |

**Counts:** FIXED 1 · STILL TRUE 6 (5 faults + 1 info line that is correct as designed) · PARKED 0 · CAN'T TELL 1.

**Verdict: KEEP, 4 above P3 remain** (the owner ruling and the three parser P1s), plus one P2.

### Still true, most serious first

1. **1.** The owner ruling on existing customers. It blocks the gate flip, and only the owner can give it.
2. **2b.** City lost before ", FL": the draft can carry another customer's parcel and membership price. **Wrong price on a draft, if the gate is on and someone sends it.**
3. **2a.** Compound house numbers match the wrong address. **Same risk.**
4. **2c.** A real customer is treated as a new prospect.
5. **3.** Duplicate drafts from the three phone-only writers.
