# Preserve expense credits when editing transactions

<!-- fundleaf-daily:v1 2026-12-21 -->

Issue or originating request: [#100](https://github.com/Jatti045/Fundleaf/issues/100) and the December 21 Fundleaf daily improvement run.
Type: fix

## Requirements

- Preserve an expense credit's saved value when the user edits unrelated fields. Support older ledger rows that lack original-currency metadata.
- Identify a saved expense credit in the editor and keep its transaction type fixed. Submit positive magnitudes for deliberate amount changes under the existing API contract.
- Validate new amount values before sending an update. Preserve metadata-only edits for existing recorded amounts.
- Keep the change in the client editor. Exclude changes to ledger accounting, preview calculations for normal expenses, API contracts, migrations and release workflows.

## Acceptance criteria

- AC-1. From Transactions, open an expense credit without an original amount or original currency. Its amount is shown as a positive magnitude and the editor identifies it as an expense credit. Saving an untouched draft sends no mutation. Renaming it sends only the name. A credit with a full foreign-currency snapshot also keeps that snapshot out of a rename request.
- AC-2. Deliberately changing a refund's amount sends the positive entered magnitude for both amount fields with the applicable currencies. The editor does not offer an Income action for the credit. An ordinary transaction can still change type.
- AC-3. The editor keeps the draft open and sends no update for malformed, negative, zero, below-minimum or oversized replacement amounts.

## Design and implementation

Applied the implementation workflow and level 3 architecture review for the financial write contract. The Transactions route opens the editor with a signed reporting amount and an optional original amount and currency. The form already displays the magnitude. The update handler now compares that same magnitude and uses the same currency fallback as the form. It includes money fields only when the user changes the amount or currency.

The Ledger service owns credit direction and conversion. It accepts positive input for amount edits, reapplies the credit sign, and skips conversion when the request omits money fields. The existing `PlaidRefundAccountingIntegrationTest.manualRefundEditsPreserveCreditDirectionAndDeletionRestoresPurchase` documents that contract. The issue's reported sign flip is prevented by the current service. The reproduced client defects were redundant writes, possible revaluation when money fields were resent, invalid inputs reaching the mutation and an offered Income action that the service rejects.

The credit label replaces the type selector for saved expense credits. The editor checks replacement amounts before mutation. Existing stored amounts remain usable in metadata-only edits even if outside the new-input range. The existing UTC month invalidation and budget-selection behavior still apply.

## Verification

- On base `9fe1b006826ec0d9c71a10203efed8e479836dd4`, the nine new route cases produced eight failures and one pass before the fix.
- AC-1 through AC-3 passed in the Transactions route with synthetic ledger rows, mocked exchange rates and mocked API transport behind RTK Query. The cases verify the no-op, name-only payload, refund affordance, deliberate amount payload and invalid edit responses. Existing route tests still exercise the ordinary expense and income controls.
- All 728 client Jest tests passed across 72 suites. Client TypeScript, ESLint with zero warnings, local Android bundle export, the staged whitespace check and the redacted staged Gitleaks scan passed. The suite and export used a loopback API base URL.
- Device interaction and backend integration suites were outside local verification. The exact verified head is recorded on the PR.

## Risks, rollout and rollback

This is a client-only update for the next approved client release. Existing API requests remain compatible and there is no migration. Reverting the commit restores the previous editor and request behavior.

## Independent review and disposition

Pending independent 6 p.m. Toronto review and James's explicit approval before merge.
