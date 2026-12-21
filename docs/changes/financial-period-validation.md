# Financial period validation

Issue or originating request: Reject invalid financial reporting periods; minimal fix on a new branch.
Type: fix

## Requirements
Preserve current UTC month when both parameters are absent. Reject malformed, out-of-range or incomplete periods. No unrelated refactoring.

## Acceptance criteria
- AC-1: Both omitted resolve to current UTC month.
- AC-2: Invalid or incomplete periods return HTTP 400.
- AC-3: Valid zero-based periods remain unchanged.

## Design and implementation
Implementation and architecture review (level 3, public contract): keep validation at the existing HTTP adapter boundary; no persistence, ownership or financial calculation changes. Preserve existing parsing and UTC convention.

Initial independent review of head `7708ec3` found a failed change-record gate and missing regression tests. Remediation adds controller tests for absent, incomplete, empty, malformed, negative, out-of-range and overflowing values, valid month boundaries, and the UTC fallback. The two budget paths use the same tested controller. Production logic is unchanged by remediation.

## Verification
- AC-1: `FinancialPeriodValidationTest.defaultsBothMissingParametersToCurrentUtcMonth` checks UTC fallback.
- AC-2: `FinancialPeriodValidationTest.rejectsInvalidPeriodsBeforeCallingServices` checks BAD_REQUEST exceptions and ensures services are not invoked.
- AC-3: `FinancialPeriodValidationTest.acceptsZeroBasedMonthBoundaries` covers months 0 and 11.
- Initial workflow 50216991156 had a failed change-record gate caused by placeholder PR metadata. Its other jobs were running at initial review.
- The new regression tests were added through the GitHub connector; no local Maven execution was available. Post-push CI verification must complete before merging.
- These focused tests verify controller exception statuses and forwarding, not the HTTP servlet exception translation independently.

## Risks, rollout and rollback
Clients relying on invalid input fallback will receive 400. No schema, ownership or financial calculations change. Revert the PR to roll back.

## Independent review and disposition
- Initial review: base `7a91cda`, head `7708ec3`, detailed architecture level 3: changes required (metadata gate, missing tests, outstanding verification).
- Remediation: PR metadata corrected; regression tests added; updated head to undergo CI and independent re-review.
