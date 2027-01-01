# Let the root navigator handle account deletion

Issue or originating request: [#99](https://github.com/Jatti045/Fundleaf/issues/99), scheduled architecture implementation
Type: fix

## Requirements

Remove the competing navigation from the Profile account deletion flow. The root navigator owns authenticated route availability after the session ends. Preserve the two confirmations, success and failure messages, and Finance Buddy revocation notice. Keep the existing deletion API, cleanup ordering, and session identity checks.

## Acceptance criteria

- AC-1 Confirming deletion through the Profile screen twice makes one request for the signed-in user. Success displays the existing feedback and issues no imperative login navigation.
- AC-2 A rejected deletion keeps the authenticated session and displays its contextual error. If deletion succeeds and provider revocation is unconfirmed, the existing notice and settings action remain available.
- AC-3 The existing root routing and API session-end contracts pass their regression suites. The client passes its type, lint, test and Android bundle checks.

## Design and implementation

Implementation and level 2 architecture review based on `b524cb6d5ba615158beae282d94058aa009fa27f`. In `client/hooks/profile/useProfile.ts`, the successful deletion callback calls `router.push("/login")` in addition to showing its result. `client/api/user.ts` already invalidates the issuing session after successful deletion, and `client/app/_layout.tsx` derives eligible routes from current auth state. The screen-level push duplicates route ownership and targets a guessed path. Even a correctly qualified route would add a second navigation decision and could run after a different session has become current. Delete the Profile push and use the existing root decision. The backend and session policy are out of scope.

All four open issues were checked against current main. The stale error-alert, refund-edit and spending-preview reports already have fixes in #103, #106 and #105. An audit proposal to isolate transaction boundaries was deferred because it touches multiple persistence flows and requires wider rollback verification. The Profile fix is confined to one operation and its tests.

## Verification

- AC-1 and AC-2: The two successful-deletion scenarios first failed on the original `/login` push. After removal, the Profile route suite passed both success paths and the rejected request. It uses the production screen and alert provider with a synthetic API response and Redux session reset.
- AC-3: All 74 Jest suites and 776 tests passed on Node 22, including root auth routing, session expiry, and Finance Buddy deletion cleanup. TypeScript, strict Expo lint, and the Android JS bundle with a synthetic API URL passed. The router and native device are mocked in Jest.
- Staged whitespace, applicable pre-commit checks, and Gitleaks v8.30.1 passed. Gitleaks ran the repository hook's exact command using the pinned release binary because the hook compiler could not download Go modules through the Cloud proxy. The client install's native-artifact downloads succeeded on retry through the proxy.
- GitHub Actions and independent review are tracked on the PR. Native Android navigation was not exercised.

## Risks, rollout and rollback

The client relies on the same root auth-routing rule as sign-out and session expiration. Android device behavior needs native smoke coverage. Revert this change to roll back.

## Independent review and disposition

Pending.
