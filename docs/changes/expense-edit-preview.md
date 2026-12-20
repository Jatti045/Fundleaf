# Correct the net spending preview when editing an expense

Issue or originating request: [#98](https://github.com/Jatti045/Fundleaf/issues/98) and the December 20 Fundleaf daily improvement workflow.
Type: fix

## Requirements

- Fix the transaction editor's double-counting of an existing expense that is already in the selected month's spending summary.
- Use the persisted reporting amount for the old expense and preserve its historical valuation if the amount and currency are unchanged. Use the draft amount or its existing conversion estimate when the user changes the amount or currency.
- Keep the projection tied to the selected UTC reporting month. Existing income and transfers do not contribute to net spending. Keep refund writes and the separate refund editing issue ([#100](https://github.com/Jatti045/Fundleaf/issues/100)) out of scope.
- Keep changes in the client presentation and its regression tests. Exclude API, storage, release and workflow changes.

## Acceptance criteria

- AC-1: In the Transactions screen, edit a $50 expense in a month with $100 net spending and $200 income. The preview shows $100 spent (50.0%) and $100 remaining. Changing the draft to $65 shows $115 spent (57.5%) and $85 remaining before saving.
- AC-2: An unchanged foreign-currency expense keeps its saved reporting value even when a mocked current rate differs. When the amount changes, the preview replaces the saved reporting value with the estimate once it is available.
- AC-3: A row whose original date is outside the selected UTC month never reduces that month's baseline. An edit dated outside the selected month shows no projection for that month. Transfers and existing expense credits show no numerical purchase projection.
- AC-4: New purchases still add their positive draft amount to the monthly total. Changing an income draft to an expense adds the amount without subtracting it from existing spending. Previewing these changes issues no transaction mutations.

## Design and implementation

Implementation workflow and level 3 architecture assessment for financial display correctness. The backend reporting summary remains authoritative. The client editor uses the selected month's summary and distinguishes the saved reporting amount from the original currency input. Reporting selects non-transfer rows by transaction date within a UTC month and includes signed expense amounts in net spending. The change is scoped to the editor and does not change ledger accounting or persistence. The open period-validation PR #96 changes backend input validation. The separate Alpha release PR #104 changes release configuration and documentation.

The editor uses the summary for the current query arguments, so a month switch cannot pair a new draft date with the previous month's data. It subtracts the saved expense only if that expense already belongs to the selected month, then adds the draft's reporting amount. A foreign-currency estimate is usable only for the exact amount and currency pair requested. When conversion fails, the form keeps its existing feedback and the edit preview waits for a usable amount.

## Verification

- Baseline `797e0a95c18c3cc9e8f998ca0150384e24057120` reproduced the overstatement, foreign-currency overstatement, out-of-month projection and incorrect credit projection in the new Transactions screen tests.
- AC-1 through AC-4 passed in the production Transactions route with synthetic RTK Query API responses and a mocked exchange rate. The tests press the ledger row or add button, edit the form and verify the displayed amounts. The FX test also covers pending and failed rates. No transaction writes are invoked by these checks.
- The full client Jest suite passed (719 tests in 72 suites). Client TypeScript, lint with zero warnings, the whitespace check and the staged Gitleaks scan passed. The tests used a loopback API base URL.
- Device, native build and backend integration verification were outside this client change's local checks. The PR uses the repository's standard CI gates.

## Risks, rollout and rollback

The preview estimates the effect of the draft against the available reporting snapshot. Reverting this client change restores the previous presentation. There is no data migration.

## Independent review and disposition

Pending independent evening review and human disposition.
