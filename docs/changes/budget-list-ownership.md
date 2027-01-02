# Give the Budgets list one owner for its rows

Issue or originating request: January 2, 2027 Fundleaf architecture automation
Type: refactor

## Requirements

Remove redundant report mapping, search, and conflicting category classification on the Budgets tab. Preserve the current report subscription, full-month summary, search and selection behavior, category groups, and row and month setup actions. Keep backend and transaction-entry behavior out of scope.

## Acceptance criteria

- AC-1. The Budgets tab maps the selected month's report rows in one place. The list applies its existing trimmed, case-insensitive search and keeps the monthly summary independent of the search.
- AC-2. Categories are grouped using the current displayed limit rule, including auto-created categories with established limits and rows with no limit. The header's setup action still reflects whether the month has any set limits.
- AC-3. An expanded row disappears when search hides it and returns expanded when the query is cleared. Row actions still target the original budget and the tab continues to use the single monthly report query.

## Design and implementation

Level 2 architecture assessment using the repository implementation and architecture-review workflows. Base is `c2a840a4434fc54c110a7cc74dc58eb5b9d8b4f1`.

AR-01, low severity, high confidence, architectural debt. `useBudgetScreen` maps report rows, searches them to find the selected budget, and exports an unbudgeted grouping consumed only by tests. `BudgetContent` separately maps and searches the same rows, and uses the rounded limit for its actual sections. A positive-limit auto-created row can therefore be classified differently by the hook and the screen.

Keep the selected ID in the screen hook so its lifetime across searches and report periods stays the same. Let the rendered list decide expansion by matching the ID and keep its existing presentation derivations. The hook reads the report rows directly for the header's month-wide limit check. Moving the list's entire presentation model into the screen hook would widen its interface and move list-specific work away from its consumer.

Transaction ordering and constructor-invariant findings from the backend audit already have fixes on main. Removing a dormant clamped budget repository operation is a separate candidate with no current caller. The Budgets list removes duplicate work on an active route with no API or accounting-rule change.

## Verification

- AC-1 through AC-3 passed in the focused Budgets and reporting Jest run on Node 22 (27 tests across 3 suites). The route mounts the real Budgets screen, Redux and RTK Query with synthetic report responses. It checks trimmed mixed-case search, group placement, month-wide setup, hide-and-restore selection, the prefilled edit category, and report-only pull-to-refresh. The standalone reporting tests also check that the monthly summary survives search.
- Client TypeScript and Expo lint passed. The GitHub Engineering verification workflow covers the full client suite, Android JavaScript bundle and backend checks. Native Android smoke requires a device or emulator and remains a release check.

## Risks, rollout and rollback

Client-only JavaScript and TypeScript change. A stale selection may outlive a filtered view as before. Revert the change to restore the prior structure.

## Independent review and disposition

Pending.
