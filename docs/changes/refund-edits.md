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

December 21 independent review examined base `9fe1b006826ec0d9c71a10203efed8e479836dd4`, head `cda51022ae1833bccbfe8ad57be237424d304d55` and merge candidate `c9f31dc931c9473fb633066eda3b7d4c8d1657bf` using the pull-request review and level 3 architecture workflows. The original engineering run passed all three required jobs and the backend release image rehearsal.

- AR-01 (medium, high confidence, AC-3). The update handler uses JavaScript numeric coercion for both change detection and validation. Pasted hexadecimal or scientific notation can reach the mutation as a different valid-looking amount. A malformed string that parses to the saved amount can also bypass the invalid amount alert. Reject these representations in the editor and exercise both cases through Transactions.

Reviewer remediation checks for decimal input before treating an edited amount as a no-op. Amount and currency payloads still depend on a change in numeric value or currency. Existing out-of-range amounts remain eligible for name-only updates when left untouched. This keeps the fix in the client and leaves the ledger write contract intact.

On the original candidate the Transactions route reproduced three failures: `0x21` and `1e2` sent amount updates, and `0x20` did not show the invalid amount alert. The corrected route rejects all three without a mutation, preserves the other refund cases, and saves a name-only edit for an existing out-of-range credit. TypeScript and ESLint with zero warnings passed.

All 732 Jest tests across 72 suites passed with CI's Node 22 major version and a synthetic API URL. The default Node 24 runtime failed one unchanged Home budget invalidation assertion on the patched checkout. The original candidate passed the focused Home suite on both runtimes, and the patched checkout passed it in the full Node 22 run. The cause of the Node 24 failure is unverified. The local Android export, staged whitespace check and Gitleaks scan passed. No native device run was available.

Pending fresh independent review of reviewer-authored remediation and James's explicit approval before merge.
