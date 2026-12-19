# Keep Profile failure alerts tied to the action

Issue or originating request: #101
Type: fix

## Requirements

Profile should present the error from the action the user just took. Today a shared Redux error can trigger a second generic alert after a Profile action fails, or display an old failure when the user opens Profile. Keep existing failure feedback for Profile actions, including sign-out. Scope is limited to client presentation and regression coverage.

## Acceptance criteria

- AC-1: Opening Profile with a previously recorded user error shows no alert for that error.
- AC-2: A failed profile picture upload from Profile shows “Upload Failed” with the returned message. Dismissing it leaves Profile free of a generic error alert.
- AC-3: A rejected sign-out still gives the user an error message after they confirm the action.

## Design and implementation

Implementation and standard (level 2) architecture assessment apply. The Profile hook owns feedback for the actions on the screen. Use the thunk result at that boundary. Sign-out currently relies on the shared effect for rejection feedback and needs an explicit presentation branch. Existing Redux error state, session behavior, and API contracts stay in place.

Profile now subscribes to the user record through the existing `useUser` selector. The sign-out handler formats a rejected thunk result using the existing error-message helper. The route continues to use the shared themed alert provider.

## Verification

Base `6031fbf4e24d54a26786f5ce49bf1e1c7736df80`. The synthetic Jest cases mount the `/(tabs)/profile` route with the real Redux reducers and themed alert provider, and interact with the rendered buttons. API, image picker and native dependencies use test doubles.

- AC-1 and AC-2 reproduced on the base implementation. On the candidate, Profile opened without replaying the prior Redux error. A rejected upload displayed “Upload Failed” with the returned message and dismissed cleanly.
- AC-3 passed on the base and candidate. Selecting Log Out and confirming a rejected request displayed the rejection message.
- Full client Jest run passed (72 suites, 712 tests), including the three Profile route cases.
- TypeScript, the repository’s Expo lint command and the Android bundle smoke check with a synthetic API URL passed. Direct ESLint with a zero-warning threshold found three existing warnings in the touched files. Comparing the same files on the base confirmed that the candidate introduced no lint warnings and eliminated two.
- No native device session or live service calls were used. Backend verification and the release image rehearsal are PR CI checks.

## Risks, rollout and rollback

Client presentation change. It ships through the usual mobile release process. Revert the change to restore the previous alert behavior.

## Independent review and disposition

Pending independent review.

### December 19 independent review

The evening review applied the independent pull request review workflow and a level 2 architecture assessment. It reviewed code head `a95bb0e4a47183a5bf72040089a629942edc1207` against `main` at `6031fbf4e24d54a26786f5ce49bf1e1c7736df80`. GitHub's candidate `0655ddba4eaa0e4abcf32b0c2b762bc71f9fec31` had those exact parents and the same tree as the code head. The implementation workflow applies to this record-only follow-up.

- AC-1: The Profile tab renders `/(tabs)/profile` under the root themed alert provider. `useProfile` selects the user record, and its mount path no longer replays `user.error`. The route test seeds a rejected upload in Redux and checks that no alert appears while the recorded error remains in the store.
- AC-2: The avatar button dispatches the upload thunk. The API client normalizes upload failures and the request leaves global alerts disabled. The route test checks the contextual title, returned message, and dismissal through the real themed alert provider.
- AC-3: Confirming Log Out dispatches the existing sign-out thunk. The rejected result supplies the message to the alert provider, and the fulfilled result still reports an unconfirmed ChatGPT revocation when applicable. The route test covers the rejected result through the confirmation button. The session and API code are outside this diff.
- No material findings or code remediation. The local change-record validator passed with the GitHub PR metadata. [Engineering verification run 231](https://github.com/Jatti045/Fundleaf/actions/runs/50515286229) checked out the reviewed candidate and passed Change record, Backend verification, Client verification, and Backend release image rehearsal. Client verification passed TypeScript, Expo lint, all 712 Jest tests, and the synthetic Android JavaScript bundle check.

The route tests use mocked API and native dependencies. Native device interaction and live services were outside the review. [PR #103 checks](https://github.com/Jatti045/Fundleaf/pull/103/checks) show the CI results for the record follow-up. Integration requires James's separate approval of the final head.
