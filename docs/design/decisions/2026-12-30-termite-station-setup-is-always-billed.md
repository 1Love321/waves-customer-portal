# 2026-12-30 — The termite station setup fee is always billed

**Decision:** A yearly termite install that still owes its station setup gets its own invoice, with the first year and the setup on it. It never joins the shared invoice of same-day linked jobs.

**Context:** Owner, 2026-12-30: "we should fix the fee as always billed." The question was a yearly termite install sharing an invoice with another job that day: the setup was left off and never billed afterwards (#12119 A2). The setup is recorded only when the visit is closed, so the job looked free to share.

**Reasoning:** The rule already kept a job with a setup fee on its own invoice. The code now asks the same function the close-out uses whether the setup is owed, so the two cannot disagree. Adding the line to the shared invoice instead would need a second copy of the claim, retry and office hand-off steps the close-out has.

**Revisit if:** customers ask for the install on the day's one invoice.
