# Query imported account scope directly when saving categorization rules

Issue or originating request: December 31, 2026 Fundleaf architecture implementation run
Type: refactor

## Requirements

Remove transaction-history materialization from the account-scope validation shared by categorization rule creation and edit. Preserve the current scope contract, owner lock, transaction boundary, and installed-client responses. Keep the account picker and historical preview/apply outside this change.

## Acceptance criteria

- AC-1. A scoped save checks for an exact match on authenticated owner and imported account ID through a bounded-result persistence query. It does not load transaction entities to establish membership.
- AC-2. Creating a rule for an account in the caller's imported history succeeds and returns the same account ID. Editing a rule to use a different owner's account is rejected with the existing 400 response. An unscoped save continues to work.
- AC-3. The change requires no schema migration, wire contract change, client update, or reconciliation of existing rules.

## Design and implementation

Base: `ad48e5ca133ed6124740bbb0f4946d92daa0355e`. Applied the repository implementation workflow and level 3 architecture review because the change touches persistence and owner scoping.

[Categorization finding R-01](../audits/fintech-api/FINDINGS_REGISTER.md#r-01--historical-categorization-bounds-matches-but-scans-and-locks-broader-work) remains partially current. The save path acquires the owner lock and fetches all of that owner's transactions by date, then uses only the account ID to decide whether the save can proceed. The persistence query can answer the same question with a single result at most. The existing transaction repository owns that query. Using connected-account state would change the meaning of an imported-history scope when a connection is absent. An index migration would add rollout cost without measured evidence that this query needs it.

December 31 implementation update. The first revision's direct repository call failed the architecture gate because the legacy service would take on a new persistence dependency. Publish the membership query as a focused ledger application API and wire it to the existing repository at the ledger composition root. The service's remaining repository use stays with the existing code paths. The exception inventory drops the removed save call and updates constructor signatures for the same grandfathered dependencies.

## Verification

- AC-1. The scoped create and edit requests emitted an ID-only query with `user_id = ?`, `plaid_account_id = ?` and `fetch first ? rows only` on PostgreSQL 16.
- AC-2. `CategorizationRulesIntegrationTest#controllerValidatesScopeAgainstTheCallersImportedHistory` passed on Java 17. It exercises authenticated POST and PATCH requests with synthetic history and checks the existing 400 message and saved scope. The full backend run includes the existing unscoped CRUD test.
- AC-3. The ledger API and its repository wiring are internal. The diff contains no schema, client, or wire contract changes.
- The staged Gitleaks and whitespace checks passed. The whole-file Google Java Format hook reported the same three paths on the clean base and the patch. Unrelated formatting was excluded from this change.
- After moving the lookup behind the ledger API, both architecture suites and the complete categorization integration suite passed on Java 17 with PostgreSQL 16 and Redis 7 (53 tests).
- Full backend verification and GitHub checks are tracked on the pull request.

## Risks, rollout and rollback

The database can still scan owner rows to find a match or establish absence. The query stops materializing the owner's transaction history in application memory. The existing owner predicate and write lock remain in the save path. Roll back by reverting the PR.

## Independent review and disposition

Pending independent review.
